const request = require('supertest');
const { User } = require('../models/User');
const { createApp } = require('../app');
const { FuelType } = require('../models/FuelType');
const { JalayeeEntry } = require('../models/JalayeeEntry');
const { Transaction } = require('../models/Transaction');
const { AuditLog } = require('../models/AuditLog');
const { getTodayIST, getYesterdayIST } = require('../services/ledger.service');

const app = createApp();

describe('Jalayee & Fuel Records API', () => {
  let ownerToken;
  let ownerKilnId;
  let munshiToken;
  let munshi2Token;
  let accountantToken;
  let otherOwnerToken;

  let gherId;
  let fuelCoalId;
  let fuelWoodId;
  let jalayeeLabourId;
  let patheraId;
  let kachiId;

  beforeEach(async () => {
    const regA = await request(app).post('/api/v1/auth/register').send({
      kilnName: 'Jalayee Bhatta A',
      kilnType: 'BTK',
      ownerName: 'Owner A',
      mobile: '9910000001',
      pin: '7913',
    });
    ownerToken = regA.body.data.accessToken;
    ownerKilnId = regA.body.data.activeKiln.id;

    await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Munshi 1', mobile: '9910000002', pin: '2468', role: 'munshi' });
    await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Munshi 2', mobile: '9910000003', pin: '2468', role: 'munshi' });
    await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Acc A', mobile: '9910000004', pin: '3691', role: 'accountant' });

    munshiToken = (
      await request(app).post('/api/v1/auth/login').send({ mobile: '9910000002', pin: '2468' })
    ).body.data.accessToken;
    munshi2Token = (
      await request(app).post('/api/v1/auth/login').send({ mobile: '9910000003', pin: '2468' })
    ).body.data.accessToken;
    accountantToken = (
      await request(app).post('/api/v1/auth/login').send({ mobile: '9910000004', pin: '3691' })
    ).body.data.accessToken;
    await User.updateMany({}, { $set: { mustChangePin: false } });

    otherOwnerToken = (
      await request(app).post('/api/v1/auth/register').send({
        kilnName: 'Jalayee Bhatta B',
        kilnType: 'zigzag',
        ownerName: 'Owner B',
        mobile: '9920000001',
        pin: '4682',
      })
    ).body.data.accessToken;

    const fuels = (
      await request(app).get('/api/v1/fuel-types').set('Authorization', `Bearer ${ownerToken}`)
    ).body.data.fuelTypes;
    fuelCoalId = fuels[0].id;
    fuelWoodId = fuels[1].id;

    gherId = (
      await request(app)
        .post('/api/v1/ghers')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Gher 1' })
    ).body.data.gher.id;

    jalayeeLabourId = (
      await request(app)
        .post('/api/v1/labour')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Fireman 1', labourType: 'jalayee', wageType: 'monthly', defaultRatePaise: 1200000 })
    ).body.data.labour.id;

    patheraId = (
      await request(app)
        .post('/api/v1/labour')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Pathera', labourType: 'pathera', wageType: 'per_thousand', defaultRatePaise: 65000 })
    ).body.data.labour.id;

    kachiId = (
      await request(app)
        .post('/api/v1/labour')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Kachi', labourType: 'kachi_bharayee', wageType: 'per_thousand', defaultRatePaise: 45000 })
    ).body.data.labour.id;
  });

  test('FuelType seeding: seeded at registration, POST /fuel-types/seed is idempotent, owner-only, and kilnId-scoped', async () => {
    const initial = await request(app)
      .get('/api/v1/fuel-types')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(initial.body.data.fuelTypes).toHaveLength(3);

    // Munshi & Accountant get 403 on /seed
    expect(
      (await request(app).post('/api/v1/fuel-types/seed').set('Authorization', `Bearer ${munshiToken}`))
        .status
    ).toBe(403);
    expect(
      (await request(app).post('/api/v1/fuel-types/seed').set('Authorization', `Bearer ${accountantToken}`))
        .status
    ).toBe(403);

    // Delete all fuel types in Kiln A to simulate pre-existing kiln, then seed twice
    await FuelType.updateMany({ kilnId: ownerKilnId }, { $set: { isDeleted: true } });
    const seed1 = await request(app)
      .post('/api/v1/fuel-types/seed')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(seed1.status).toBe(201);
    expect(seed1.body.data.seededCount).toBe(3);

    const seed2 = await request(app)
      .post('/api/v1/fuel-types/seed')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(seed2.status).toBe(200);
    expect(seed2.body.data.seededCount).toBe(0);
    expect(seed2.body.data.alreadySeeded).toBe(true);
    expect(await FuelType.countDocuments({ kilnId: ownerKilnId })).toBe(3);
  });

  test('per-unit maxFuelQuantityMilliPerEntryByUnit is owner-only and rejects oversized quantity for chosen unit', async () => {
    const today = getTodayIST();

    // Accountant & Munshi cannot change per-unit cap
    expect(
      (
        await request(app)
          .patch('/api/v1/kiln')
          .set('Authorization', `Bearer ${accountantToken}`)
          .send({ maxFuelQuantityMilliPerEntryByUnit: { tonne: 5000 } })
      ).status
    ).toBe(403);

    expect(
      (
        await request(app)
          .patch('/api/v1/kiln')
          .set('Authorization', `Bearer ${munshiToken}`)
          .send({ maxFuelQuantityMilliPerEntryByUnit: { tonne: 5000 } })
      ).status
    ).toBe(403);

    // Owner sets tonne cap to 5 tonnes (5000 milli)
    const setCap = await request(app)
      .patch('/api/v1/kiln')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ maxFuelQuantityMilliPerEntryByUnit: { tonne: 5000 } });
    expect(setCap.status).toBe(200);

    // 6 tonnes rejected
    const over = await request(app)
      .post('/api/v1/jalayee')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        entryDate: today,
        gherId,
        fuelTypeId: fuelCoalId,
        fuelQuantity: '6',
        fuelUnit: 'tonne',
        stage: 'ongoing',
      });
    expect(over.status).toBe(400);
    expect(over.body.error.code).toBe('MAX_QUANTITY_EXCEEDED');

    // 4 decimals, 0, and negative rejected
    for (const badQty of ['1.2345', '0', '-2']) {
      const r = await request(app)
        .post('/api/v1/jalayee')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          entryDate: today,
          gherId,
          fuelTypeId: fuelCoalId,
          fuelQuantity: badQty,
          fuelUnit: 'tonne',
        });
      expect(r.status).toBe(400);
    }
  });

  test('munshi 403 on fuelCostPaise, cost stripped on GET, date window enforced, idempotency 200/409, duplicate & completed-before-started warnings, no Transaction ever posted', async () => {
    const today = getTodayIST();
    const yesterday = getYesterdayIST();
    const twoDaysAgo = new Date(Date.now() - 2 * 86400000).toLocaleDateString('en-CA', {
      timeZone: 'Asia/Kolkata',
    });

    // Munshi sending fuelCostPaise -> 403 FORBIDDEN_COST_FIELD
    const mCost = await request(app)
      .post('/api/v1/jalayee')
      .set('Authorization', `Bearer ${munshiToken}`)
      .send({
        entryDate: today,
        gherId,
        fuelTypeId: fuelCoalId,
        fuelQuantity: '1.25',
        fuelUnit: 'tonne',
        fuelCostPaise: 500000,
      });
    expect(mCost.status).toBe(403);
    expect(mCost.body.error.code).toBe('FORBIDDEN_COST_FIELD');

    // Munshi 2 days ago -> 403 DATE_NOT_ALLOWED_FOR_ROLE
    const mOld = await request(app)
      .post('/api/v1/jalayee')
      .set('Authorization', `Bearer ${munshiToken}`)
      .send({
        entryDate: twoDaysAgo,
        gherId,
        fuelTypeId: fuelCoalId,
        fuelQuantity: '1.25',
        fuelUnit: 'tonne',
      });
    expect(mOld.status).toBe(403);
    expect(mOld.body.error.code).toBe('DATE_NOT_ALLOWED_FOR_ROLE');

    // Munshi yesterday allowed + idempotency 200/409
    const m1 = await request(app)
      .post('/api/v1/jalayee')
      .set('Authorization', `Bearer ${munshiToken}`)
      .send({
        entryDate: yesterday,
        gherId,
        labourId: jalayeeLabourId,
        fuelTypeId: fuelCoalId,
        fuelQuantity: '1.25',
        fuelUnit: 'tonne',
        stage: 'completed',
        clientRequestId: 'jal-1',
      });
    expect(m1.status).toBe(201);
    expect(m1.body.data.entry.fuelQuantityMilli).toBe(1250);
    expect(m1.body.data.entry).not.toHaveProperty('fuelCostPaise');
    expect(await Transaction.countDocuments({ kilnId: ownerKilnId })).toBe(0);

    const mReplay = await request(app)
      .post('/api/v1/jalayee')
      .set('Authorization', `Bearer ${munshiToken}`)
      .send({
        entryDate: yesterday,
        gherId,
        labourId: jalayeeLabourId,
        fuelTypeId: fuelCoalId,
        fuelQuantity: '1.25',
        fuelUnit: 'tonne',
        stage: 'completed',
        clientRequestId: 'jal-1',
      });
    expect(mReplay.status).toBe(200);
    expect(mReplay.body.data.idempotentReplay).toBe(true);

    const mConflict = await request(app)
      .post('/api/v1/jalayee')
      .set('Authorization', `Bearer ${munshiToken}`)
      .send({
        entryDate: yesterday,
        gherId,
        labourId: jalayeeLabourId,
        fuelTypeId: fuelCoalId,
        fuelQuantity: '2.0',
        fuelUnit: 'tonne',
        stage: 'completed',
        clientRequestId: 'jal-1',
      });
    expect(mConflict.status).toBe(409);
    expect(mConflict.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');

    // Duplicate + GHER_ALREADY_COMPLETED_TODAY warning when 'started' posted on same date as 'completed'
    const dupAndStarted = await request(app)
      .post('/api/v1/jalayee')
      .set('Authorization', `Bearer ${munshiToken}`)
      .send({
        entryDate: yesterday,
        gherId,
        fuelTypeId: fuelCoalId,
        fuelQuantity: '0.5',
        fuelUnit: 'tonne',
        stage: 'started',
      });
    expect(dupAndStarted.status).toBe(201);
    expect(
      dupAndStarted.body.data.warnings.some((w) => w.code === 'DUPLICATE_JALAYEE_ENTRY')
    ).toBe(true);
    expect(
      dupAndStarted.body.data.warnings.some((w) => w.code === 'GHER_ALREADY_COMPLETED_TODAY')
    ).toBe(true);

    // Munshi 1 today entry + Munshi 2 today entry -> Munshi 1 GET /jalayee sees only own today entry without fuelCostPaise
    await request(app)
      .post('/api/v1/jalayee')
      .set('Authorization', `Bearer ${munshiToken}`)
      .send({
        entryDate: today,
        gherId,
        fuelTypeId: fuelCoalId,
        fuelQuantity: 2,
        fuelUnit: 'tonne',
        stage: 'ongoing',
      });
    await request(app)
      .post('/api/v1/jalayee')
      .set('Authorization', `Bearer ${munshi2Token}`)
      .send({
        entryDate: today,
        gherId,
        fuelTypeId: fuelWoodId,
        fuelQuantity: 5,
        fuelUnit: 'quintal',
        stage: 'ongoing',
      });

    const m1List = await request(app)
      .get('/api/v1/jalayee')
      .set('Authorization', `Bearer ${munshiToken}`);
    expect(m1List.status).toBe(200);
    expect(m1List.body.data.entries).toHaveLength(1);
    expect(m1List.body.data.entries[0]).not.toHaveProperty('fuelCostPaise');

    const todaySum = await request(app)
      .get('/api/v1/jalayee/today-summary')
      .set('Authorization', `Bearer ${munshiToken}`);
    expect(todaySum.status).toBe(200);
    expect(todaySum.body.data.entryCount).toBe(2);
    expect(todaySum.body.data.ghersFiredCount).toBe(1);
  });

  test('edit/delete with AuditLog (owner/accountant only), reports never mix units, fuel-per-thousand integer math & 0-bricks null, and range cap', async () => {
    const today = getTodayIST();

    const j1 = await request(app)
      .post('/api/v1/jalayee')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        entryDate: today,
        gherId,
        fuelTypeId: fuelCoalId,
        fuelQuantity: 2,
        fuelUnit: 'tonne',
        fuelCostPaise: 1500000,
      });
    const j1Id = j1.body.data.entry.id;

    // Munshi cannot edit or delete
    expect(
      (
        await request(app)
          .patch(`/api/v1/jalayee/${j1Id}`)
          .set('Authorization', `Bearer ${munshiToken}`)
          .send({ fuelQuantity: 3 })
      ).status
    ).toBe(403);

    // Owner edits quantity 2 -> 3 tonne (3000 milli)
    const editRes = await request(app)
      .patch(`/api/v1/jalayee/${j1Id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ fuelQuantity: 3 });
    expect(editRes.status).toBe(200);
    expect(editRes.body.data.entry.fuelQuantityMilli).toBe(3000);

    // Same fuelType in different unit (kg) stays separate in reports
    await request(app)
      .post('/api/v1/jalayee')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        entryDate: today,
        gherId,
        fuelTypeId: fuelCoalId,
        fuelQuantity: 500,
        fuelUnit: 'kg',
      });

    const dailyRep = await request(app)
      .get(`/api/v1/reports/jalayee/daily?date=${today}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(dailyRep.status).toBe(200);
    expect(dailyRep.body.data.byFuel).toHaveLength(2);

    const fuelSum = await request(app)
      .get(`/api/v1/reports/jalayee/fuel-summary?from=${today}&to=${today}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(fuelSum.status).toBe(200);
    expect(fuelSum.body.data.rows).toHaveLength(2);

    // fuel-per-thousand when 0 bricks loaded -> null (no division by zero)
    const fptZero = await request(app)
      .get(`/api/v1/reports/jalayee/fuel-per-thousand?from=${today}&to=${today}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(fptZero.status).toBe(200);
    expect(fptZero.body.data.rows[0].fuelQuantityMilliPerThousandBricks).toBeNull();

    // Load 15000 bricks into gherId via KachiBharayee -> 3000 milli tonne / 15k = 200 milli per 1000 bricks
    const itemId = (
      await request(app).get('/api/v1/product-items').set('Authorization', `Bearer ${ownerToken}`)
    ).body.data.items[0].id;
    await request(app)
      .post('/api/v1/kachi-bharayee/bulk')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        entryDate: today,
        gherId,
        productItemId: itemId,
        entries: [{ labourId: kachiId, quantity: 15000 }],
      });

    const fptReal = await request(app)
      .get(`/api/v1/reports/jalayee/fuel-per-thousand?from=${today}&to=${today}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(fptReal.status).toBe(200);
    const tonneRow = fptReal.body.data.rows.find((r) => r.fuelUnit === 'tonne');
    expect(tonneRow.fuelQuantityMilliPerThousandBricks).toBe(200);

    // Date range cap >366 days
    for (const url of [
      '/api/v1/reports/jalayee/fuel-summary?from=2025-01-01&to=2026-12-05',
      '/api/v1/reports/jalayee/fuel-per-thousand?from=2025-01-01&to=2026-12-05',
    ]) {
      const r = await request(app).get(url).set('Authorization', `Bearer ${ownerToken}`);
      expect(r.status).toBe(400);
      expect(r.body.error.code).toBe('REPORT_RANGE_TOO_LARGE');
    }

    // Delete j1 + verify AuditLog & zero Transactions for jalayee
    expect(
      (
        await request(app)
          .delete(`/api/v1/jalayee/${j1Id}`)
          .set('Authorization', `Bearer ${ownerToken}`)
      ).status
    ).toBe(200);
    const logs = await AuditLog.find({ kilnId: ownerKilnId, entity: 'JalayeeEntry' });
    expect(logs.some((l) => l.action === 'update')).toBe(true);
    expect(logs.some((l) => l.action === 'soft_delete')).toBe(true);
    expect(
      await Transaction.countDocuments({ kilnId: ownerKilnId, accountType: 'labour', refType: 'jalayee_entry' })
    ).toBe(0);
  });

  test('tenant isolation and rejected inactive/deleted/wrong-type records', async () => {
    const today = getTodayIST();
    const j1 = await request(app)
      .post('/api/v1/jalayee')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        entryDate: today,
        gherId,
        fuelTypeId: fuelCoalId,
        fuelQuantity: 1,
        fuelUnit: 'tonne',
      });
    const jId = j1.body.data.entry.id;

    // Wrong labour type rejected
    expect(
      (
        await request(app)
          .post('/api/v1/jalayee')
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({
            entryDate: today,
            gherId,
            labourId: patheraId,
            fuelTypeId: fuelCoalId,
            fuelQuantity: 1,
            fuelUnit: 'tonne',
          })
      ).status
    ).toBe(400);

    // Tenant isolation
    expect(
      (await request(app).get('/api/v1/jalayee').set('Authorization', `Bearer ${otherOwnerToken}`)).body
        .data.entries
    ).toHaveLength(0);
    expect(
      (
        await request(app)
          .patch(`/api/v1/jalayee/${jId}`)
          .set('Authorization', `Bearer ${otherOwnerToken}`)
          .send({ fuelQuantity: 2 })
      ).status
    ).toBe(404);
    expect(
      (
        await request(app)
          .get(`/api/v1/reports/jalayee/fuel-summary?from=${today}&to=${today}`)
          .set('Authorization', `Bearer ${otherOwnerToken}`)
      ).body.data.rows
    ).toHaveLength(0);

    // Inactive / soft-deleted rejections
    await request(app)
      .delete(`/api/v1/fuel-types/${fuelCoalId}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(
      (
        await request(app)
          .post('/api/v1/jalayee')
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({
            entryDate: today,
            gherId,
            fuelTypeId: fuelCoalId,
            fuelQuantity: 1,
            fuelUnit: 'tonne',
          })
      ).status
    ).toBe(400);

    await expect(FuelType.find({})).rejects.toThrow(/Tenant scope violation/);
    await expect(JalayeeEntry.find({})).rejects.toThrow(/Tenant scope violation/);
  });
});
