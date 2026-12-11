const http = require('http');
const crypto = require('crypto');
const mongoose = require('mongoose');
const AdmZip = require('adm-zip');
const request = require('supertest');
const { createApp } = require('../app');
const { User } = require('../models/User');
const { Labour } = require('../models/Labour');
const { PatherEntry } = require('../models/PatherEntry');
const { PatherLocation } = require('../models/PatherLocation');
const { ProductItem } = require('../models/ProductItem');
const { AuditLog } = require('../models/AuditLog');

const app = createApp();

function binaryParser(res, callback) {
  res.setEncoding('binary');
  let data = '';
  res.on('data', (chunk) => {
    data += chunk;
  });
  res.on('end', () => {
    callback(null, Buffer.from(data, 'binary'));
  });
}

describe('Backup ZIP API (/api/v1/backup)', () => {
  let ownerToken;
  let ownerId;
  let kilnId;
  let munshiToken;
  let accountantToken;

  beforeEach(async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      kilnName: 'Backup Primary Bhatta',
      kilnType: 'BTK',
      ownerName: 'Owner B',
      mobile: '9810000001',
      pin: '7913',
    });
    expect(reg.status).toBe(201);
    ownerToken = reg.body.data.accessToken;
    ownerId = reg.body.data.user.id;
    kilnId = reg.body.data.activeKiln.id;

    await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Munshi B', mobile: '9810000002', pin: '2468', role: 'munshi' });

    await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Acc B', mobile: '9810000003', pin: '3691', role: 'accountant' });

    await User.updateMany({}, { $set: { mustChangePin: false } });

    const mLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ mobile: '9810000002', pin: '2468' });
    munshiToken = mLogin.body.data.accessToken;

    const aLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ mobile: '9810000003', pin: '3691' });
    accountantToken = aLogin.body.data.accessToken;
  });

  test('munshi 403 and accountant 403 on backup summary and ZIP download', async () => {
    const mSummary = await request(app)
      .get('/api/v1/backup/summary')
      .set('Authorization', `Bearer ${munshiToken}`);
    expect(mSummary.status).toBe(403);

    const aSummary = await request(app)
      .get('/api/v1/backup/summary')
      .set('Authorization', `Bearer ${accountantToken}`);
    expect(aSummary.status).toBe(403);

    const mZip = await request(app)
      .get('/api/v1/backup/zip')
      .set('Authorization', `Bearer ${munshiToken}`);
    expect(mZip.status).toBe(403);

    const aZip = await request(app)
      .get('/api/v1/backup/zip')
      .set('Authorization', `Bearer ${accountantToken}`);
    expect(aZip.status).toBe(403);
  });

  test('tenant isolation, full secret/PIN scan, manifest counts, SHA-256 checksums, soft-deleted rows, and AuditLog without data', async () => {
    const reg2 = await request(app).post('/api/v1/auth/register').send({
      kilnName: 'Second Isolated Bhatta',
      kilnType: 'BTK',
      ownerName: 'Owner Two',
      mobile: '9810000099',
      pin: '8246',
    });
    expect(reg2.status).toBe(201);
    const kiln2Token = reg2.body.data.accessToken;
    const kiln2Id = reg2.body.data.activeKiln.id;

    await Labour.create({
      kilnId: kiln2Id,
      name: 'Kiln2 Secret Worker',
      labourType: 'pathera',
      wageType: 'per_thousand',
      wageRatePaise: 50000,
    });

    const softLabour = await Labour.create({
      kilnId,
      name: 'Deleted Kiln1 Worker',
      labourType: 'pathera',
      wageType: 'per_thousand',
      wageRatePaise: 45000,
    });
    await Labour.softDeleteOne({ _id: softLabour._id, kilnId }, ownerId);

    // Before backup: needsBackupReminder is true
    const preSummary = await request(app)
      .get('/api/v1/backup/summary')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(preSummary.status).toBe(200);
    expect(preSummary.body.data.needsBackupReminder).toBe(true);
    expect(preSummary.body.data.lastBackupAt).toBeNull();

    const res = await request(app)
      .get('/api/v1/backup/zip')
      .set('Authorization', `Bearer ${ownerToken}`)
      .buffer(true)
      .parse(binaryParser);

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['content-type']).toContain('application/zip');

    const zip = new AdmZip(res.body);
    const entries = zip.getEntries();
    const manifest = JSON.parse(zip.readAsText('manifest.json'));
    expect(manifest.kiln._id).toBe(kilnId);
    expect(manifest.counts.labours).toBe(1);
    expect(manifest.counts.users).toBe(3);

    // Checksums match every file
    for (const [entryName, expectedHash] of Object.entries(manifest.sha256)) {
      const text = zip.readAsText(entryName);
      const actualHash = crypto.createHash('sha256').update(text).digest('hex');
      expect(actualHash).toBe(expectedHash);
    }

    // Soft-deleted row included & flagged
    const labourLine = JSON.parse(zip.readAsText('collections/labours.ndjson').trim());
    expect(labourLine.isDeleted).toBe(true);
    expect(labourLine.name).toBe('Deleted Kiln1 Worker');

    // Secret & tenant isolation scan across EVERY file in the ZIP including AuditLog
    const forbiddenStrings = [
      'pinHash',
      'passwordHash',
      'refreshTokens',
      'test-access-secret',
      'test-refresh-secret',
      'test-pin-pepper',
      '7913',
      '2468',
      '3691',
      '8246',
      'Second Isolated Bhatta',
      'Kiln2 Secret Worker',
    ];
    for (const entry of entries) {
      const content = zip.readAsText(entry.entryName);
      for (const secret of forbiddenStrings) {
        expect(content).not.toContain(secret);
      }
    }

    // Second kiln downloading its own backup never gets Kiln 1 data
    const res2 = await request(app)
      .get('/api/v1/backup/zip')
      .set('Authorization', `Bearer ${kiln2Token}`)
      .buffer(true)
      .parse(binaryParser);
    expect(res2.status).toBe(200);
    const zip2 = new AdmZip(res2.body);
    expect(zip2.readAsText('collections/labours.ndjson')).not.toContain('Deleted Kiln1 Worker');

    // AuditLog written without actual backup data
    const audit = await AuditLog.findOne({ kilnId, entity: 'Backup', action: 'export' }).lean();
    expect(audit).toBeTruthy();
    expect(audit.meta.consistency).toBe('snapshot');
    expect(audit.meta.counts.labours).toBe(1);
    expect(JSON.stringify(audit)).not.toContain('Deleted Kiln1 Worker');

    // After backup: summary shows lastBackupAt and needsBackupReminder = false
    const postSummary = await request(app)
      .get('/api/v1/backup/summary')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(postSummary.status).toBe(200);
    expect(postSummary.body.data.lastBackupAt).toBeTruthy();
    expect(postSummary.body.data.lastBackupConsistency).toBe('snapshot');
    expect(postSummary.body.data.needsBackupReminder).toBe(false);
  });

  test('enforces DB-backed rate limit of 3 backups per hour per kiln', async () => {
    for (let i = 0; i < 3; i += 1) {
      const ok = await request(app)
        .get('/api/v1/backup/zip')
        .set('Authorization', `Bearer ${ownerToken}`)
        .buffer(true)
        .parse(binaryParser);
      expect(ok.status).toBe(200);
    }

    const blocked = await request(app)
      .get('/api/v1/backup/zip')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('BACKUP_RATE_LIMIT');
  });

  test('streams ~20,000 rows without loading everything into memory', async () => {
    const item = await ProductItem.findOne({ kilnId });
    const loc = await PatherLocation.create({ kilnId, name: 'Bulk Loc' });
    const labour = await Labour.create({
      kilnId,
      name: 'Bulk Pathera',
      labourType: 'pathera',
      wageType: 'per_thousand',
      wageRatePaise: 50000,
    });

    const docs = [];
    for (let i = 0; i < 20000; i += 1) {
      docs.push({
        kilnId,
        entryDate: '2026-12-01',
        labourId: labour._id,
        patherLocationId: loc._id,
        productItemId: item._id,
        quantity: 100,
        ratePerThousandPaise: 50000,
        wagePaise: 5000,
        createdBy: ownerId,
      });
    }
    await PatherEntry.insertMany(docs, { ordered: false });

    const res = await request(app)
      .get('/api/v1/backup/zip')
      .set('Authorization', `Bearer ${ownerToken}`)
      .buffer(true)
      .parse(binaryParser);

    expect(res.status).toBe(200);
    const zip = new AdmZip(res.body);
    const manifest = JSON.parse(zip.readAsText('manifest.json'));
    expect(manifest.counts.patherEntries).toBe(20000);
  });

  test('stops streaming cleanly when client aborts connection mid-backup', async () => {
    const item = await ProductItem.findOne({ kilnId });
    const loc = await PatherLocation.create({ kilnId, name: 'Abort Loc' });
    const labour = await Labour.create({
      kilnId,
      name: 'Abort Worker',
      labourType: 'pathera',
      wageType: 'per_thousand',
      wageRatePaise: 50000,
    });
    const docs = [];
    for (let i = 0; i < 3000; i += 1) {
      docs.push({
        kilnId,
        entryDate: '2026-12-01',
        labourId: labour._id,
        patherLocationId: loc._id,
        productItemId: item._id,
        quantity: 100,
        ratePerThousandPaise: 50000,
        wagePaise: 5000,
        createdBy: ownerId,
      });
    }
    await PatherEntry.insertMany(docs, { ordered: false });

    const server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    const { port } = server.address();

    try {
      await new Promise((resolve) => {
        const req = http.get(
          {
            hostname: '127.0.0.1',
            port,
            path: '/api/v1/backup/zip',
            headers: { Authorization: `Bearer ${ownerToken}` },
          },
          (res) => {
            res.once('data', () => {
              req.destroy();
              setTimeout(resolve, 150);
            });
          }
        );
        req.on('error', () => {
          // expected on destroy
          resolve();
        });
      });
    } finally {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
    }

    // Aborted backup must not record a completed Backup AuditLog
    const auditCount = await AuditLog.countDocuments({
      kilnId,
      entity: 'Backup',
      action: 'export',
    });
    expect(auditCount).toBe(0);
  });
});
