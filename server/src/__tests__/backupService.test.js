const crypto = require('crypto');
const { PassThrough } = require('stream');
const mongoose = require('mongoose');
const AdmZip = require('adm-zip');
const request = require('supertest');
const { createApp } = require('../app');
const { streamKilnBackupZip } = require('../services/backup.service');
const { Labour } = require('../models/Labour');
const { User } = require('../models/User');
const { Membership } = require('../models/Membership');

const app = createApp();

function collectStreamToBuffer(stream) {
  const chunks = [];
  return new Promise((resolve, reject) => {
    stream.on('data', (chunk) => chunks.push(chunk));
    stream.on('end', () => resolve(Buffer.concat(chunks)));
    stream.on('error', reject);
  });
}

describe('Backup Service', () => {
  it('creates a snapshot ZIP backup with manifest, SHA-256 checksums, soft-deleted rows, and stripped user credentials', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      kilnName: 'Snapshot Bhatta',
      kilnType: 'BTK',
      ownerName: 'Owner S',
      mobile: '9844444444',
      pin: '7913',
    });
    expect(reg.status).toBe(201);
    const kilnId = reg.body.data.activeKiln.id;
    const ownerToken = reg.body.data.accessToken;

    // Create a second kiln and add the same user? Or create a second kiln with its own data to verify isolation
    const reg2 = await request(app).post('/api/v1/auth/register').send({
      kilnName: 'Other Kiln Secret',
      kilnType: 'BTK',
      ownerName: 'Other Owner',
      mobile: '9855555555',
      pin: '8246',
    });
    expect(reg2.status).toBe(201);

    // Add a worker and soft-delete them
    const labour = await Labour.create({
      kilnId,
      name: 'Soft Deleted Worker',
      labourType: 'pathera',
      wageType: 'per_thousand',
      wageRatePaise: 50000,
    });
    await Labour.softDeleteOne({ _id: labour._id, kilnId }, reg.body.data.user.id);

    // Give owner a membership in the second kiln directly to verify no other-kiln leak
    await Membership.create({
      userId: reg.body.data.user.id,
      kilnId: reg2.body.data.activeKiln.id,
      role: 'accountant',
    });

    let pass;
    let zipBuf;
    let manifest;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      pass = new PassThrough();
      const bufPromise = collectStreamToBuffer(pass);
      try {
        manifest = await streamKilnBackupZip({ kilnId, outputStream: pass });
        zipBuf = await bufPromise;
        break;
      } catch (err) {
        if (err?.code === 24 && attempt === 0) {
          await new Promise((r) => setTimeout(r, 100));
          continue;
        }
        throw err;
      }
    }

    expect(manifest.schemaVersion).toBe(1);
    expect(manifest.consistency).toBe('snapshot');
    expect(manifest.kiln._id).toBe(kilnId);
    expect(manifest.counts.labours).toBe(1);
    expect(manifest.counts.users).toBe(1);
    expect(manifest.counts.memberships).toBe(1);

    const zip = new AdmZip(zipBuf);
    const entries = zip.getEntries();
    const names = entries.map((e) => e.entryName);
    expect(names).toContain('manifest.json');
    expect(names).toContain('collections/kilns.ndjson');
    expect(names).toContain('collections/users.ndjson');
    expect(names).toContain('collections/labours.ndjson');
    expect(names).toContain('collections/audit_logs.ndjson');
    expect(names.length).toBe(25); // 24 collections + manifest.json

    // Verify SHA-256 for every collection entry
    for (const [entryName, expectedHash] of Object.entries(manifest.sha256)) {
      const data = zip.readAsText(entryName);
      const actualHash = crypto.createHash('sha256').update(data).digest('hex');
      expect(actualHash).toBe(expectedHash);
    }

    // Verify soft-deleted row is included and flagged
    const laboursText = zip.readAsText('collections/labours.ndjson');
    const labourRow = JSON.parse(laboursText.trim());
    expect(labourRow.isDeleted).toBe(true);
    expect(labourRow.name).toBe('Soft Deleted Worker');

    // Verify user has no credentials/lockout/other-kiln leaks
    const usersText = zip.readAsText('collections/users.ndjson');
    const userRow = JSON.parse(usersText.trim());
    expect(userRow.pinHash).toBeUndefined();
    expect(userRow.passwordHash).toBeUndefined();
    expect(userRow.refreshTokens).toBeUndefined();
    expect(userRow.mustChangePin).toBeUndefined();
    expect(userRow.failedLoginAttempts).toBeUndefined();
    expect(userRow.lockedUntil).toBeUndefined();
    expect(userRow.lockoutLevel).toBeUndefined();
    expect(userRow.role).toBe('owner');
    expect(usersText).not.toContain('Other Kiln Secret');
    expect(usersText).not.toContain(reg2.body.data.activeKiln.id);

    // Ensure full ZIP never contains pinHash, passwordHash, refreshTokens, or test PIN
    for (const entry of entries) {
      const content = zip.readAsText(entry.entryName);
      expect(content).not.toContain('pinHash');
      expect(content).not.toContain('passwordHash');
      expect(content).not.toContain('refreshTokens');
      expect(content).not.toContain('7913');
      expect(content).not.toContain('Other Kiln Secret');
    }

    // Confirm User in DB actually has pinHash (sanity check)
    const dbUser = await User.findById(reg.body.data.user.id).select('+pinHash').lean();
    expect(dbUser.pinHash).toBeTruthy();
  });

  it('falls back to best-effort consistency when snapshot transactions are unsupported', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      kilnName: 'Fallback Bhatta',
      kilnType: 'BTK',
      ownerName: 'Owner F',
      mobile: '9866666666',
      pin: '7913',
    });
    expect(reg.status).toBe(201);
    const kilnId = reg.body.data.activeKiln.id;

    const spy = jest.spyOn(mongoose, 'startSession').mockRejectedValueOnce(
      new Error('Transaction numbers are only allowed on a replica set member or mongos')
    );

    let pass;
    let zipBuf;
    let manifest;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      pass = new PassThrough();
      const bufPromise = collectStreamToBuffer(pass);
      try {
        manifest = await streamKilnBackupZip({ kilnId, outputStream: pass });
        zipBuf = await bufPromise;
        break;
      } catch (err) {
        if (err?.code === 24 && attempt === 0) {
          await new Promise((r) => setTimeout(r, 100));
          continue;
        }
        throw err;
      }
    }
    spy.mockRestore();

    expect(manifest.consistency).toBe('best-effort');
    const zip = new AdmZip(zipBuf);
    const parsedManifest = JSON.parse(zip.readAsText('manifest.json'));
    expect(parsedManifest.consistency).toBe('best-effort');
    expect(parsedManifest.counts.kiln).toBe(1);
  });
});
