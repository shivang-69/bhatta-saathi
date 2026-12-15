const path = require('path');
const { spawn } = require('child_process');
const mongoose = require('mongoose');
const request = require('supertest');
const { createApp } = require('../app');
const { User } = require('../models/User');
const { Kiln } = require('../models/Kiln');
const { Membership } = require('../models/Membership');
const { Labour } = require('../models/Labour');
const { AuditLog } = require('../models/AuditLog');
const { runAtomic } = require('../services/ledger.service');
const { hashPin } = require('../services/token.service');
const { recordAudit } = require('../services/audit.service');

const repoRoot = path.resolve(__dirname, '..', '..', '..');
const cliPath = path.join(repoRoot, 'scripts', 'reset-owner-pin.mjs');

function getTestMongoUri() {
  const url = new URL(process.env.__MONGO_URI__);
  url.pathname = `/${mongoose.connection.name}`;
  return url.toString();
}

function runResetCli(args, envOverrides = {}, stdinData = '') {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cliPath, ...args], {
      cwd: repoRoot,
      env: { ...process.env, ...envOverrides },
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => {
      stdout += d.toString();
    });
    child.stderr.on('data', (d) => {
      stderr += d.toString();
    });
    child.on('close', (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else {
        const err = new Error(stderr || `Exited with ${code}`);
        err.code = code;
        err.stdout = stdout;
        err.stderr = stderr;
        reject(err);
      }
    });
    if (stdinData) {
      child.stdin.write(stdinData);
    }
    child.stdin.end();
  });
}

describe('Owner PIN Recovery CLI (scripts/reset-owner-pin.mjs)', () => {
  const app = createApp();
  const prodEnv = {
    NODE_ENV: 'production',
    JWT_ACCESS_SECRET: 'a'.repeat(40),
    JWT_REFRESH_SECRET: 'b'.repeat(40),
    PIN_PEPPER: 'c'.repeat(40),
    CLIENT_ORIGIN: 'https://app.example.com',
  };

  test('requires --mobile and --confirm, rejects --pin flag, trivial PINs, and placeholder PIN_PEPPER', async () => {
    const mongoUri = getTestMongoUri();

    await expect(
      runResetCli(['--confirm'], { ...prodEnv, MONGODB_URI: mongoUri }, '7913\n')
    ).rejects.toMatchObject({ code: 1 });

    await expect(
      runResetCli(['--mobile', '9368348747'], { ...prodEnv, MONGODB_URI: mongoUri }, '7913\n')
    ).rejects.toMatchObject({ code: 1 });

    await expect(
      runResetCli(
        ['--mobile', '9368348747', '--confirm', '--pin', '7913'],
        { ...prodEnv, MONGODB_URI: mongoUri }
      )
    ).rejects.toMatchObject({ code: 1 });

    for (const badPin of ['12', '1234', '0000', '2580']) {
      await expect(
        runResetCli(
          ['--mobile', '9368348747', '--confirm'],
          { ...prodEnv, MONGODB_URI: mongoUri },
          `${badPin}\n`
        )
      ).rejects.toMatchObject({ code: 1 });
    }

    await expect(
      runResetCli(
        ['--mobile', '9368348747', '--confirm'],
        {
          ...prodEnv,
          MONGODB_URI: mongoUri,
          PIN_PEPPER: 'replace-with-strong-pin-pepper',
        },
        '7913\n'
      )
    ).rejects.toMatchObject({ code: 1 });
  });

  test('rejects unknown mobile and non-owner users', async () => {
    const mongoUri = getTestMongoUri();

    await expect(
      runResetCli(
        ['--mobile', '9368348747', '--confirm'],
        { ...prodEnv, MONGODB_URI: mongoUri },
        '7913\n'
      )
    ).rejects.toMatchObject({ code: 1 });

    // Create kiln + munshi user and ensure reset-owner-pin refuses munshi
    const reg = await request(app).post('/api/v1/auth/register').send({
      kilnName: 'Recovery Test Bhatta',
      kilnType: 'BTK',
      ownerName: 'Owner R',
      mobile: '9877770001',
      pin: '7913',
    });
    const ownerToken = reg.body.data.accessToken;
    await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Munshi R', mobile: '9877770002', pin: '2468', role: 'munshi' });

    await expect(
      runResetCli(
        ['--mobile', '9877770002', '--confirm'],
        { ...prodEnv, MONGODB_URI: mongoUri },
        '7531\n'
      )
    ).rejects.toMatchObject({ code: 1 });
  });

  test('resets locked owner PIN with production PIN_PEPPER, preserves records, appends redacted AuditLog, and prints no secrets', async () => {
    const mongoUri = getTestMongoUri();
    const reg = await request(app).post('/api/v1/auth/register').send({
      kilnName: 'Pilot Recovery Bhatta',
      kilnType: 'BTK',
      ownerName: 'Pilot Owner',
      mobile: '9368348747',
      pin: '7913',
    });
    expect(reg.status).toBe(201);
    const originalUserId = reg.body.data.user.id;
    const kilnId = reg.body.data.activeKiln.id;

    // Add business data and simulate lockout + pepper mismatch
    const labour = await Labour.create({
      kilnId,
      name: 'Preserved Worker',
      labourType: 'pathera',
      wageType: 'per_thousand',
      wageRatePaise: 50000,
    });
    await User.updateOne(
      { _id: originalUserId },
      {
        $set: {
          pinHash: '$2a$10$mismatchedpepperhashplaceholder0000000000000000000000',
          lockoutLevel: 1,
          failedLoginAttempts: 0,
          lockedUntil: new Date(Date.now() + 5 * 60 * 1000),
        },
      }
    );
    const auditCountBefore = await AuditLog.countDocuments({ kilnId });

    const tempPin = '8642';
    const { stdout, stderr } = await runResetCli(
      ['--mobile', '9368348747', '--confirm'],
      { ...prodEnv, MONGODB_URI: mongoUri },
      `${tempPin}\n`
    );

    expect(stderr).toBe('');
    expect(stdout).toContain(`Database: ${mongoose.connection.name}`);
    expect(stdout).toContain('mustChangePin=true');
    expect(stdout).not.toContain(mongoUri);
    expect(stdout).not.toContain(prodEnv.PIN_PEPPER);
    expect(stdout).not.toContain(tempPin);
    expect(stdout).not.toContain('$2a$');

    // Verify User preserved ID, cleared lockout/tokens, and set mustChangePin: true
    const updatedUser = await User.findById(originalUserId).select('+pinHash +refreshTokens').lean();
    expect(String(updatedUser._id)).toBe(originalUserId);
    expect(updatedUser.mustChangePin).toBe(true);
    expect(updatedUser.lockoutLevel).toBe(0);
    expect(updatedUser.failedLoginAttempts).toBe(0);
    expect(updatedUser.lockedUntil).toBeNull();
    expect(updatedUser.refreshTokens).toEqual([]);

    // Verify Kiln, Membership, and Labour records preserved
    expect(await Kiln.countDocuments({ _id: kilnId })).toBe(1);
    expect(await Membership.countDocuments({ userId: originalUserId, kilnId, role: 'owner' })).toBe(1);
    expect(await Labour.countDocuments({ _id: labour._id, kilnId })).toBe(1);

    // Verify redacted AuditLog appended
    const auditCountAfter = await AuditLog.countDocuments({ kilnId });
    expect(auditCountAfter).toBe(auditCountBefore + 1);
    const recoveryAudit = await AuditLog.findOne({ kilnId, 'meta.reason': 'pin_recovery' }).lean();
    expect(recoveryAudit).toBeTruthy();
    expect(recoveryAudit.meta.actor).toBe('cli');
    expect(JSON.stringify(recoveryAudit)).not.toContain(tempPin);
    expect(JSON.stringify(recoveryAudit)).not.toContain(updatedUser.pinHash);

    // Verify owner can log in against production PIN_PEPPER, is forced to change PIN, and then works normally
    const origPepper = process.env.PIN_PEPPER;
    try {
      process.env.PIN_PEPPER = prodEnv.PIN_PEPPER;
      const loginRes = await request(app)
        .post('/api/v1/auth/login')
        .send({ mobile: '9368348747', pin: tempPin });
      expect(loginRes.status).toBe(200);
      expect(loginRes.body.data.user.mustChangePin).toBe(true);
      const token = loginRes.body.data.accessToken;

      const blocked = await request(app).get('/api/v1/labour').set('Authorization', `Bearer ${token}`);
      expect(blocked.status).toBe(403);
      expect(blocked.body.error.code).toBe('MUST_CHANGE_PIN');

      const changeRes = await request(app)
        .post('/api/v1/auth/change-pin')
        .set('Authorization', `Bearer ${token}`)
        .set('Cookie', loginRes.headers['set-cookie'])
        .send({ currentPin: tempPin, newPin: '7531' });
      expect(changeRes.status).toBe(200);

      const labourOk = await request(app).get('/api/v1/labour').set('Authorization', `Bearer ${token}`);
      expect(labourOk.status).toBe(200);
    } finally {
      process.env.PIN_PEPPER = origPepper;
    }
  });

  test('rolls back User update atomically if AuditLog creation fails midway', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      kilnName: 'Rollback Test Bhatta',
      kilnType: 'BTK',
      ownerName: 'Rollback Owner',
      mobile: '9877770099',
      pin: '7913',
    });
    const userId = reg.body.data.user.id;
    const kilnId = reg.body.data.activeKiln.id;

    const lockedUntil = new Date(Date.now() + 300000);
    await User.updateOne(
      { _id: userId },
      { $set: { lockoutLevel: 1, failedLoginAttempts: 2, lockedUntil } }
    );
    const beforeUser = await User.findById(userId).select('+pinHash +refreshTokens').lean();

    const auditSpy = jest.spyOn(AuditLog, 'create').mockRejectedValueOnce(new Error('Simulated audit failure'));

    await expect(
      runAtomic(async (session) => {
        const opts = session ? { session } : {};
        const freshUser = await User.findById(userId).select('+pinHash +refreshTokens').session(session);
        freshUser.pinHash = await hashPin('8642');
        freshUser.mustChangePin = true;
        freshUser.failedLoginAttempts = 0;
        freshUser.lockoutLevel = 0;
        freshUser.lockedUntil = null;
        freshUser.refreshTokens = [];
        await freshUser.save(opts);

        await recordAudit(
          {
            kilnId,
            actorId: freshUser._id,
            action: 'update',
            entity: 'User',
            entityId: freshUser._id,
            meta: { actor: 'cli', reason: 'pin_recovery' },
          },
          session
        );
      })
    ).rejects.toThrow('Simulated audit failure');

    auditSpy.mockRestore();

    const afterUser = await User.findById(userId).select('+pinHash +refreshTokens').lean();
    expect(afterUser.pinHash).toBe(beforeUser.pinHash);
    expect(afterUser.lockoutLevel).toBe(1);
    expect(afterUser.failedLoginAttempts).toBe(2);
    expect(new Date(afterUser.lockedUntil).toISOString()).toBe(lockedUntil.toISOString());
    expect(afterUser.refreshTokens.length).toBe(beforeUser.refreshTokens.length);
  });
});
