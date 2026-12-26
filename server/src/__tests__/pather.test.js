const request = require('supertest');
const { User } = require('../models/User');
const { createApp } = require('../app');
const { PatherEntry } = require('../models/PatherEntry');
const { Transaction } = require('../models/Transaction');
const { AuditLog } = require('../models/AuditLog');
const { getTodayIST } = require('../services/ledger.service');

const app = createApp();

describe('Pather Module API', () => {
  let ownerToken;
  let ownerKilnId;
  let munshiToken;
  let munshi2Token;
  let accountantToken;
  let otherOwnerToken;

  let locationId;
  let itemId;
  let pathera1Id;
  let pathera2Id;
  let jamadarId;

  beforeEach(async () => {
    const regA = await request(app).post('/api/v1/auth/register').send({
      kilnName: 'Pather Bhatta A',
      kilnType: 'BTK',
      ownerName: 'Owner A',
      mobile: '9830000001',
      pin: '7913',
    });
    ownerToken = regA.body.data.accessToken;
    ownerKilnId = regA.body.data.activeKiln.id;

    await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Munshi 1', mobile: '9830000002', pin: '2468', role: 'munshi' });
    await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Munshi 2', mobile: '9830000004', pin: '2468', role: 'munshi' });
    await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Acc A', mobile: '9830000003', pin: '3691', role: 'accountant' });

    munshiToken = (
      await request(app).post('/api/v1/auth/login').send({ mobile: '9830000002', pin: '2468' })
    ).body.data.accessToken;
    munshi2Token = (
      await request(app).post('/api/v1/auth/login').send({ mobile: '9830000004', pin: '2468' })
    ).body.data.accessToken;
    accountantToken = (
      await request(app).post('/api/v1/auth/login').send({ mobile: '9830000003', pin: '3691' })
    ).body.data.accessToken;
    await User.updateMany({}, { $set: { mustChangePin: false } });

    otherOwnerToken = (
      await request(app).post('/api/v1/auth/register').send({
        kilnName: 'Pather Bhatta B',
        kilnType: 'zigzag',
        ownerName: 'Owner B',
        mobile: '9840000001',
        pin: '4682',
      })
    ).body.data.accessToken;

    const itemsRes = await request(app)
      .get('/api/v1/product-items')
      .set('Authorization', `Bearer ${ownerToken}`);
    itemId = itemsRes.body.data.items[0].id;

    const locRes = await request(app)
      .post('/api/v1/pather-locations')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Pather 1' });
    locationId = locRes.body.data.location.id;

    jamadarId = (
      await request(app)
        .post('/api/v1/labour')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Kallu Jamadar', labourType: 'jamadar', wageType: 'per_thousand', defaultRatePaise: 50000 })
    ).body.data.labour.id;

    pathera1Id = (
      await request(app)
        .post('/api/v1/labour')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          name: 'Ramesh',
          labourType: 'pathera',
          wageType: 'per_thousand',
          defaultRatePaise: 65000,
          agentId: jamadarId,
        })
    ).body.data.labour.id;

    pathera2Id = (
      await request(app)
        .post('/api/v1/labour')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          name: 'Suresh',
          labourType: 'pathera',
          wageType: 'per_thousand',
          defaultRatePaise: 70000,
        })
    ).body.data.labour.id;
  });

  test('seeds default ProductItems at registration and restricts master writes to owner/accountant', async () => {
    const itemsRes = await request(app)
      .get('/api/v1/product-items')
      .set('Authorization', `Bearer ${munshiToken}`);
    expect(itemsRes.status).toBe(200);
    expect(itemsRes.body.data.items.length).toBeGreaterThanOrEqual(3);

    expect(
      (
        await request(app)
          .post('/api/v1/product-items')
          .set('Authorization', `Bearer ${munshiToken}`)
          .send({ nameHi: 'टेस्ट', nameEn: 'Test' })
      ).status
    ).toBe(403);

    expect(
      (
        await request(app)
          .post('/api/v1/pather-locations')
          .set('Authorization', `Bearer ${munshiToken}`)
          .send({ name: 'Pather 2' })
      ).status
    ).toBe(403);
  });

  test('maxPatherQuantityPerEntry is changeable only by owner', async () => {
    expect(
      (
        await request(app)
          .patch('/api/v1/kiln')
          .set('Authorization', `Bearer ${accountantToken}`)
          .send({ maxPatherQuantityPerEntry: 5000 })
      ).status
    ).toBe(403);

    expect(
      (
        await request(app)
          .patch('/api/v1/kiln')
          .set('Authorization', `Bearer ${munshiToken}`)
          .send({ maxPatherQuantityPerEntry: 5000 })
      ).status
    ).toBe(403);

    const ownerRes = await request(app)
      .patch('/api/v1/kiln')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ maxPatherQuantityPerEntry: 5000 });
    expect(ownerRes.status).toBe(200);
    expect(ownerRes.body.data.kiln.settings.maxPatherQuantityPerEntry).toBe(5000);
  });

  test('bulk create skips 0/empty, rolls back all on bad row, warns on duplicate & stale date, rejects future date', async () => {
    // Future date rejected
    const futureRes = await request(app)
      .post('/api/v1/pather-entries/bulk')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        entryDate: '2099-01-01',
        patherLocationId: locationId,
        productItemId: itemId,
        entries: [{ labourId: pathera1Id, quantity: 1000 }],
      });
    expect(futureRes.status).toBe(400);
    expect(futureRes.body.error.code).toBe('FUTURE_DATE_NOT_ALLOWED');

    // Jamadar rejected by default, and rolls back valid row 1 (atomicity)
    const rollbackRes = await request(app)
      .post('/api/v1/pather-entries/bulk')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        entryDate: getTodayIST(),
        patherLocationId: locationId,
        productItemId: itemId,
        entries: [
          { labourId: pathera1Id, quantity: 1000 },
          { labourId: jamadarId, quantity: 500 },
        ],
      });
    expect(rollbackRes.status).toBe(400);
    expect(await PatherEntry.countDocuments({ kilnId: ownerKilnId })).toBe(0);
    expect(await Transaction.countDocuments({ kilnId: ownerKilnId })).toBe(0);

    // Zero-rate per_thousand pathera rejected and rolls back
    const zeroRatePathera = (
      await request(app)
        .post('/api/v1/labour')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'NoRate', labourType: 'pathera', wageType: 'per_thousand', defaultRatePaise: 0 })
    ).body.data.labour.id;

    const zeroRateRes = await request(app)
      .post('/api/v1/pather-entries/bulk')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        entryDate: getTodayIST(),
        patherLocationId: locationId,
        productItemId: itemId,
        entries: [
          { labourId: pathera1Id, quantity: 1000 },
          { labourId: zeroRatePathera, quantity: 500 },
        ],
      });
    expect(zeroRateRes.status).toBe(400);
    expect(zeroRateRes.body.error.code).toBe('MISSING_PATHER_RATE');
    expect(await PatherEntry.countDocuments({ kilnId: ownerKilnId })).toBe(0);

    // Non-per_thousand labour records quantity with wage 0, no Transaction, and warning
    const dailyPathera = (
      await request(app)
        .post('/api/v1/labour')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'DailyWorker', labourType: 'pathera', wageType: 'daily', defaultRatePaise: 40000 })
    ).body.data.labour.id;

    const bulkOk = await request(app)
      .post('/api/v1/pather-entries/bulk')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        entryDate: '2025-01-01', // >30 days stale
        patherLocationId: locationId,
        productItemId: itemId,
        entries: [
          { labourId: pathera1Id, quantity: 1000, clientRequestId: 'pe-1' },
          { labourId: pathera1Id, quantity: 200, clientRequestId: 'pe-2' }, // in-request duplicate
          { labourId: pathera2Id, quantity: 0 }, // skipped
          { labourId: dailyPathera, quantity: 500, clientRequestId: 'pe-3' },
        ],
      });
    expect(bulkOk.status).toBe(201);
    expect(bulkOk.body.data.entries).toHaveLength(3);
    expect(bulkOk.body.data.warnings.some((w) => w.code === 'STALE_ENTRY_DATE')).toBe(true);
    expect(bulkOk.body.data.warnings.some((w) => w.code === 'DUPLICATE_PATHER_ENTRY')).toBe(true);
    expect(bulkOk.body.data.warnings.some((w) => w.code === 'NON_PER_THOUSAND_LABOUR')).toBe(true);

    // Idempotent replay (same key + same payload -> 200)
    const replay = await request(app)
      .post('/api/v1/pather-entries/bulk')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        entryDate: '2025-01-01',
        patherLocationId: locationId,
        productItemId: itemId,
        entries: [
          { labourId: pathera1Id, quantity: 1000, clientRequestId: 'pe-1' },
          { labourId: pathera1Id, quantity: 200, clientRequestId: 'pe-2' },
          { labourId: dailyPathera, quantity: 500, clientRequestId: 'pe-3' },
        ],
      });
    expect(replay.status).toBe(200);
    expect(replay.body.data.idempotentReplay).toBe(true);

    // Same key + changed quantity -> 409 IDEMPOTENCY_KEY_REUSED
    const conflict = await request(app)
      .post('/api/v1/pather-entries/bulk')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        entryDate: '2025-01-01',
        patherLocationId: locationId,
        productItemId: itemId,
        entries: [{ labourId: pathera1Id, quantity: 1500, clientRequestId: 'pe-1' }],
      });
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  test('munshi create-only, cannot override rate, and reads only own today entries without wage/rate', async () => {
    const today = getTodayIST();

    // Munshi cannot override rate
    const rateOverride = await request(app)
      .post('/api/v1/pather-entries/bulk')
      .set('Authorization', `Bearer ${munshiToken}`)
      .send({
        entryDate: today,
        patherLocationId: locationId,
        productItemId: itemId,
        entries: [{ labourId: pathera1Id, quantity: 1000, ratePerThousandPaise: 99999 }],
      });
    expect(rateOverride.status).toBe(403);

    // Munshi 1 creates today's entry
    const m1Create = await request(app)
      .post('/api/v1/pather-entries/bulk')
      .set('Authorization', `Bearer ${munshiToken}`)
      .send({
        entryDate: today,
        patherLocationId: locationId,
        productItemId: itemId,
        entries: [{ labourId: pathera1Id, quantity: 1200 }],
      });
    expect(m1Create.status).toBe(201);
    expect(m1Create.body.data.entries[0]).not.toHaveProperty('wagePaise');
    expect(m1Create.body.data.entries[0]).not.toHaveProperty('ratePerThousandPaise');

    // Munshi 2 creates today's entry, and Owner creates yesterday's entry
    await request(app)
      .post('/api/v1/pather-entries/bulk')
      .set('Authorization', `Bearer ${munshi2Token}`)
      .send({
        entryDate: today,
        patherLocationId: locationId,
        productItemId: itemId,
        entries: [{ labourId: pathera2Id, quantity: 800 }],
      });

    await request(app)
      .post('/api/v1/pather-entries/bulk')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        entryDate: '2026-01-01',
        patherLocationId: locationId,
        productItemId: itemId,
        entries: [{ labourId: pathera1Id, quantity: 500 }],
      });

    // Munshi 1 GET /pather-entries sees ONLY their own today entry, with no wage/rate
    const m1List = await request(app)
      .get('/api/v1/pather-entries?fromDate=2025-01-01')
      .set('Authorization', `Bearer ${munshiToken}`);
    expect(m1List.status).toBe(200);
    expect(m1List.body.data.entries).toHaveLength(1);
    expect(m1List.body.data.entries[0].quantity).toBe(1200);
    expect(m1List.body.data.entries[0]).not.toHaveProperty('wagePaise');
    expect(m1List.body.data.entries[0]).not.toHaveProperty('ratePerThousandPaise');

    // Munshi cannot edit or delete
    const entryId = m1Create.body.data.entries[0].id;
    expect(
      (
        await request(app)
          .patch(`/api/v1/pather-entries/${entryId}`)
          .set('Authorization', `Bearer ${munshiToken}`)
          .send({ quantity: 1500 })
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .delete(`/api/v1/pather-entries/${entryId}`)
          .set('Authorization', `Bearer ${munshiToken}`)
      ).status
    ).toBe(403);

    // Home today-summary visible to munshi with production count only (no money)
    const todaySummary = await request(app)
      .get('/api/v1/pather-entries/today-summary')
      .set('Authorization', `Bearer ${munshiToken}`);
    expect(todaySummary.status).toBe(200);
    expect(todaySummary.body.data.totalBricks).toBe(2000);
    expect(todaySummary.body.data).not.toHaveProperty('totalWagePaise');

    // Munshi idempotent retry still replays 200 even after owner changes Labour.defaultRatePaise
    const mRetry1 = await request(app)
      .post('/api/v1/pather-entries/bulk')
      .set('Authorization', `Bearer ${munshiToken}`)
      .send({
        entryDate: today,
        patherLocationId: locationId,
        productItemId: itemId,
        entries: [{ labourId: pathera1Id, quantity: 600, clientRequestId: 'munshi-rate-replay-1' }],
      });
    expect(mRetry1.status).toBe(201);

    await request(app)
      .patch(`/api/v1/labour/${pathera1Id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ defaultRatePaise: 85000 });

    const mRetry2 = await request(app)
      .post('/api/v1/pather-entries/bulk')
      .set('Authorization', `Bearer ${munshiToken}`)
      .send({
        entryDate: today,
        patherLocationId: locationId,
        productItemId: itemId,
        entries: [{ labourId: pathera1Id, quantity: 600, clientRequestId: 'munshi-rate-replay-1' }],
      });
    expect(mRetry2.status).toBe(200);
    expect(mRetry2.body.data.idempotentReplay).toBe(true);
    expect(mRetry2.body.data.entries[0].id).toBe(mRetry1.body.data.entries[0].id);
  });

  test('edit preserves rate snapshot, supports changing labourId atomically, and reconciles ledger vs report after creates/edits/deletes', async () => {
    const date = getTodayIST();
    const createRes = await request(app)
      .post('/api/v1/pather-entries/bulk')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        entryDate: date,
        patherLocationId: locationId,
        productItemId: itemId,
        entries: [
          { labourId: pathera1Id, quantity: 1000 }, // 65000
          { labourId: pathera1Id, quantity: 2000 }, // 130000
        ],
      });
    const entry1Id = createRes.body.data.entries[0].id;
    const entry2Id = createRes.body.data.entries[1].id;

    // Changing Labour.defaultRatePaise must NOT affect existing entries
    await request(app)
      .patch(`/api/v1/labour/${pathera1Id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ defaultRatePaise: 90000 });

    // Edit entry1 quantity 1000 -> 1500 without rate: keeps original 65000 snapshot -> wage 97500
    const editQty = await request(app)
      .patch(`/api/v1/pather-entries/${entry1Id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ quantity: 1500 });
    expect(editQty.status).toBe(200);
    expect(editQty.body.data.entry.ratePerThousandPaise).toBe(65000);
    expect(editQty.body.data.entry.wagePaise).toBe(97500);

    // Edit entry2 to change labourId from pathera1 -> pathera2
    const editLabour = await request(app)
      .patch(`/api/v1/pather-entries/${entry2Id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ labourId: pathera2Id });
    expect(editLabour.status).toBe(200);

    // Delete entry1
    const delRes = await request(app)
      .delete(`/api/v1/pather-entries/${entry1Id}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(delRes.status).toBe(200);

    // Reconciliation: ledger pather_entry credits == /reports/pather/by-labour totalWagePaise
    const [ledger1, ledger2, report] = await Promise.all([
      request(app)
        .get(`/api/v1/labour/${pathera1Id}/ledger?fromDate=${date}&toDate=${date}`)
        .set('Authorization', `Bearer ${ownerToken}`),
      request(app)
        .get(`/api/v1/labour/${pathera2Id}/ledger?fromDate=${date}&toDate=${date}`)
        .set('Authorization', `Bearer ${ownerToken}`),
      request(app)
        .get(`/api/v1/reports/pather/by-labour?from=${date}&to=${date}`)
        .set('Authorization', `Bearer ${ownerToken}`),
    ]);

    const sumCredits = (entries) =>
      entries
        .filter((e) => e.refType === 'pather_entry')
        .reduce((acc, e) => acc + e.creditPaise, 0);

    expect(sumCredits(ledger1.body.data.entries)).toBe(0);
    expect(sumCredits(ledger2.body.data.entries)).toBe(130000);

    const p2Report = report.body.data.rows.find((r) => String(r.labourId) === pathera2Id);
    expect(p2Report.totalWagePaise).toBe(sumCredits(ledger2.body.data.entries));

    // AuditLog recorded create/update/soft_delete
    const logs = await AuditLog.find({ kilnId: ownerKilnId, entity: 'PatherEntry' });
    expect(logs.some((l) => l.action === 'update')).toBe(true);
    expect(logs.some((l) => l.action === 'soft_delete')).toBe(true);
  });

  test('tenant isolation on ProductItem, PatherLocation, PatherEntry, and reports', async () => {
    const date = getTodayIST();
    await request(app)
      .post('/api/v1/pather-entries/bulk')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        entryDate: date,
        patherLocationId: locationId,
        productItemId: itemId,
        entries: [{ labourId: pathera1Id, quantity: 1000 }],
      });

    const dailyB = await request(app)
      .get(`/api/v1/reports/pather/daily?date=${date}`)
      .set('Authorization', `Bearer ${otherOwnerToken}`);
    expect(dailyB.status).toBe(200);
    expect(dailyB.body.data.summary.totalBricks).toBe(0);

    const byLabourB = await request(app)
      .get(`/api/v1/reports/pather/by-labour?from=${date}&to=${date}`)
      .set('Authorization', `Bearer ${otherOwnerToken}`);
    expect(byLabourB.status).toBe(200);
    expect(byLabourB.body.data.rows).toHaveLength(0);

    const todayB = await request(app)
      .get('/api/v1/pather-entries/today-summary')
      .set('Authorization', `Bearer ${otherOwnerToken}`);
    expect(todayB.body.data.totalBricks).toBe(0);

    await expect(PatherEntry.find({})).rejects.toThrow(/Tenant scope violation/);
  });

  test('Pather daily and by-labour reports resolve Pathera and Jamadar names from Labour collection', async () => {
    const date = getTodayIST();
    const jamadarRes = await request(app)
      .post('/api/v1/labour')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'jamadar1', labourType: 'jamadar', wageType: 'daily', defaultRatePaise: 0 });
    expect(jamadarRes.status).toBe(201);
    const jamadarId = jamadarRes.body.data.labour.id;

    const munaRes = await request(app)
      .post('/api/v1/labour')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        name: 'muna',
        labourType: 'pathera',
        wageType: 'per_thousand',
        defaultRatePaise: 100000,
        agentId: jamadarId,
      });
    expect(munaRes.status).toBe(201);
    const munaId = munaRes.body.data.labour.id;

    const entryRes = await request(app)
      .post('/api/v1/pather-entries/bulk')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        entryDate: date,
        patherLocationId: locationId,
        productItemId: itemId,
        entries: [{ labourId: munaId, quantity: 3000 }],
      });
    expect(entryRes.status).toBe(201);

    const dailyRes = await request(app)
      .get(`/api/v1/reports/pather/daily?date=${date}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(dailyRes.status).toBe(200);
    const munaRow = dailyRes.body.data.byLabour.find((r) => String(r.labourId) === munaId);
    expect(munaRow).toBeDefined();
    expect(munaRow.name).toBe('muna');
    expect(munaRow.totalBricks).toBe(3000);
    expect(munaRow.totalWagePaise).toBe(300000);

    const jamRow = dailyRes.body.data.byAgent.find((r) => String(r.agentId) === jamadarId);
    expect(jamRow).toBeDefined();
    expect(jamRow.name).toBe('jamadar1');

    const byLabourRes = await request(app)
      .get(`/api/v1/reports/pather/by-labour?from=${date}&to=${date}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(byLabourRes.status).toBe(200);
    const rangeMuna = byLabourRes.body.data.rows.find((r) => String(r.labourId) === munaId);
    expect(rangeMuna).toBeDefined();
    expect(rangeMuna.name).toBe('muna');
    expect(rangeMuna.totalBricks).toBe(3000);
    expect(rangeMuna.totalWagePaise).toBe(300000);
  });
});
