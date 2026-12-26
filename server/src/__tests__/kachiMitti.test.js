const request = require('supertest');
const { User } = require('../models/User');
const { createApp } = require('../app');
const { KachiBharayeeEntry } = require('../models/KachiBharayeeEntry');
const { MittiEntry } = require('../models/MittiEntry');
const { Transaction } = require('../models/Transaction');
const { getTodayIST } = require('../services/ledger.service');

const app = createApp();

describe('Mitti & Kachi Bharayee API', () => {
  let ownerToken;
  let ownerKilnId;
  let munshiToken;
  let munshi2Token;
  let otherOwnerToken;

  let sourceId;
  let gherId;
  let itemId;
  let kachi1Id;
  let kachi2Id;
  let patheraId;

  beforeEach(async () => {
    const regA = await request(app).post('/api/v1/auth/register').send({
      kilnName: 'Kachi Bhatta A',
      kilnType: 'BTK',
      ownerName: 'Owner A',
      mobile: '9850000001',
      pin: '7913',
    });
    ownerToken = regA.body.data.accessToken;
    ownerKilnId = regA.body.data.activeKiln.id;

    await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Munshi 1', mobile: '9850000002', pin: '2468', role: 'munshi' });
    await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Munshi 2', mobile: '9850000003', pin: '2468', role: 'munshi' });

    munshiToken = (
      await request(app).post('/api/v1/auth/login').send({ mobile: '9850000002', pin: '2468' })
    ).body.data.accessToken;
    munshi2Token = (
      await request(app).post('/api/v1/auth/login').send({ mobile: '9850000003', pin: '2468' })
    ).body.data.accessToken;
    await User.updateMany({}, { $set: { mustChangePin: false } });

    otherOwnerToken = (
      await request(app).post('/api/v1/auth/register').send({
        kilnName: 'Kachi Bhatta B',
        kilnType: 'zigzag',
        ownerName: 'Owner B',
        mobile: '9860000001',
        pin: '4682',
      })
    ).body.data.accessToken;

    itemId = (
      await request(app).get('/api/v1/product-items').set('Authorization', `Bearer ${ownerToken}`)
    ).body.data.items[0].id;

    sourceId = (
      await request(app)
        .post('/api/v1/mitti-sources')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'East Field' })
    ).body.data.source.id;

    gherId = (
      await request(app)
        .post('/api/v1/ghers')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Gher 1' })
    ).body.data.gher.id;

    kachi1Id = (
      await request(app)
        .post('/api/v1/labour')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          name: 'Kachi Worker 1',
          labourType: 'kachi_bharayee',
          wageType: 'per_thousand',
          defaultRatePaise: 45000,
        })
    ).body.data.labour.id;

    kachi2Id = (
      await request(app)
        .post('/api/v1/labour')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          name: 'Kachi Worker 2',
          labourType: 'kachi_bharayee',
          wageType: 'per_thousand',
          defaultRatePaise: 50000,
        })
    ).body.data.labour.id;

    patheraId = (
      await request(app)
        .post('/api/v1/labour')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          name: 'Pathera Only',
          labourType: 'pathera',
          wageType: 'per_thousand',
          defaultRatePaise: 60000,
        })
    ).body.data.labour.id;
  });

  test('Mitti: quantityMilli validation, munshi 403 on costPaise, costPaise stripped on GET, and summary grouped by source x material x unit', async () => {
    const today = getTodayIST();

    // Munshi sending costPaise is rejected with 403 (not silently ignored)
    const munshiCost = await request(app)
      .post('/api/v1/mitti-entries')
      .set('Authorization', `Bearer ${munshiToken}`)
      .send({
        mittiSourceId: sourceId,
        materialType: 'mitti',
        quantity: '2.5',
        unit: 'trolley',
        costPaise: 150000,
      });
    expect(munshiCost.status).toBe(403);
    expect(munshiCost.body.error.code).toBe('FORBIDDEN_COST_FIELD');

    // >3 decimals rejected
    const badDec = await request(app)
      .post('/api/v1/mitti-entries')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        mittiSourceId: sourceId,
        materialType: 'mitti',
        quantity: '1.2345',
        unit: 'trolley',
      });
    expect(badDec.status).toBe(400);

    // Munshi creates valid entry without costPaise
    const m1 = await request(app)
      .post('/api/v1/mitti-entries')
      .set('Authorization', `Bearer ${munshiToken}`)
      .send({
        entryDate: today,
        mittiSourceId: sourceId,
        materialType: 'mitti',
        quantity: '1.5',
        unit: 'trolley',
        clientRequestId: 'm-1',
      });
    expect(m1.status).toBe(201);
    expect(m1.body.data.entry.quantityMilli).toBe(1500);
    expect(m1.body.data.entry).not.toHaveProperty('costPaise');

    // Owner creates another unit (truck) for same source + material
    const o1 = await request(app)
      .post('/api/v1/mitti-entries')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        entryDate: today,
        mittiSourceId: sourceId,
        materialType: 'mitti',
        quantity: 2,
        unit: 'truck',
        costPaise: 300000,
      });
    expect(o1.status).toBe(201);

    // Munshi GET /mitti-entries sees only own today entry without costPaise
    const munshiList = await request(app)
      .get('/api/v1/mitti-entries')
      .set('Authorization', `Bearer ${munshiToken}`);
    expect(munshiList.status).toBe(200);
    expect(munshiList.body.data.entries).toHaveLength(1);
    expect(munshiList.body.data.entries[0]).not.toHaveProperty('costPaise');

    // Summary groups by source x material x unit (never adds trolley + truck together)
    const summary = await request(app)
      .get(`/api/v1/reports/mitti/summary?from=${today}&to=${today}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(summary.status).toBe(200);
    expect(summary.body.data.rows).toHaveLength(2);
    const trolleyRow = summary.body.data.rows.find((r) => r.unit === 'trolley');
    const truckRow = summary.body.data.rows.find((r) => r.unit === 'truck');
    expect(trolleyRow.totalQuantityMilli).toBe(1500);
    expect(truckRow.totalQuantityMilli).toBe(2000);
    expect(truckRow.totalCostPaise).toBe(300000);
  });

  test('Kachi Bharayee: bulk atomic rollback, rate-0 rejection, duplicate warning, idempotency 200/409, and munshi retry after rate change', async () => {
    const today = getTodayIST();

    // Pathera labour rejected & rolls back valid row
    const rollbackRes = await request(app)
      .post('/api/v1/kachi-bharayee/bulk')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        entryDate: today,
        gherId,
        productItemId: itemId,
        entries: [
          { labourId: kachi1Id, quantity: 1000 },
          { labourId: patheraId, quantity: 500 },
        ],
      });
    expect(rollbackRes.status).toBe(400);
    expect(await KachiBharayeeEntry.countDocuments({ kilnId: ownerKilnId })).toBe(0);

    // Rate 0 rejected for per_thousand
    const zeroRate = (
      await request(app)
        .post('/api/v1/labour')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Zero Kachi', labourType: 'kachi_bharayee', wageType: 'per_thousand', defaultRatePaise: 0 })
    ).body.data.labour.id;

    const zeroRes = await request(app)
      .post('/api/v1/kachi-bharayee/bulk')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        entryDate: today,
        gherId,
        productItemId: itemId,
        entries: [{ labourId: zeroRate, quantity: 500 }],
      });
    expect(zeroRes.status).toBe(400);
    expect(zeroRes.body.error.code).toBe('MISSING_KACHI_RATE');

    // Munshi creates bulk with duplicate in-request -> duplicate warning
    const mCreate = await request(app)
      .post('/api/v1/kachi-bharayee/bulk')
      .set('Authorization', `Bearer ${munshiToken}`)
      .send({
        entryDate: today,
        gherId,
        productItemId: itemId,
        entries: [
          { labourId: kachi1Id, quantity: 1000, clientRequestId: 'kb-m-1' },
          { labourId: kachi1Id, quantity: 200, clientRequestId: 'kb-m-2' },
          { labourId: kachi2Id, quantity: 0 }, // skipped
        ],
      });
    expect(mCreate.status).toBe(201);
    expect(mCreate.body.data.entries).toHaveLength(2);
    expect(mCreate.body.data.warnings.some((w) => w.code === 'DUPLICATE_KACHI_ENTRY')).toBe(true);
    expect(mCreate.body.data.entries[0]).not.toHaveProperty('wagePaise');
    expect(mCreate.body.data.entries[0]).not.toHaveProperty('ratePerThousandPaise');

    // Owner changes kachi1 defaultRatePaise -> munshi retry STILL replays 200
    await request(app)
      .patch(`/api/v1/labour/${kachi1Id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ defaultRatePaise: 55000 });

    const mRetry = await request(app)
      .post('/api/v1/kachi-bharayee/bulk')
      .set('Authorization', `Bearer ${munshiToken}`)
      .send({
        entryDate: today,
        gherId,
        productItemId: itemId,
        entries: [
          { labourId: kachi1Id, quantity: 1000, clientRequestId: 'kb-m-1' },
          { labourId: kachi1Id, quantity: 200, clientRequestId: 'kb-m-2' },
        ],
      });
    expect(mRetry.status).toBe(200);
    expect(mRetry.body.data.idempotentReplay).toBe(true);

    // Changed payload with same key -> 409 IDEMPOTENCY_KEY_REUSED
    const mConflict = await request(app)
      .post('/api/v1/kachi-bharayee/bulk')
      .set('Authorization', `Bearer ${munshiToken}`)
      .send({
        entryDate: today,
        gherId,
        productItemId: itemId,
        entries: [{ labourId: kachi1Id, quantity: 1500, clientRequestId: 'kb-m-1' }],
      });
    expect(mConflict.status).toBe(409);
    expect(mConflict.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');

    // Munshi 2 creates entry; Munshi 1 sees only own today entries without wage/rate
    await request(app)
      .post('/api/v1/kachi-bharayee/bulk')
      .set('Authorization', `Bearer ${munshi2Token}`)
      .send({
        entryDate: today,
        gherId,
        productItemId: itemId,
        entries: [{ labourId: kachi2Id, quantity: 500 }],
      });

    const m1List = await request(app)
      .get('/api/v1/kachi-bharayee')
      .set('Authorization', `Bearer ${munshiToken}`);
    expect(m1List.status).toBe(200);
    expect(m1List.body.data.entries).toHaveLength(2);
    expect(m1List.body.data.entries[0]).not.toHaveProperty('wagePaise');
    expect(m1List.body.data.entries[0]).not.toHaveProperty('ratePerThousandPaise');

    // Munshi today-summary has totalBricks only, no money fields
    const todaySum = await request(app)
      .get('/api/v1/kachi-bharayee/today-summary')
      .set('Authorization', `Bearer ${munshiToken}`);
    expect(todaySum.status).toBe(200);
    expect(todaySum.body.data.totalBricks).toBe(1700);
    expect(todaySum.body.data).not.toHaveProperty('totalWagePaise');
    expect(todaySum.body.data).not.toHaveProperty('costPaise');
    expect(todaySum.body.data).not.toHaveProperty('ratePerThousandPaise');

    // Already-existing same date + labour + gher + item triggers duplicate warning across requests
    const dupAcross = await request(app)
      .post('/api/v1/kachi-bharayee/bulk')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        entryDate: today,
        gherId,
        productItemId: itemId,
        entries: [{ labourId: kachi1Id, quantity: 300 }],
      });
    expect(dupAcross.status).toBe(201);
    expect(
      dupAcross.body.data.warnings.some(
        (w) => w.code === 'DUPLICATE_KACHI_ENTRY' && w.reason === 'already_exists'
      )
    ).toBe(true);

    // Non-per_thousand labour records quantity with wagePaise 0, no Transaction, and warning
    const dailyKachi = (
      await request(app)
        .post('/api/v1/labour')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Daily Kachi', labourType: 'kachi_bharayee', wageType: 'daily', defaultRatePaise: 40000 })
    ).body.data.labour.id;

    const nonPerThousand = await request(app)
      .post('/api/v1/kachi-bharayee/bulk')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        entryDate: today,
        gherId,
        productItemId: itemId,
        entries: [{ labourId: dailyKachi, quantity: 400 }],
      });
    expect(nonPerThousand.status).toBe(201);
    expect(nonPerThousand.body.data.entries[0].wagePaise).toBe(0);
    expect(nonPerThousand.body.data.warnings.some((w) => w.code === 'NON_PER_THOUSAND_LABOUR')).toBe(
      true
    );
    expect(
      await Transaction.countDocuments({
        kilnId: ownerKilnId,
        refType: 'kachi_bharayee_entry',
        refId: nonPerThousand.body.data.entries[0].id,
      })
    ).toBe(0);
  });

  test('Kachi Bharayee edit (including labourId change), delete, reconciliation, and tenant isolation', async () => {
    const today = getTodayIST();
    const res = await request(app)
      .post('/api/v1/kachi-bharayee/bulk')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        entryDate: today,
        gherId,
        productItemId: itemId,
        entries: [
          { labourId: kachi1Id, quantity: 1000 }, // 45000
          { labourId: kachi1Id, quantity: 2000 }, // 90000
        ],
      });
    const e1Id = res.body.data.entries[0].id;
    const e2Id = res.body.data.entries[1].id;

    // Edit e1 quantity 1000 -> 1500 after changing defaultRatePaise -> keeps 45000 snapshot (wage 67500)
    await request(app)
      .patch(`/api/v1/labour/${kachi1Id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ defaultRatePaise: 99000 });

    const edit1 = await request(app)
      .patch(`/api/v1/kachi-bharayee/${e1Id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ quantity: 1500 });
    expect(edit1.status).toBe(200);
    expect(edit1.body.data.entry.ratePerThousandPaise).toBe(45000);
    expect(edit1.body.data.entry.wagePaise).toBe(67500);

    // Non-round half-up wage check: 1001 bricks @ 45500 -> (45545500 + 500) / 1000 = 45546
    const halfUpRes = await request(app)
      .post('/api/v1/kachi-bharayee/bulk')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        entryDate: today,
        gherId,
        productItemId: itemId,
        entries: [{ labourId: kachi1Id, quantity: 1001, ratePerThousandPaise: 45500 }],
      });
    expect(halfUpRes.status).toBe(201);
    expect(halfUpRes.body.data.entries[0].wagePaise).toBe(45546);
    const halfUpTx = await Transaction.findOne({
      kilnId: ownerKilnId,
      refType: 'kachi_bharayee_entry',
      refId: halfUpRes.body.data.entries[0].id,
    });
    expect(halfUpTx.creditPaise).toBe(45546);
    expect(halfUpTx.debitPaise).toBe(0);
    await request(app)
      .delete(`/api/v1/kachi-bharayee/${halfUpRes.body.data.entries[0].id}`)
      .set('Authorization', `Bearer ${ownerToken}`);

    // Edit e2 labourId kachi1 -> kachi2 (atomic Transaction move)
    const edit2 = await request(app)
      .patch(`/api/v1/kachi-bharayee/${e2Id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ labourId: kachi2Id });
    expect(edit2.status).toBe(200);

    // Delete e1 -> soft-deletes Transaction
    expect(
      (
        await request(app)
          .delete(`/api/v1/kachi-bharayee/${e1Id}`)
          .set('Authorization', `Bearer ${ownerToken}`)
      ).status
    ).toBe(200);
    expect(
      await Transaction.findOne({
        kilnId: ownerKilnId,
        refType: 'kachi_bharayee_entry',
        refId: e1Id,
      })
    ).toBeNull();

    // Reconciliation: ledger kachi_bharayee_entry credits == /reports/kachi-bharayee/by-labour
    const [ledger1, ledger2, report] = await Promise.all([
      request(app)
        .get(`/api/v1/labour/${kachi1Id}/ledger?fromDate=${today}&toDate=${today}`)
        .set('Authorization', `Bearer ${ownerToken}`),
      request(app)
        .get(`/api/v1/labour/${kachi2Id}/ledger?fromDate=${today}&toDate=${today}`)
        .set('Authorization', `Bearer ${ownerToken}`),
      request(app)
        .get(`/api/v1/reports/kachi-bharayee/by-labour?from=${today}&to=${today}`)
        .set('Authorization', `Bearer ${ownerToken}`),
    ]);

    const sumKachiCredits = (entries) =>
      entries
        .filter((e) => e.refType === 'kachi_bharayee_entry')
        .reduce((acc, e) => acc + e.creditPaise, 0);

    expect(sumKachiCredits(ledger1.body.data.entries)).toBe(0);
    expect(sumKachiCredits(ledger2.body.data.entries)).toBe(90000);
    const k2Row = report.body.data.rows.find((r) => String(r.labourId) === kachi2Id);
    expect(k2Row.totalWagePaise).toBe(sumKachiCredits(ledger2.body.data.entries));

    // Tenant isolation across endpoints, models, and report aggregations
    const mittiA = await request(app)
      .post('/api/v1/mitti-entries')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ mittiSourceId: sourceId, materialType: 'mitti', quantity: 1, unit: 'trolley' });
    const mittiAId = mittiA.body.data.entry.id;

    expect(
      (await request(app).get('/api/v1/mitti-sources').set('Authorization', `Bearer ${otherOwnerToken}`)).body.data
        .sources
    ).toHaveLength(0);
    expect(
      (await request(app).get('/api/v1/ghers').set('Authorization', `Bearer ${otherOwnerToken}`)).body.data.ghers
    ).toHaveLength(0);
    expect(
      (await request(app).get('/api/v1/mitti-entries').set('Authorization', `Bearer ${otherOwnerToken}`)).body.data
        .entries
    ).toHaveLength(0);
    expect(
      (await request(app).get('/api/v1/kachi-bharayee').set('Authorization', `Bearer ${otherOwnerToken}`)).body.data
        .entries
    ).toHaveLength(0);
    expect(
      (
        await request(app)
          .patch(`/api/v1/mitti-entries/${mittiAId}`)
          .set('Authorization', `Bearer ${otherOwnerToken}`)
          .send({ quantity: 5 })
      ).status
    ).toBe(404);
    expect(
      (
        await request(app)
          .patch(`/api/v1/kachi-bharayee/${e2Id}`)
          .set('Authorization', `Bearer ${otherOwnerToken}`)
          .send({ quantity: 5 })
      ).status
    ).toBe(404);

    const dailyB = await request(app)
      .get(`/api/v1/reports/kachi-bharayee/daily?date=${today}`)
      .set('Authorization', `Bearer ${otherOwnerToken}`);
    expect(dailyB.body.data.summary.totalBricks).toBe(0);

    const mittiSumB = await request(app)
      .get(`/api/v1/reports/mitti/summary?from=${today}&to=${today}`)
      .set('Authorization', `Bearer ${otherOwnerToken}`);
    expect(mittiSumB.body.data.rows).toHaveLength(0);

    await expect(KachiBharayeeEntry.find({})).rejects.toThrow(/Tenant scope violation/);
    await expect(MittiEntry.find({})).rejects.toThrow(/Tenant scope violation/);
    await expect(Transaction.find({})).rejects.toThrow(/Tenant scope violation/);
  });

  test('rejects inactive or soft-deleted labour, gher, product item, and mitti source', async () => {
    const today = getTodayIST();

    // Inactive labour rejected
    await request(app)
      .patch(`/api/v1/labour/${kachi1Id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ isActive: false });
    const inactLab = await request(app)
      .post('/api/v1/kachi-bharayee/bulk')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        entryDate: today,
        gherId,
        productItemId: itemId,
        entries: [{ labourId: kachi1Id, quantity: 500 }],
      });
    expect(inactLab.status).toBe(400);

    // Soft-deleted gher rejected
    await request(app)
      .delete(`/api/v1/ghers/${gherId}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    const delGher = await request(app)
      .post('/api/v1/kachi-bharayee/bulk')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        entryDate: today,
        gherId,
        productItemId: itemId,
        entries: [{ labourId: kachi2Id, quantity: 500 }],
      });
    expect(delGher.status).toBe(400);

    // Inactive product item rejected
    await request(app)
      .patch(`/api/v1/product-items/${itemId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ isActive: false });
    const gher2 = (
      await request(app)
        .post('/api/v1/ghers')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Gher 2' })
    ).body.data.gher.id;
    const inactItem = await request(app)
      .post('/api/v1/kachi-bharayee/bulk')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        entryDate: today,
        gherId: gher2,
        productItemId: itemId,
        entries: [{ labourId: kachi2Id, quantity: 500 }],
      });
    expect(inactItem.status).toBe(400);

    // Soft-deleted mitti source rejected
    await request(app)
      .delete(`/api/v1/mitti-sources/${sourceId}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    const delSrc = await request(app)
      .post('/api/v1/mitti-entries')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ mittiSourceId: sourceId, materialType: 'mitti', quantity: 1, unit: 'trolley' });
    expect(delSrc.status).toBe(400);
  });

  test('Kachi Bharayee daily and by-labour reports resolve labour names', async () => {
    const today = getTodayIST();
    const kachiRes = await request(app)
      .post('/api/v1/labour')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Kachi Worker', labourType: 'kachi_bharayee', wageType: 'per_thousand', defaultRatePaise: 50000 });
    expect(kachiRes.status).toBe(201);
    const kId = kachiRes.body.data.labour.id;

    const gherRes = await request(app)
      .post('/api/v1/ghers')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Gher Report Test' });
    const gId = gherRes.body.data.gher.id;

    const itemRes = await request(app)
      .post('/api/v1/product-items')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ nameHi: 'अव्वल', nameEn: 'First Class' });
    const itId = itemRes.body.data.item.id;

    await request(app)
      .post('/api/v1/kachi-bharayee/bulk')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ entryDate: today, gherId: gId, productItemId: itId, entries: [{ labourId: kId, quantity: 2000 }] });

    const dailyRes = await request(app)
      .get(`/api/v1/reports/kachi-bharayee/daily?date=${today}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(dailyRes.status).toBe(200);
    const row = dailyRes.body.data.byLabour.find((r) => String(r.labourId) === kId);
    expect(row?.name).toBe('Kachi Worker');

    const byLabourRes = await request(app)
      .get(`/api/v1/reports/kachi-bharayee/by-labour?from=${today}&to=${today}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(byLabourRes.status).toBe(200);
    const rangeRow = byLabourRes.body.data.rows.find((r) => String(r.labourId) === kId);
    expect(rangeRow?.name).toBe('Kachi Worker');
  });
});
