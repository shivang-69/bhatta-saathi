const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
const mongoose = require('mongoose');
const {
  Invite,
  INVITE_CODE_ALPHABET,
  INVITE_CODE_LENGTH,
  generateInviteCode,
  hashInviteCode,
} = require('../models/Invite');
const { AuditLog } = require('../models/AuditLog');
const { recordAudit } = require('../services/audit.service');

const execFileAsync = promisify(execFile);
const repoRoot = path.resolve(__dirname, '..', '..', '..');
const cliPath = path.join(repoRoot, 'scripts', 'create-invite.mjs');

function getTestMongoUri() {
  const url = new URL(process.env.__MONGO_URI__);
  url.pathname = `/${mongoose.connection.name}`;
  return url.toString();
}

function runCreateInvite(args, envOverrides = {}) {
  return execFileAsync(process.execPath, [cliPath, ...args], {
    cwd: repoRoot,
    env: { ...process.env, ...envOverrides },
    timeout: 20000,
  });
}

describe('Milestone 1: Invite Model, AuditLog CLI Support & create-invite CLI', () => {
  test('1. generateInviteCode produces >= 12 chars (16) from unambiguous uppercase/digit alphabet', () => {
    const allowed = new Set(INVITE_CODE_ALPHABET.split(''));
    expect(INVITE_CODE_LENGTH).toBeGreaterThanOrEqual(12);
    expect(INVITE_CODE_LENGTH).toBe(16);

    for (let i = 0; i < 50; i += 1) {
      const code = generateInviteCode();
      expect(code).toHaveLength(16);
      for (const ch of code) {
        expect(allowed.has(ch)).toBe(true);
      }
      expect(code).not.toMatch(/[01OIL]/);
    }
  });

  test('2-6. Invite schema stores only codeHash (deterministic), defaults 7d expiry & maxUses=1, has no kilnId/usedCount, and supports lockedMobile & note', async () => {
    const code = generateInviteCode();
    const h1 = hashInviteCode(code);
    const h2 = hashInviteCode(`  ${code.toLowerCase()}  `);
    expect(h1).toBe(h2);
    expect(h1).toMatch(/^[a-f0-9]{64}$/);

    const before = Date.now();
    const invite = await Invite.create({
      codeHash: h1,
      lockedMobile: '9876543210',
      note: 'Pilot kiln #2',
    });
    const after = Date.now();

    const rawDoc = await Invite.collection.findOne({ _id: invite._id });
    expect(rawDoc.codeHash).toBe(h1);
    expect(JSON.stringify(rawDoc)).not.toContain(code);
    expect(rawDoc.kilnId).toBeUndefined();
    expect(rawDoc.usedCount).toBeUndefined();
    expect(rawDoc.maxUses).toBe(1);
    expect(rawDoc.usedAt).toBeNull();
    expect(rawDoc.usedByKilnId).toBeNull();
    expect(rawDoc.lockedMobile).toBe('9876543210');
    expect(rawDoc.note).toBe('Pilot kiln #2');
    expect(rawDoc.createdBy).toBe('cli');

    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    const expMs = new Date(rawDoc.expiresAt).getTime();
    expect(expMs).toBeGreaterThanOrEqual(before + sevenDaysMs - 1000);
    expect(expMs).toBeLessThanOrEqual(after + sevenDaysMs + 1000);

    await expect(
      Invite.create({ codeHash: hashInviteCode(generateInviteCode()), lockedMobile: '12345' })
    ).rejects.toThrow();
  });

  test('7-10. create-invite CLI refuses prod without --confirm, prints code once without URI, and writes AuditLog without code/hash or fake IDs', async () => {
    const mongoUri = getTestMongoUri();

    await expect(
      runCreateInvite(['--mobile', '9811112222'], {
        NODE_ENV: 'production',
        MONGODB_URI: mongoUri,
      })
    ).rejects.toMatchObject({ code: 1 });

    const { stdout, stderr } = await runCreateInvite(
      ['--mobile', '9811112222', '--days', '14', '--note', 'Test Pilot', '--confirm'],
      {
        NODE_ENV: 'production',
        MONGODB_URI: mongoUri,
      }
    );

    expect(stderr).toBe('');
    expect(stdout).toContain(`Database: ${mongoose.connection.name}`);
    expect(stdout).not.toContain(mongoUri);

    const codeMatch = stdout.match(/Invite code \(save now, shown once\):\s*([A-Z0-9]+)/);
    expect(codeMatch).toBeTruthy();
    const plainCode = codeMatch[1];
    expect(plainCode).toHaveLength(16);

    // Code appears exactly once in stdout
    expect(stdout.split(plainCode).length - 1).toBe(1);

    const expectedHash = hashInviteCode(plainCode);
    const storedInvite = await Invite.findOne({ codeHash: expectedHash }).lean();
    expect(storedInvite).toBeTruthy();
    expect(storedInvite.lockedMobile).toBe('9811112222');
    expect(storedInvite.note).toBe('Test Pilot');
    expect(storedInvite.maxUses).toBe(1);

    const audit = await AuditLog.collection.findOne({
      entity: 'Invite',
      entityId: storedInvite._id,
    });
    expect(audit).toBeTruthy();
    expect(audit.kilnId).toBeNull();
    expect(audit.actorId).toBeNull();
    expect(audit.actorLabel).toBe('cli');
    expect(audit.action).toBe('create');
    expect(JSON.stringify(audit)).not.toContain(plainCode);
    expect(JSON.stringify(audit)).not.toContain(expectedHash);
  });

  test('11. existing tenant-scoped AuditLog validation, tenantPlugin, redaction, and append-only rules remain unchanged', async () => {
    // Non-Invite AuditLog without kilnId/actorId must still fail validation
    await expect(
      AuditLog.create({ action: 'create', entity: 'Kiln' })
    ).rejects.toThrow();

    // Querying AuditLog without kilnId must still fail closed via tenantPlugin
    await expect(AuditLog.find({})).rejects.toThrow(/Tenant scope violation/);

    // recordAudit still redacts sensitive keys including inviteCode/codeHash
    const kilnId = new mongoose.Types.ObjectId();
    const actorId = new mongoose.Types.ObjectId();
    const entry = await recordAudit({
      kilnId,
      actorId,
      action: 'create',
      entity: 'User',
      before: { pinHash: 'secret', inviteCode: 'ABC', codeHash: 'DEF' },
      after: { name: 'Tester' },
    });
    expect(entry.before.pinHash).toBe('[REDACTED]');
    expect(entry.before.inviteCode).toBe('[REDACTED]');
    expect(entry.before.codeHash).toBe('[REDACTED]');

    // Append-only mutation block still enforced
    await expect(
      AuditLog.updateOne({ _id: entry._id, kilnId }, { $set: { action: 'update' } })
    ).rejects.toThrow(/append-only/);
    await expect(AuditLog.deleteOne({ _id: entry._id })).rejects.toThrow(/append-only/);
  });
});
