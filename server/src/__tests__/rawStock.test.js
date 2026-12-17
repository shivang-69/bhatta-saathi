const request = require('supertest');
const { createApp } = require('../app');
const { AuditLog } = require('../models/AuditLog');
const { RawMaterial } = require('../models/RawMaterial');
const { RawMaterialMovement } = require('../models/RawMaterialMovement');
const { getTodayIST } = require('../services/ledger.service');
const {
  convertQuantityMilliToBase,
  parseDecimalToMilli,
} = require('../utils/unitConversion');

function shiftDateIST(baseDateStr, deltaDays) {
  const d = new Date(`${baseDateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

const app = createApp();

async function registerOwner(mobile, kilnName = 'Raw Stock Kiln') {
  const res = await request(app).post('/api/v1/auth/register').send({
    kilnName,
    kilnType: 'BTK',
    ownerName: 'Owner',
    mobile,
    pin: '4729',
  });
  expect(res.status).toBe(201);
  return {
    token: res.body.data.accessToken,
    kilnId: res.body.data.activeKiln.id,
  };
}

describe('Milestone A: RawMaterial Master, Unit Conversion & Raw Stock Ledger', () => {
  it('enforces canonical kg baseUnit for weight materials and exact rational unit conversions', () => {
    expect(parseDecimalToMilli('1.25')).toBe(1250);
    expect(parseDecimalToMilli('-2.5', { allowNegative: true })).toBe(-2500);

    // 1.5 tonne -> 1500 kg (1500000 milli-kg)
    expect(
      convertQuantityMilliToBase({
        quantityMilli: 1500,
        fromUnit: 'tonne',
        baseUnit: 'kg',
      })
    ).toBe(1500000);

    // 2.25 quintal -> 225 kg (225000 milli-kg)
    expect(
      convertQuantityMilliToBase({
        quantityMilli: 2250,
        fromUnit: 'quintal',
        baseUnit: 'kg',
      })
    ).toBe(225000);

    // Custom rational: 1 trolley = 3500 kg
    expect(
      convertQuantityMilliToBase({
        quantityMilli: 2000,
        fromUnit: 'trolley',
        baseUnit: 'kg',
        unitConversions: [{ fromUnit: 'trolley', numerator: 3500, denominator: 1 }],
      })
    ).toBe(7000000);

    // Unconfigured unit rejected
    expect(() =>
      convertQuantityMilliToBase({
        quantityMilli: 1000,
        fromUnit: 'truck',
        baseUnit: 'kg',
        unitConversions: [],
      })
    ).toThrow(/not configured/i);

    // Inexact rational conversion rejected (1 bag = 1/3 kg; 1000 * 1 / 3 is not an integer)
    expect(() =>
      convertQuantityMilliToBase({
        quantityMilli: 1000,
        fromUnit: 'bag',
        baseUnit: 'kg',
        unitConversions: [{ fromUnit: 'bag', numerator: 1, denominator: 3 }],
      })
    ).toThrow(/cannot be converted exactly/i);
  });

  it('creates raw materials, rejects non-kg weight baseUnit, and locks baseUnit after movements', async () => {
    const { token, kilnId } = await registerOwner('9811001101');

    const badWeight = await request(app)
      .post('/api/v1/raw-materials')
      .set('Authorization', `Bearer ${token}`)
      .send({
        nameHi: 'कोयला',
        nameEn: 'Steam Coal',
        category: 'coal',
        baseUnit: 'tonne',
      });
    expect(badWeight.status).toBe(400);
    expect(badWeight.body.error.code).toBe('CANONICAL_WEIGHT_BASE_UNIT_REQUIRED');

    const createRes = await request(app)
      .post('/api/v1/raw-materials')
      .set('Authorization', `Bearer ${token}`)
      .send({
        nameHi: 'कोयला',
        nameEn: 'Steam Coal',
        category: 'coal',
        baseUnit: 'kg',
        unitConversions: [{ fromUnit: 'trolley', numerator: 3500, denominator: 1 }],
        reorderLevel: 1000,
      });
    expect(createRes.status).toBe(201);
    const matId = createRes.body.data.material.id;

    // Post opening stock in tonne (2.5 tonne = 2500 kg)
    const openRes = await request(app)
      .post('/api/v1/raw-stock/opening')
      .set('Authorization', `Bearer ${token}`)
      .send({
        rawMaterialId: matId,
        quantity: '2.5',
        unit: 'tonne',
        reason: 'Initial yard stock',
      });
    expect(openRes.status).toBe(201);
    expect(openRes.body.data.movement.quantityMilli).toBe(2500000);
    expect(openRes.body.data.movement.originalQuantityMilli).toBe(2500);
    expect(openRes.body.data.movement.originalUnit).toBe('tonne');
    expect(openRes.body.data.balanceMilli).toBe(2500000);

    // Changing baseUnit is now locked
    const lockRes = await request(app)
      .patch(`/api/v1/raw-materials/${matId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ baseUnit: 'bag' });
    expect(lockRes.status).toBe(409);
    expect(lockRes.body.error.code).toBe('BASE_UNIT_LOCKED');

    const audits = await AuditLog.find({ kilnId, entity: { $in: ['RawMaterial', 'RawMaterialMovement'] } });
    expect(audits.length).toBe(2);
  });

  it('supports adjustments with mandatory reason, consumption, ledger, low-stock summary, reconciliation and idempotency', async () => {
    const { token, kilnId } = await registerOwner('9811001102');

    const matRes = await request(app)
      .post('/api/v1/raw-materials')
      .set('Authorization', `Bearer ${token}`)
      .send({
        nameHi: 'लकड़ी',
        nameEn: 'Firewood',
        category: 'wood',
        baseUnit: 'kg',
        reorderLevel: 500,
      });
    const matId = matRes.body.data.material.id;

    // Adjustment without reason is rejected
    const noReason = await request(app)
      .post('/api/v1/raw-stock/adjustments')
      .set('Authorization', `Bearer ${token}`)
      .send({ rawMaterialId: matId, quantity: '100', reason: '   ' });
    expect(noReason.status).toBe(400);

    // Opening 10 quintal = 1000 kg
    await request(app)
      .post('/api/v1/raw-stock/opening')
      .set('Authorization', `Bearer ${token}`)
      .send({ rawMaterialId: matId, quantity: 10, unit: 'quintal', reason: 'Opening' });

    // Consume 600 kg with idempotency key -> balance becomes 400 kg (<= reorderLevel 500 kg -> low stock)
    const consumePayload = {
      rawMaterialId: matId,
      quantity: 600,
      unit: 'kg',
      movementType: 'fuel_consumption',
      reason: 'Chamber firing',
      clientRequestId: 'consume-1',
    };
    const c1 = await request(app)
      .post('/api/v1/raw-stock/consume')
      .set('Authorization', `Bearer ${token}`)
      .send(consumePayload);
    expect(c1.status).toBe(201);
    expect(c1.body.data.balanceMilli).toBe(400000);

    // Idempotent replay does not double deduct
    const cReplay = await request(app)
      .post('/api/v1/raw-stock/consume')
      .set('Authorization', `Bearer ${token}`)
      .send(consumePayload);
    expect(cReplay.status).toBe(200);
    expect(cReplay.body.data.idempotentReplay).toBe(true);

    // Reusing clientRequestId with different payload -> 409
    const cConflict = await request(app)
      .post('/api/v1/raw-stock/consume')
      .set('Authorization', `Bearer ${token}`)
      .send({ ...consumePayload, quantity: 700 });
    expect(cConflict.status).toBe(409);
    expect(cConflict.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');

    // Summary reflects low stock
    const sumRes = await request(app)
      .get('/api/v1/raw-stock/summary?lowStockOnly=true')
      .set('Authorization', `Bearer ${token}`);
    expect(sumRes.status).toBe(200);
    expect(sumRes.body.data.items).toHaveLength(1);
    expect(sumRes.body.data.items[0].balanceMilli).toBe(400000);
    expect(sumRes.body.data.items[0].isLowStock).toBe(true);

    // Reconcile physical count = 350 kg -> variance -50 kg (-50000 milli-kg)
    const recRes = await request(app)
      .post('/api/v1/raw-stock/reconcile')
      .set('Authorization', `Bearer ${token}`)
      .send({
        rawMaterialId: matId,
        actualQuantity: 350,
        reason: 'Physical yard weighment',
      });
    expect(recRes.status).toBe(200);
    expect(recRes.body.data.systemBalanceMilli).toBe(400000);
    expect(recRes.body.data.actualBalanceMilli).toBe(350000);
    expect(recRes.body.data.varianceMilli).toBe(-50000);

    // Ledger shows 3 movements and closingBalanceMilli = 350000
    const ledgerRes = await request(app)
      .get(`/api/v1/raw-stock/ledger?rawMaterialId=${matId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(ledgerRes.status).toBe(200);
    expect(ledgerRes.body.data.movements).toHaveLength(3);
    expect(ledgerRes.body.data.closingBalanceMilli).toBe(350000);
    expect(await RawMaterialMovement.countDocuments({ kilnId })).toBe(3);
  });

  it('enforces tenant isolation and munshi permissions', async () => {
    const ownerA = await registerOwner('9811001103', 'Kiln A');
    const ownerB = await registerOwner('9811001104', 'Kiln B');

    const matA = await request(app)
      .post('/api/v1/raw-materials')
      .set('Authorization', `Bearer ${ownerA.token}`)
      .send({
        nameHi: 'रेत',
        nameEn: 'River Sand',
        category: 'sand',
        baseUnit: 'trolley',
      });
    const matAId = matA.body.data.material.id;

    // Seed opening stock so munshi consumption has sufficient balance
    await request(app)
      .post('/api/v1/raw-stock/opening')
      .set('Authorization', `Bearer ${ownerA.token}`)
      .send({ rawMaterialId: matAId, quantity: 5, reason: 'Opening yard sand' });

    // Cross-kiln access rejected
    const crossOpen = await request(app)
      .post('/api/v1/raw-stock/opening')
      .set('Authorization', `Bearer ${ownerB.token}`)
      .send({ rawMaterialId: matAId, quantity: 2, reason: 'Cross kiln test' });
    expect(crossOpen.status).toBe(400);
    expect(crossOpen.body.error.code).toBe('INVALID_RAW_MATERIAL');

    // Create munshi in Kiln A
    const staffRes = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${ownerA.token}`)
      .send({ name: 'Munshi 1', mobile: '9811001105', pin: '4829', role: 'munshi' });
    expect(staffRes.status).toBe(201);

    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ mobile: '9811001105', pin: '4829' });
    const tempToken = loginRes.body.data.accessToken;

    const changeRes = await request(app)
      .post('/api/v1/auth/change-pin')
      .set('Authorization', `Bearer ${tempToken}`)
      .send({ currentPin: '4829', newPin: '5937' });
    expect(changeRes.status).toBe(200);

    const munshiLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ mobile: '9811001105', pin: '5937' });
    const munshiToken = munshiLogin.body.data.accessToken;

    // Munshi can read active materials & summary and record consumption
    const listMat = await request(app)
      .get('/api/v1/raw-materials')
      .set('Authorization', `Bearer ${munshiToken}`);
    expect(listMat.status).toBe(200);
    expect(listMat.body.data.materials[0].unitConversions).toBeUndefined();

    const summary = await request(app)
      .get('/api/v1/raw-stock/summary')
      .set('Authorization', `Bearer ${munshiToken}`);
    expect(summary.status).toBe(200);

    const consume = await request(app)
      .post('/api/v1/raw-stock/consume')
      .set('Authorization', `Bearer ${munshiToken}`)
      .send({ rawMaterialId: matAId, quantity: 1, reason: 'Yard use' });
    expect(consume.status).toBe(201);

    // Munshi blocked from master creation, opening, adjustments, reconcile, and ledger
    expect(
      (
        await request(app)
          .post('/api/v1/raw-materials')
          .set('Authorization', `Bearer ${munshiToken}`)
          .send({ nameHi: 'X', nameEn: 'X', category: 'other', baseUnit: 'bag' })
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .post('/api/v1/raw-stock/opening')
          .set('Authorization', `Bearer ${munshiToken}`)
          .send({ rawMaterialId: matAId, quantity: 5, reason: 'Open' })
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .post('/api/v1/raw-stock/adjustments')
          .set('Authorization', `Bearer ${munshiToken}`)
          .send({ rawMaterialId: matAId, quantity: 1, reason: 'Adj' })
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .post('/api/v1/raw-stock/reconcile')
          .set('Authorization', `Bearer ${munshiToken}`)
          .send({ rawMaterialId: matAId, actualQuantity: 1, reason: 'Rec' })
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .get('/api/v1/raw-stock/ledger')
          .set('Authorization', `Bearer ${munshiToken}`)
      ).status
    ).toBe(403);

    expect(await RawMaterial.countDocuments({ kilnId: ownerA.kilnId })).toBe(1);
  });

  it('computes accurate starting, running, and closing balances even when movementType filter is applied', async () => {
    const { token } = await registerOwner('9811001106', 'Ledger Kiln');
    const today = getTodayIST();
    const dMinus3 = shiftDateIST(today, -3);
    const dMinus2 = shiftDateIST(today, -2);
    const dMinus1 = shiftDateIST(today, -1);

    const matRes = await request(app)
      .post('/api/v1/raw-materials')
      .set('Authorization', `Bearer ${token}`)
      .send({ nameHi: 'कोयला', nameEn: 'Coal', category: 'coal', baseUnit: 'kg' });
    const matId = matRes.body.data.material.id;

    // d-3: opening +1000 kg (1,000,000)
    await request(app)
      .post('/api/v1/raw-stock/opening')
      .set('Authorization', `Bearer ${token}`)
      .send({ rawMaterialId: matId, entryDate: dMinus3, quantity: 1000, reason: 'Opening' });

    // d-2: fuel_consumption -200 kg => balance 800 kg (800,000)
    await request(app)
      .post('/api/v1/raw-stock/consume')
      .set('Authorization', `Bearer ${token}`)
      .send({
        rawMaterialId: matId,
        entryDate: dMinus2,
        quantity: 200,
        movementType: 'fuel_consumption',
        reason: 'Day 1 burn',
      });

    // d-1: adjustment +50 kg => balance 850 kg (850,000)
    await request(app)
      .post('/api/v1/raw-stock/adjustments')
      .set('Authorization', `Bearer ${token}`)
      .send({ rawMaterialId: matId, entryDate: dMinus1, quantity: 50, reason: 'Found extra bag' });

    // today: fuel_consumption -150 kg => balance 700 kg (700,000)
    await request(app)
      .post('/api/v1/raw-stock/consume')
      .set('Authorization', `Bearer ${token}`)
      .send({
        rawMaterialId: matId,
        entryDate: today,
        quantity: 150,
        movementType: 'fuel_consumption',
        reason: 'Today burn',
      });

    // Query from d-2 to today, filtered to fuel_consumption only
    const ledgerRes = await request(app)
      .get(`/api/v1/raw-stock/ledger?rawMaterialId=${matId}&from=${dMinus2}&to=${today}&movementType=fuel_consumption`)
      .set('Authorization', `Bearer ${token}`);

    expect(ledgerRes.status).toBe(200);
    // Starting balance before d-2 includes d-3 opening (+1000 kg)
    expect(ledgerRes.body.data.startingBalanceMilli).toBe(1000000);
    // Closing balance through today includes the d-1 adjustment (+50 kg) as well as both consumptions
    expect(ledgerRes.body.data.closingBalanceMilli).toBe(700000);
    // Displayed rows are only the 2 fuel_consumption rows, each with true running balance
    expect(ledgerRes.body.data.movements).toHaveLength(2);
    expect(ledgerRes.body.data.movements[0].runningBalanceMilli).toBe(800000);
    expect(ledgerRes.body.data.movements[1].runningBalanceMilli).toBe(700000);
    expect(ledgerRes.body.data.pagination.total).toBe(2);
  });

  it('requires reconciliation entryDate to equal today IST and rejects past or future dates', async () => {
    const { token } = await registerOwner('9811001107', 'Reconcile Date Kiln');
    const today = getTodayIST();
    const yesterday = shiftDateIST(today, -1);
    const tomorrow = shiftDateIST(today, 1);

    const matRes = await request(app)
      .post('/api/v1/raw-materials')
      .set('Authorization', `Bearer ${token}`)
      .send({ nameHi: 'लकड़ी', nameEn: 'Wood', category: 'wood', baseUnit: 'kg' });
    const matId = matRes.body.data.material.id;

    await request(app)
      .post('/api/v1/raw-stock/opening')
      .set('Authorization', `Bearer ${token}`)
      .send({ rawMaterialId: matId, entryDate: yesterday, quantity: 500, reason: 'Opening' });

    // Past date rejected
    const pastRes = await request(app)
      .post('/api/v1/raw-stock/reconcile')
      .set('Authorization', `Bearer ${token}`)
      .send({ rawMaterialId: matId, entryDate: yesterday, actualQuantity: 450, reason: 'Backdated' });
    expect(pastRes.status).toBe(400);
    expect(pastRes.body.error.code).toBe('RECONCILIATION_MUST_BE_TODAY');

    // Future date rejected
    const futureRes = await request(app)
      .post('/api/v1/raw-stock/reconcile')
      .set('Authorization', `Bearer ${token}`)
      .send({ rawMaterialId: matId, entryDate: tomorrow, actualQuantity: 450, reason: 'Future' });
    expect(futureRes.status).toBe(400);
    expect(futureRes.body.error.code).toBe('FUTURE_DATE_NOT_ALLOWED');

    // Today's date succeeds
    const todayRes = await request(app)
      .post('/api/v1/raw-stock/reconcile')
      .set('Authorization', `Bearer ${token}`)
      .send({ rawMaterialId: matId, entryDate: today, actualQuantity: 450, reason: 'Today physical count' });
    expect(todayRes.status).toBe(200);
    expect(todayRes.body.data.varianceMilli).toBe(-50000);
  });
});
