const path = require('path');
const { execFile, spawn } = require('child_process');
const { promisify } = require('util');
const mongoose = require('mongoose');
const request = require('supertest');
const { createApp } = require('../app');
const { getEnv } = require('../config/env');
const { Kiln } = require('../models/Kiln');
const { User } = require('../models/User');
const { Membership } = require('../models/Membership');
const { ProductItem } = require('../models/ProductItem');
const { FuelType } = require('../models/FuelType');
const { Party } = require('../models/Party');
const { AuditLog } = require('../models/AuditLog');
const partyModel = require('../models/Party');
const { provisionKilnWithOwner } = require('../services/kilnProvisioning.service');

const execFileAsync = promisify(execFile);
const repoRoot = path.resolve(__dirname, '..', '..', '..');
const cliPath = path.join(repoRoot, 'scripts', 'create-kiln.mjs');

function getTestMongoUri() {
  const url = new URL(process.env.__MONGO_URI__);
  url.pathname = `/${mongoose.connection.name}`;
  return url.toString();
}

function runCreateKiln(args, envOverrides = {}, stdinData = null) {
  if (stdinData === null) {
    return execFileAsync(process.execPath, [cliPath, ...args], {
      cwd: repoRoot,
      env: { ...process.env, ...envOverrides },
      timeout: 20000,
    });
  }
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
    child.stdin.write(stdinData);
    child.stdin.end();
  });
}

describe('Registration Mode & create-kiln CLI', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    jest.restoreAllMocks();
  });

  test('REGISTRATION_MODE defaults to closed when unset and rejects unknown values in zod', () => {
    const devEnv = getEnv({
      NODE_ENV: 'development',
      MONGODB_URI: 'mongodb://127.0.0.1:27017/test',
      JWT_ACCESS_SECRET: 'a',
      JWT_REFRESH_SECRET: 'b',
      PIN_PEPPER: 'c',
    });
    expect(devEnv.registrationMode).toBe('closed');

    const prodEnv = getEnv({
      NODE_ENV: 'production',
      MONGODB_URI: 'mongodb://127.0.0.1:27017/test',
      JWT_ACCESS_SECRET: 'a'.repeat(40),
      JWT_REFRESH_SECRET: 'b'.repeat(40),
      PIN_PEPPER: 'c'.repeat(40),
      CLIENT_ORIGIN: 'https://app.example.com',
    });
    expect(prodEnv.registrationMode).toBe('closed');

    expect(() =>
      getEnv({
        NODE_ENV: 'development',
        MONGODB_URI: 'mongodb://127.0.0.1:27017/test',
        JWT_ACCESS_SECRET: 'a',
        JWT_REFRESH_SECRET: 'b',
        PIN_PEPPER: 'c',
        REGISTRATION_MODE: 'invalid_mode',
      })
    ).toThrow(/REGISTRATION_MODE/);
  });

  test('closed mode returns 403 REGISTRATION_CLOSED and invite mode without code returns 403 INVALID_INVITE; open mode works; /config/public reflects mode', async () => {
    process.env.REGISTRATION_MODE = 'closed';
    const app = createApp();

    const pubClosed = await request(app).get('/api/v1/config/public');
    expect(pubClosed.status).toBe(200);
    expect(pubClosed.body.data).toEqual({ registrationMode: 'closed' });
    expect(Object.keys(pubClosed.body.data)).toEqual(['registrationMode']);

    const regClosed = await request(app).post('/api/v1/auth/register').send({
      kilnName: 'Blocked Bhatta',
      kilnType: 'BTK',
      ownerName: 'Blocked Owner',
      mobile: '9855551111',
      pin: '7913',
    });
    expect(regClosed.status).toBe(403);
    expect(regClosed.body.error.code).toBe('REGISTRATION_CLOSED');
    expect(await Kiln.countDocuments({})).toBe(0);
    expect(await User.countDocuments({})).toBe(0);
    expect(await Membership.countDocuments({})).toBe(0);
    expect(await ProductItem.collection.countDocuments({})).toBe(0);
    expect(await FuelType.collection.countDocuments({})).toBe(0);
    expect(await Party.collection.countDocuments({})).toBe(0);
    expect(await AuditLog.collection.countDocuments({})).toBe(0);

    process.env.REGISTRATION_MODE = 'invite';
    const pubInvite = await request(app).get('/api/v1/config/public');
    expect(pubInvite.status).toBe(200);
    expect(pubInvite.body.data).toEqual({ registrationMode: 'invite' });
    expect(Object.keys(pubInvite.body.data)).toEqual(['registrationMode']);

    const regInvite = await request(app).post('/api/v1/auth/register').send({
      kilnName: 'Invite Bhatta',
      kilnType: 'BTK',
      ownerName: 'Invite Owner',
      mobile: '9855551112',
      pin: '7913',
    });
    expect(regInvite.status).toBe(403);
    expect(regInvite.body.error.code).toBe('INVALID_INVITE');

    process.env.REGISTRATION_MODE = 'open';
    const pubOpen = await request(app).get('/api/v1/config/public');
    expect(pubOpen.status).toBe(200);
    expect(pubOpen.body.data).toEqual({ registrationMode: 'open' });
    expect(Object.keys(pubOpen.body.data)).toEqual(['registrationMode']);

    const regOpen = await request(app).post('/api/v1/auth/register').send({
      kilnName: 'Open Bhatta',
      kilnType: 'BTK',
      ownerName: 'Open Owner',
      mobile: '9855551113',
      pin: '7913',
    });
    expect(regOpen.status).toBe(201);
  });

  test('scripts/create-kiln.mjs creates kiln/owner with mustChangePin=true, seeds, AuditLog(cli), enforces mustChangePin, and prints no secrets', async () => {
    const mongoUri = getTestMongoUri();
    const tempPin = '7913';

    const { stdout, stderr } = await runCreateKiln(
      [
        '--kilnName',
        'Pilot Bhatta',
        '--kilnType',
        'zigzag',
        '--location',
        'Noida',
        '--ownerName',
        'Pilot Owner',
        '--mobile',
        '9866661111',
        '--pin',
        tempPin,
        '--confirm',
      ],
      { MONGODB_URI: mongoUri }
    );

    expect(stderr).toContain('shell history');
    expect(stdout).toContain(`Database: ${mongoose.connection.name}`);
    expect(stdout).toContain('mustChangePin: true');
    expect(stdout).not.toContain(mongoUri);
    expect(stdout).not.toContain(tempPin);
    expect(stdout).not.toContain(process.env.PIN_PEPPER);

    const kiln = await Kiln.findOne({ name: 'Pilot Bhatta' }).lean();
    expect(kiln).toBeTruthy();
    expect(await ProductItem.countDocuments({ kilnId: kiln._id })).toBeGreaterThan(0);
    expect(await FuelType.countDocuments({ kilnId: kiln._id })).toBeGreaterThan(0);
    expect(await Party.countDocuments({ kilnId: kiln._id })).toBe(1);

    const audit = await AuditLog.findOne({ kilnId: kiln._id, entity: 'Kiln' }).lean();
    expect(audit.meta.actor).toBe('cli');
    expect(JSON.stringify(audit)).not.toContain(tempPin);

    // Login succeeds, mustChangePin blocks /labour until changed
    const app = createApp();
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ mobile: '9866661111', pin: tempPin });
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
      .send({ currentPin: tempPin, newPin: '8642' });
    expect(changeRes.status).toBe(200);

    const ok = await request(app).get('/api/v1/labour').set('Authorization', `Bearer ${token}`);
    expect(ok.status).toBe(200);

    // Duplicate mobile is rejected
    await expect(
      runCreateKiln(
        [
          '--kilnName',
          'Dup Bhatta',
          '--ownerName',
          'Dup Owner',
          '--mobile',
          '9866661111',
          '--pin',
          '7913',
          '--confirm',
        ],
        { MONGODB_URI: mongoUri }
      )
    ).rejects.toMatchObject({ code: 1 });
  });

  test('scripts/create-kiln.mjs rejects trivial PIN, refuses production without --confirm or with --pin, and accepts stdin PIN in production', async () => {
    const mongoUri = getTestMongoUri();

    // Trivial PIN rejected by create-kiln CLI and leaves zero orphan rows
    await expect(
      runCreateKiln(
        ['--kilnName', 'Weak Bhatta', '--ownerName', 'Weak Owner', '--mobile', '9866662222', '--pin', '1234', '--confirm'],
        { MONGODB_URI: mongoUri }
      )
    ).rejects.toMatchObject({ code: 1 });
    expect(await Kiln.countDocuments({})).toBe(0);
    expect(await User.countDocuments({})).toBe(0);
    expect(await Membership.countDocuments({})).toBe(0);
    expect(await ProductItem.collection.countDocuments({})).toBe(0);
    expect(await FuelType.collection.countDocuments({})).toBe(0);
    expect(await Party.collection.countDocuments({})).toBe(0);
    expect(await AuditLog.collection.countDocuments({})).toBe(0);

    // Production without --confirm rejected
    await expect(
      runCreateKiln(
        ['--kilnName', 'Prod Bhatta', '--ownerName', 'Prod Owner', '--mobile', '9866663333'],
        {
          NODE_ENV: 'production',
          MONGODB_URI: mongoUri,
          JWT_ACCESS_SECRET: 'a'.repeat(40),
          JWT_REFRESH_SECRET: 'b'.repeat(40),
          PIN_PEPPER: 'c'.repeat(40),
          CLIENT_ORIGIN: 'https://app.example.com',
        },
        '7913\n'
      )
    ).rejects.toMatchObject({ code: 1 });

    // Production with --pin rejected
    await expect(
      runCreateKiln(
        ['--kilnName', 'Prod Bhatta', '--ownerName', 'Prod Owner', '--mobile', '9866663333', '--pin', '7913', '--confirm'],
        {
          NODE_ENV: 'production',
          MONGODB_URI: mongoUri,
          JWT_ACCESS_SECRET: 'a'.repeat(40),
          JWT_REFRESH_SECRET: 'b'.repeat(40),
          PIN_PEPPER: 'c'.repeat(40),
          CLIENT_ORIGIN: 'https://app.example.com',
        }
      )
    ).rejects.toMatchObject({ code: 1 });

    // Production with placeholder or missing PIN_PEPPER rejected
    await expect(
      runCreateKiln(
        ['--kilnName', 'Prod Bad Pepper', '--ownerName', 'Prod Owner', '--mobile', '9866663334', '--confirm'],
        {
          NODE_ENV: 'production',
          MONGODB_URI: mongoUri,
          PIN_PEPPER: 'replace-with-strong-pin-pepper',
        },
        '7913\n'
      )
    ).rejects.toMatchObject({ code: 1 });

    // Production with stdin PIN + --confirm succeeds without printing PIN or URI
    const { stdout } = await runCreateKiln(
      ['--kilnName', 'Prod Stdin Bhatta', '--ownerName', 'Prod Owner', '--mobile', '9866664444', '--confirm'],
      {
        NODE_ENV: 'production',
        MONGODB_URI: mongoUri,
        JWT_ACCESS_SECRET: 'a'.repeat(40),
        JWT_REFRESH_SECRET: 'b'.repeat(40),
        PIN_PEPPER: 'c'.repeat(40),
        CLIENT_ORIGIN: 'https://app.example.com',
      },
      '7531\n'
    );
    expect(stdout).toContain('Kiln created:');
    expect(stdout).not.toContain('7531');
    expect(stdout).not.toContain(mongoUri);
  });

  test('provisionKilnWithOwner leaves no orphan rows when a failure occurs midway', async () => {
    const startSpy = jest.spyOn(mongoose, 'startSession').mockResolvedValueOnce({
      withTransaction: async () => {
        const err = new Error('Transaction numbers are only allowed on a replica set member');
        err.code = 20;
        throw err;
      },
      endSession: async () => {},
    });
    const seedSpy = jest
      .spyOn(Party, 'create')
      .mockRejectedValueOnce(new Error('Simulated seed failure'));

    await expect(
      provisionKilnWithOwner({
        kilnName: 'Orphan Check Bhatta',
        ownerName: 'Orphan Owner',
        mobile: '9866665555',
        pin: '7913',
        mustChangePin: true,
        actorMarker: 'cli',
      })
    ).rejects.toThrow('Simulated seed failure');

    startSpy.mockRestore();
    seedSpy.mockRestore();

    expect(await Kiln.countDocuments({})).toBe(0);
    expect(await User.countDocuments({})).toBe(0);
    expect(await Membership.countDocuments({})).toBe(0);
    expect(await ProductItem.collection.countDocuments({})).toBe(0);
    expect(await FuelType.collection.countDocuments({})).toBe(0);
    expect(await Party.collection.countDocuments({})).toBe(0);
    expect(await AuditLog.collection.countDocuments({})).toBe(0);
  });
});
