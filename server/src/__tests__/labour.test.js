const request = require('supertest');
const { User } = require('../models/User');
const { createApp } = require('../app');
const { Advance } = require('../models/Advance');
const { Transaction } = require('../models/Transaction');
const { AuditLog } = require('../models/AuditLog');

const app = createApp();

describe('Labour Module API', () => {
  let ownerToken;
  let ownerKilnId;
  let munshiToken;
  let accountantToken;
  let otherOwnerToken;

  beforeEach(async () => {
    const regA = await request(app).post('/api/v1/auth/register').send({
      kilnName: 'Bhatta A',
      kilnType: 'BTK',
      ownerName: 'Owner A',
      mobile: '9810000001',
      pin: '7913',
    });
    ownerToken = regA.body.data.accessToken;
    ownerKilnId = regA.body.data.activeKiln.id;

    await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Munshi A', mobile: '9810000002', pin: '2468', role: 'munshi' });

    await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Acc A', mobile: '9810000003', pin: '3691', role: 'accountant' });

    const mLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ mobile: '9810000002', pin: '2468' });
    munshiToken = mLogin.body.data.accessToken;

    const aLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ mobile: '9810000003', pin: '3691' });
    accountantToken = aLogin.body.data.accessToken;
    await User.updateMany({}, { $set: { mustChangePin: false } });

    const regB = await request(app).post('/api/v1/auth/register').send({
      kilnName: 'Bhatta B',
      kilnType: 'zigzag',
      ownerName: 'Owner B',
      mobile: '9820000001',
      pin: '4682',
    });
    otherOwnerToken = regB.body.data.accessToken;
  });

  test('validates integer paise and agentId rules (same kiln, jamadar, not self)', async () => {
    const jamadarRes = await request(app)
      .post('/api/v1/labour')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Ramu Jamadar', labourType: 'jamadar', wageType: 'per_thousand' });
    expect(jamadarRes.status).toBe(201);
    const jamadarId = jamadarRes.body.data.labour.id;

    const patheraRes = await request(app)
      .post('/api/v1/labour')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        name: 'Ramesh',
        labourType: 'pathera',
        wageType: 'per_thousand',
        defaultRatePaise: 65000,
        agentId: jamadarId,
      });
    expect(patheraRes.status).toBe(201);
    const patheraId = patheraRes.body.data.labour.id;

    // Non-jamadar cannot be agentId
    const badAgent = await request(app)
      .post('/api/v1/labour')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Shyam', labourType: 'pathera', agentId: patheraId });
    expect(badAgent.status).toBe(400);

    // Self agent rejected on update
    const selfAgent = await request(app)
      .patch(`/api/v1/labour/${jamadarId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ agentId: jamadarId });
    expect(selfAgent.status).toBe(400);

    // Cross-kiln jamadar rejected
    const otherJamadar = await request(app)
      .post('/api/v1/labour')
      .set('Authorization', `Bearer ${otherOwnerToken}`)
      .send({ name: 'Other Jamadar', labourType: 'jamadar' });
    const crossKilnAgent = await request(app)
      .post('/api/v1/labour')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Cross', labourType: 'pathera', agentId: otherJamadar.body.data.labour.id });
    expect(crossKilnAgent.status).toBe(400);

    // Rejects float, zero & negative amounts on advances, payments, and openingBalance
    const floatAdv = await request(app)
      .post('/api/v1/advances')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ labourId: patheraId, amountPaise: 500.5, mode: 'cash' });
    expect(floatAdv.status).toBe(400);

    const negAdv = await request(app)
      .post('/api/v1/advances')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ labourId: patheraId, amountPaise: -100, mode: 'cash' });
    expect(negAdv.status).toBe(400);

    const zeroPay = await request(app)
      .post('/api/v1/labour-payments')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ labourId: patheraId, type: 'wage_payment', amountPaise: 0, mode: 'cash' });
    expect(zeroPay.status).toBe(400);

    const floatOpening = await request(app)
      .post('/api/v1/labour')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'BadBal', labourType: 'other', openingBalancePaise: 10.5 });
    expect(floatOpening.status).toBe(400);
  });

  test('enforces role rules: munshi create-only, no ledger/defaulterNote/settle/kiln-limit', async () => {
    const lRes = await request(app)
      .post('/api/v1/labour')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Mohan', labourType: 'pathera' });
    const labourId = lRes.body.data.labour.id;

    // Owner marks defaulter with note
    const defRes = await request(app)
      .patch(`/api/v1/labour/${labourId}/defaulter`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ isDefaulter: true, defaulterNote: 'Left mid-season' });
    expect(defRes.status).toBe(200);
    expect(defRes.body.data.labour.defaulterNote).toBe('Left mid-season');

    // Munshi can list & view labour, but defaulterNote, balancePaise, and openingBalancePaise are absent
    const munshiList = await request(app)
      .get('/api/v1/labour')
      .set('Authorization', `Bearer ${munshiToken}`);
    expect(munshiList.status).toBe(200);
    expect(munshiList.body.data.labours[0].isDefaulter).toBe(true);
    expect(munshiList.body.data.labours[0]).not.toHaveProperty('defaulterNote');
    expect(munshiList.body.data.labours[0]).not.toHaveProperty('balancePaise');
    expect(munshiList.body.data.labours[0]).not.toHaveProperty('openingBalancePaise');

    const munshiDetail = await request(app)
      .get(`/api/v1/labour/${labourId}`)
      .set('Authorization', `Bearer ${munshiToken}`);
    expect(munshiDetail.status).toBe(200);
    expect(munshiDetail.body.data.labour).not.toHaveProperty('defaulterNote');
    expect(munshiDetail.body.data.labour).not.toHaveProperty('balancePaise');
    expect(munshiDetail.body.data.labour).not.toHaveProperty('openingBalancePaise');

    // Munshi can create advance and payment
    const advRes = await request(app)
      .post('/api/v1/advances')
      .set('Authorization', `Bearer ${munshiToken}`)
      .send({ labourId, amountPaise: 50000, mode: 'cash' });
    expect(advRes.status).toBe(201);
    const advId = advRes.body.data.advance._id;

    const payRes = await request(app)
      .post('/api/v1/labour-payments')
      .set('Authorization', `Bearer ${munshiToken}`)
      .send({ labourId, type: 'wage_payment', amountPaise: 10000, mode: 'cash' });
    expect(payRes.status).toBe(201);
    const payId = payRes.body.data.payment._id;

    // Munshi cannot edit/delete labour, advance, payment, toggle defaulter, view ledger, settle, or set advanceLimitPaise
    expect(
      (
        await request(app)
          .patch(`/api/v1/labour/${labourId}`)
          .set('Authorization', `Bearer ${munshiToken}`)
          .send({ name: 'Renamed' })
      ).status
    ).toBe(403);

    expect(
      (
        await request(app)
          .delete(`/api/v1/labour/${labourId}`)
          .set('Authorization', `Bearer ${munshiToken}`)
      ).status
    ).toBe(403);

    expect(
      (
        await request(app)
          .patch(`/api/v1/labour/${labourId}/defaulter`)
          .set('Authorization', `Bearer ${munshiToken}`)
          .send({ isDefaulter: false })
      ).status
    ).toBe(403);

    expect(
      (
        await request(app)
          .patch(`/api/v1/advances/${advId}`)
          .set('Authorization', `Bearer ${munshiToken}`)
          .send({ amountPaise: 60000 })
      ).status
    ).toBe(403);

    expect(
      (
        await request(app)
          .delete(`/api/v1/advances/${advId}`)
          .set('Authorization', `Bearer ${munshiToken}`)
      ).status
    ).toBe(403);

    expect(
      (
        await request(app)
          .patch(`/api/v1/labour-payments/${payId}`)
          .set('Authorization', `Bearer ${munshiToken}`)
          .send({ amountPaise: 20000 })
      ).status
    ).toBe(403);

    expect(
      (
        await request(app)
          .delete(`/api/v1/labour-payments/${payId}`)
          .set('Authorization', `Bearer ${munshiToken}`)
      ).status
    ).toBe(403);

    expect(
      (
        await request(app)
          .get(`/api/v1/labour/${labourId}/ledger`)
          .set('Authorization', `Bearer ${munshiToken}`)
      ).status
    ).toBe(403);

    expect(
      (
        await request(app)
          .post(`/api/v1/labour/${labourId}/settle`)
          .set('Authorization', `Bearer ${munshiToken}`)
          .send({ mode: 'cash' })
      ).status
    ).toBe(403);

    expect(
      (
        await request(app)
          .patch('/api/v1/kiln')
          .set('Authorization', `Bearer ${munshiToken}`)
          .send({ advanceLimitPaise: 100000 })
      ).status
    ).toBe(403);

    // Accountant cannot set kiln advanceLimitPaise (owner-only), but can read ledger & settle
    expect(
      (
        await request(app)
          .patch('/api/v1/kiln')
          .set('Authorization', `Bearer ${accountantToken}`)
          .send({ advanceLimitPaise: 100000 })
      ).status
    ).toBe(403);

    expect(
      (
        await request(app)
          .get(`/api/v1/labour/${labourId}/ledger`)
          .set('Authorization', `Bearer ${accountantToken}`)
      ).status
    ).toBe(200);
  });

  test('computes stable running balance across same-day entries, advance_return, edit, and settlement', async () => {
    const lRes = await request(app)
      .post('/api/v1/labour')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Sohan', labourType: 'nikashi', openingBalancePaise: 10000 }); // ₹100
    const labourId = lRes.body.data.labour.id;

    // Same-day entries
    const adv1 = await request(app)
      .post('/api/v1/advances')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ labourId, amountPaise: 50000, entryDate: '2026-12-05', mode: 'cash' }); // +500 -> 600

    await request(app)
      .post('/api/v1/labour-payments')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        labourId,
        type: 'wage_payment',
        amountPaise: 20000,
        entryDate: '2026-12-05',
        mode: 'upi',
      }); // +200 -> 800

    await request(app)
      .post('/api/v1/labour-payments')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        labourId,
        type: 'advance_return',
        amountPaise: 30000,
        entryDate: '2026-12-05',
        mode: 'cash',
      }); // -300 -> 500

    const ledger1 = await request(app)
      .get(`/api/v1/labour/${labourId}/ledger?page=1&limit=2`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(ledger1.status).toBe(200);
    expect(ledger1.body.data.entries).toHaveLength(2);
    expect(ledger1.body.data.entries[0].runningBalancePaise).toBe(60000);
    expect(ledger1.body.data.entries[1].runningBalancePaise).toBe(80000);
    expect(ledger1.body.data.currentBalancePaise).toBe(50000);

    const ledgerPage2 = await request(app)
      .get(`/api/v1/labour/${labourId}/ledger?page=2&limit=2`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(ledgerPage2.body.data.entries).toHaveLength(1);
    expect(ledgerPage2.body.data.entries[0].refType).toBe('advance_return');
    expect(ledgerPage2.body.data.entries[0].creditPaise).toBe(30000);
    expect(ledgerPage2.body.data.entries[0].debitPaise).toBe(0);
    expect(ledgerPage2.body.data.entries[0].runningBalancePaise).toBe(50000);

    // Edit adv1 from 50000 -> 70000: old Transaction soft-deleted, new Transaction created
    const advId = adv1.body.data.advance._id;
    const editRes = await request(app)
      .patch(`/api/v1/advances/${advId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ amountPaise: 70000 });
    expect(editRes.status).toBe(200);

    const allTxIncludingDeleted = await Transaction.find({
      kilnId: ownerKilnId,
      refType: 'advance',
      refId: advId,
    }).setOptions({ includeDeleted: true });
    expect(allTxIncludingDeleted).toHaveLength(2);
    expect(allTxIncludingDeleted.filter((t) => t.isDeleted)).toHaveLength(1);

    // New balance = 10000 + 70000 + 20000 - 30000 = 70000
    // Settle (ignores any client amountPaise)
    const settleRes = await request(app)
      .post(`/api/v1/labour/${labourId}/settle`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ mode: 'cash', amountPaise: 123 });
    expect(settleRes.status).toBe(201);
    expect(settleRes.body.data.settlement.amountPaise).toBe(70000);
    expect(settleRes.body.data.newBalancePaise).toBe(0);
  });

  test('idempotency key returns 200 replay and advanceLimitPaise returns warning', async () => {
    await request(app)
      .patch('/api/v1/kiln')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ advanceLimitPaise: 40000 });

    const lRes = await request(app)
      .post('/api/v1/labour')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Dinesh', labourType: 'jalayee' });
    const labourId = lRes.body.data.labour.id;

    const first = await request(app)
      .post('/api/v1/advances')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ labourId, amountPaise: 50000, mode: 'cash', clientRequestId: 'req-abc-1' });
    expect(first.status).toBe(201);
    expect(first.body.data.warning.code).toBe('ADVANCE_LIMIT_EXCEEDED');

    const replay = await request(app)
      .post('/api/v1/advances')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ labourId, amountPaise: 50000, mode: 'cash', clientRequestId: 'req-abc-1' });
    expect(replay.status).toBe(200);
    expect(replay.body.data.idempotentReplay).toBe(true);
    expect(replay.body.data.advance._id).toBe(first.body.data.advance._id);

    const conflict = await request(app)
      .post('/api/v1/advances')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ labourId, amountPaise: 60000, mode: 'cash', clientRequestId: 'req-abc-1' });
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  test('tenant isolation & soft delete + audit on labour module', async () => {
    const lA = await request(app)
      .post('/api/v1/labour')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Kiln A Worker', labourType: 'pathera', openingBalancePaise: 25000 });
    const labourAId = lA.body.data.labour.id;

    const advA = await request(app)
      .post('/api/v1/advances')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ labourId: labourAId, amountPaise: 15000, mode: 'cash' });
    const advAId = advA.body.data.advance._id;

    const payA = await request(app)
      .post('/api/v1/labour-payments')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ labourId: labourAId, type: 'wage_payment', amountPaise: 10000, mode: 'cash' });
    const payAId = payA.body.data.payment._id;

    // Kiln B cannot view, edit, or delete Kiln A's labour, advances, payments, ledger, or summary
    expect(
      (
        await request(app)
          .get(`/api/v1/labour/${labourAId}`)
          .set('Authorization', `Bearer ${otherOwnerToken}`)
      ).status
    ).toBe(404);

    expect(
      (
        await request(app)
          .get(`/api/v1/labour/${labourAId}/ledger`)
          .set('Authorization', `Bearer ${otherOwnerToken}`)
      ).status
    ).toBe(404);

    expect(
      (
        await request(app)
          .post('/api/v1/advances')
          .set('Authorization', `Bearer ${otherOwnerToken}`)
          .send({ labourId: labourAId, amountPaise: 5000, mode: 'cash' })
      ).status
    ).toBe(404);

    expect(
      (
        await request(app)
          .patch(`/api/v1/advances/${advAId}`)
          .set('Authorization', `Bearer ${otherOwnerToken}`)
          .send({ amountPaise: 99999 })
      ).status
    ).toBe(404);

    expect(
      (
        await request(app)
          .patch(`/api/v1/labour-payments/${payAId}`)
          .set('Authorization', `Bearer ${otherOwnerToken}`)
          .send({ amountPaise: 99999 })
      ).status
    ).toBe(404);

    const listAdvB = await request(app)
      .get('/api/v1/advances')
      .set('Authorization', `Bearer ${otherOwnerToken}`);
    expect(listAdvB.body.data.advances).toHaveLength(0);

    const listPayB = await request(app)
      .get('/api/v1/labour-payments')
      .set('Authorization', `Bearer ${otherOwnerToken}`);
    expect(listPayB.body.data.payments).toHaveLength(0);

    // Transaction model fails closed without kilnId
    await expect(Transaction.find({})).rejects.toThrow(/Tenant scope violation/);

    const summaryB = await request(app)
      .get('/api/v1/labour/summary')
      .set('Authorization', `Bearer ${otherOwnerToken}`);
    expect(summaryB.status).toBe(200);
    expect(summaryB.body.data.totalAdvancesOutstandingPaise).toBe(0);

    // Soft delete labour A
    const delRes = await request(app)
      .delete(`/api/v1/labour/${labourAId}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(delRes.status).toBe(200);

    const summaryA = await request(app)
      .get('/api/v1/labour/summary')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(summaryA.body.data.totalAdvancesOutstandingPaise).toBe(0);

    const logs = await AuditLog.find({ kilnId: ownerKilnId, entity: 'Labour' });
    expect(logs.some((l) => l.action === 'soft_delete')).toBe(true);
  });

  test('(a) edit atomicity failure rolls back old Transaction soft-delete and Advance mutation', async () => {
    const lRes = await request(app)
      .post('/api/v1/labour')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Atomic Worker', labourType: 'pathera' });
    const labourId = lRes.body.data.labour.id;

    const advRes = await request(app)
      .post('/api/v1/advances')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ labourId, amountPaise: 50000, mode: 'cash' });
    const advId = advRes.body.data.advance._id;

    const createSpy = jest
      .spyOn(Transaction, 'create')
      .mockRejectedValueOnce(new Error('Simulated DB failure on replacement Transaction'));

    try {
      const editRes = await request(app)
        .patch(`/api/v1/advances/${advId}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ amountPaise: 90000 });
      expect(editRes.status).toBe(500);
    } finally {
      createSpy.mockRestore();
    }

    // Original Transaction must still be active (isDeleted: false) with original amount
    const activeTxs = await Transaction.find({
      kilnId: ownerKilnId,
      refType: 'advance',
      refId: advId,
    });
    expect(activeTxs).toHaveLength(1);
    expect(activeTxs[0].isDeleted).toBe(false);
    expect(activeTxs[0].debitPaise).toBe(50000);

    // Advance must be unchanged
    const unchangedAdv = await Advance.findOne({ _id: advId, kilnId: ownerKilnId });
    expect(unchangedAdv.amountPaise).toBe(50000);

    // Ledger balance must be unchanged
    const ledger = await request(app)
      .get(`/api/v1/labour/${labourId}/ledger`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(ledger.body.data.currentBalancePaise).toBe(50000);
  });

  test('(b) munshi summary omits outstanding-advance and balance figures, and munshi cannot create/edit Labour', async () => {
    const lRes = await request(app)
      .post('/api/v1/labour')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Summary Worker', labourType: 'pathera', openingBalancePaise: 40000 });
    const labourId = lRes.body.data.labour.id;

    // Munshi cannot create or edit Labour
    const createByMunshi = await request(app)
      .post('/api/v1/labour')
      .set('Authorization', `Bearer ${munshiToken}`)
      .send({ name: 'Munshi Attempt', labourType: 'pathera' });
    expect(createByMunshi.status).toBe(403);

    const editByMunshi = await request(app)
      .patch(`/api/v1/labour/${labourId}`)
      .set('Authorization', `Bearer ${munshiToken}`)
      .send({ name: 'Edited' });
    expect(editByMunshi.status).toBe(403);

    // Munshi GET /labour/summary must NOT contain outstanding-advance or due count fields
    const munshiSummary = await request(app)
      .get('/api/v1/labour/summary')
      .set('Authorization', `Bearer ${munshiToken}`);
    expect(munshiSummary.status).toBe(200);
    expect(munshiSummary.body.data).not.toHaveProperty('totalAdvancesOutstandingPaise');
    expect(munshiSummary.body.data).not.toHaveProperty('labourWithDuesCount');
    expect(munshiSummary.body.data.totalActiveLabour).toBe(1);

    // Owner still receives full summary
    const ownerSummary = await request(app)
      .get('/api/v1/labour/summary')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(ownerSummary.status).toBe(200);
    expect(ownerSummary.body.data.totalAdvancesOutstandingPaise).toBe(40000);
    expect(ownerSummary.body.data.labourWithDuesCount).toBe(1);
  });

  test('(c) idempotent replay and cross-kiln 404 hold for POST /labour-payments (advance_return and wage_payment)', async () => {
    const lRes = await request(app)
      .post('/api/v1/labour')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Payment Worker', labourType: 'nikashi' });
    const labourId = lRes.body.data.labour.id;

    // 1. wage_payment idempotency + cross-kiln 404
    const wp1 = await request(app)
      .post('/api/v1/labour-payments')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        labourId,
        type: 'wage_payment',
        amountPaise: 30000,
        mode: 'cash',
        clientRequestId: 'wp-key-1',
      });
    expect(wp1.status).toBe(201);

    const wpReplay = await request(app)
      .post('/api/v1/labour-payments')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        labourId,
        type: 'wage_payment',
        amountPaise: 30000,
        mode: 'cash',
        clientRequestId: 'wp-key-1',
      });
    expect(wpReplay.status).toBe(200);
    expect(wpReplay.body.data.idempotentReplay).toBe(true);
    expect(wpReplay.body.data.payment._id).toBe(wp1.body.data.payment._id);

    const wpConflict = await request(app)
      .post('/api/v1/labour-payments')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        labourId,
        type: 'wage_payment',
        amountPaise: 45000,
        mode: 'cash',
        clientRequestId: 'wp-key-1',
      });
    expect(wpConflict.status).toBe(409);
    expect(wpConflict.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');

    const wpCrossKiln = await request(app)
      .post('/api/v1/labour-payments')
      .set('Authorization', `Bearer ${otherOwnerToken}`)
      .send({
        labourId,
        type: 'wage_payment',
        amountPaise: 10000,
        mode: 'cash',
      });
    expect(wpCrossKiln.status).toBe(404);

    // 2. advance_return idempotency + cross-kiln 404
    const ar1 = await request(app)
      .post('/api/v1/labour-payments')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        labourId,
        type: 'advance_return',
        amountPaise: 15000,
        mode: 'upi',
        clientRequestId: 'ar-key-1',
      });
    expect(ar1.status).toBe(201);

    const arReplay = await request(app)
      .post('/api/v1/labour-payments')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        labourId,
        type: 'advance_return',
        amountPaise: 15000,
        mode: 'upi',
        clientRequestId: 'ar-key-1',
      });
    expect(arReplay.status).toBe(200);
    expect(arReplay.body.data.idempotentReplay).toBe(true);
    expect(arReplay.body.data.payment._id).toBe(ar1.body.data.payment._id);

    const arConflict = await request(app)
      .post('/api/v1/labour-payments')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        labourId,
        type: 'advance_return',
        amountPaise: 20000,
        mode: 'upi',
        clientRequestId: 'ar-key-1',
      });
    expect(arConflict.status).toBe(409);
    expect(arConflict.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');

    const arCrossKiln = await request(app)
      .post('/api/v1/labour-payments')
      .set('Authorization', `Bearer ${otherOwnerToken}`)
      .send({
        labourId,
        type: 'advance_return',
        amountPaise: 15000,
        mode: 'upi',
      });
    expect(arCrossKiln.status).toBe(404);
  });
});
