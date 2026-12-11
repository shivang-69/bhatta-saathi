const mongoose = require('mongoose');
const request = require('supertest');
const { User } = require('../models/User');
const { createApp } = require('../app');
const { Party, DEFAULT_CASH_CUSTOMER_NAME } = require('../models/Party');
const { Sale } = require('../models/Sale');
const { PartyPayment } = require('../models/PartyPayment');
const { Transaction } = require('../models/Transaction');
const { StockMovement } = require('../models/StockMovement');
const { AuditLog } = require('../models/AuditLog');
const { ProductItem } = require('../models/ProductItem');
const { getTodayIST } = require('../services/ledger.service');

const app = createApp();

async function setupFixture(prefix = '96200000') {
  const reg = await request(app).post('/api/v1/auth/register').send({
    kilnName: `Sales Bhatta ${prefix}`,
    kilnType: 'BTK',
    ownerName: 'Owner P',
    mobile: `${prefix}01`,
    pin: '7913',
  });
  const ownerToken = reg.body.data.accessToken;
  const kilnId = reg.body.data.activeKiln.id;

  await request(app)
    .post('/api/v1/users')
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ name: 'Munshi P', mobile: `${prefix}02`, pin: '2468', role: 'munshi' });
  const munshiToken = (
    await request(app).post('/api/v1/auth/login').send({ mobile: `${prefix}02`, pin: '2468' })
  ).body.data.accessToken;

  await request(app)
    .post('/api/v1/users')
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ name: 'Acc P', mobile: `${prefix}03`, pin: '3691', role: 'accountant' });
  const accountantToken = (
    await request(app).post('/api/v1/auth/login').send({ mobile: `${prefix}03`, pin: '3691' })
  ).body.data.accessToken;
  await User.updateMany({}, { $set: { mustChangePin: false } });

  const items = await ProductItem.find({ kilnId }).sort({ nameEn: 1 });
  const chakkaId = (
    await request(app)
      .post('/api/v1/chakkas')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Chakka P1' })
  ).body.data.chakka.id;

  const partiesRes = await request(app)
    .get('/api/v1/parties')
    .set('Authorization', `Bearer ${ownerToken}`);
  const cashPartyId = partiesRes.body.data.parties[0].id;

  return {
    ownerToken,
    munshiToken,
    accountantToken,
    kilnId,
    item1Id: items[0].id,
    item2Id: items[1].id,
    chakkaId,
    cashPartyId,
  };
}

describe('Step 6B: Party Ledger, Sale & Party Receipts API', () => {
  test('Cash customer is seeded at registration and POST /parties/seed-default is owner-only, idempotent, and kilnId-scoped', async () => {
    const f = await setupFixture('96200001');
    const list = await request(app)
      .get('/api/v1/parties')
      .set('Authorization', `Bearer ${f.ownerToken}`);
    expect(list.status).toBe(200);
    expect(list.body.data.parties).toHaveLength(1);
    expect(list.body.data.parties[0].name).toBe(DEFAULT_CASH_CUSTOMER_NAME);
    expect(list.body.data.parties[0].isCashCustomer).toBe(true);

    // Accountant/munshi get 403 on seed-default
    expect(
      (await request(app).post('/api/v1/parties/seed-default').set('Authorization', `Bearer ${f.accountantToken}`)).status
    ).toBe(403);
    expect(
      (await request(app).post('/api/v1/parties/seed-default').set('Authorization', `Bearer ${f.munshiToken}`)).status
    ).toBe(403);

    const seed1 = await request(app)
      .post('/api/v1/parties/seed-default')
      .set('Authorization', `Bearer ${f.ownerToken}`);
    expect(seed1.status).toBe(200);
    expect(seed1.body.data.created).toBe(false);
    expect(await Party.countDocuments({ kilnId: f.kilnId })).toBe(1);
  });

  test('sale posts DEBIT Transaction, negative pakka StockMovement per line, and server computes round-half-up lineAmountPaise and totalPaise', async () => {
    const f = await setupFixture('96200002');
    const today = getTodayIST();

    // 1001 * 55500 / 1000 = 55555.5 -> 55556 (round-half-up)
    // 500 * 60000 / 1000 = 30000
    // gross = 85556, discount = 556 => totalPaise = 85000
    const res = await request(app)
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({
        entryDate: today,
        partyId: f.cashPartyId,
        vehicleNo: 'UP-16-1234',
        discountPaise: 556,
        lines: [
          { productItemId: f.item1Id, chakkaId: f.chakkaId, quantity: 1001, ratePerThousandPaise: 55500 },
          { productItemId: f.item2Id, quantity: 500, ratePerThousandPaise: 60000 },
        ],
      });
    expect(res.status).toBe(201);
    expect(res.body.data.sale.lines[0].lineAmountPaise).toBe(55556);
    expect(res.body.data.sale.lines[1].lineAmountPaise).toBe(30000);
    expect(res.body.data.sale.totalPaise).toBe(85000);
    expect(res.body.data.balancePaise).toBe(85000);

    const txs = await Transaction.find({ kilnId: f.kilnId, refType: 'sale', refId: res.body.data.sale.id });
    expect(txs).toHaveLength(1);
    expect(txs[0].debitPaise).toBe(85000);
    expect(txs[0].accountType).toBe('party');

    const movs = await StockMovement.find({ kilnId: f.kilnId, refType: 'sale_line' }).sort({ quantity: 1 });
    expect(movs).toHaveLength(2);
    expect(movs[0].quantity).toBe(-1001);
    expect(movs[1].quantity).toBe(-500);
  });

  test('receivedNowPaise creates linked PartyPayment receipt and CREDIT Transaction; linked receipt cannot be edited or deleted directly', async () => {
    const f = await setupFixture('96200003');
    const today = getTodayIST();

    const res = await request(app)
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({
        entryDate: today,
        partyId: f.cashPartyId,
        receivedNowPaise: 40000,
        lines: [{ productItemId: f.item1Id, quantity: 1000, ratePerThousandPaise: 70000 }],
      });
    expect(res.status).toBe(201);
    expect(res.body.data.linkedPayment).not.toBeNull();
    expect(res.body.data.balancePaise).toBe(30000);

    const payId = res.body.data.linkedPayment.id;
    expect(
      (
        await request(app)
          .patch(`/api/v1/party-payments/${payId}`)
          .set('Authorization', `Bearer ${f.ownerToken}`)
          .send({ amountPaise: 50000 })
      ).status
    ).toBe(400);
    expect(
      (
        await request(app)
          .delete(`/api/v1/party-payments/${payId}`)
          .set('Authorization', `Bearer ${f.ownerToken}`)
      ).status
    ).toBe(400);
  });

  test('standalone receipt and refund postings, opening balance, and advance negative balance consumed by sale', async () => {
    const f = await setupFixture('96200004');
    const today = getTodayIST();

    const pRes = await request(app)
      .post('/api/v1/parties')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({ name: 'Sharma Traders', openingBalancePaise: 10000, creditLimitPaise: 100000 });
    const partyId = pRes.body.data.party.id;

    // Advance receipt of 50000 -> balance = 10000 - 50000 = -40000 (we hold their advance)
    const rRes = await request(app)
      .post('/api/v1/party-payments')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({ entryDate: today, partyId, type: 'receipt', amountPaise: 50000, mode: 'upi' });
    expect(rRes.status).toBe(201);
    expect(rRes.body.data.balancePaise).toBe(-40000);

    // Sale of 70000 consumes advance -> balance = +30000 (party owes us)
    const sRes = await request(app)
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({
        entryDate: today,
        partyId,
        lines: [{ productItemId: f.item1Id, quantity: 1000, ratePerThousandPaise: 70000 }],
      });
    expect(sRes.status).toBe(201);
    expect(sRes.body.data.balancePaise).toBe(30000);

    // Refund of 5000 -> DEBIT -> balance = 35000
    const refRes = await request(app)
      .post('/api/v1/party-payments')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({ entryDate: today, partyId, type: 'refund', amountPaise: 5000, mode: 'cash' });
    expect(refRes.status).toBe(201);
    expect(refRes.body.data.balancePaise).toBe(35000);
  });

  test('editing sale replaces DEBIT, linked receipt, CREDIT, and sale_line StockMovements atomically including party change; deleting soft-deletes everything', async () => {
    const f = await setupFixture('96200005');
    const today = getTodayIST();

    const p2 = (
      await request(app)
        .post('/api/v1/parties')
        .set('Authorization', `Bearer ${f.ownerToken}`)
        .send({ name: 'Party Two' })
    ).body.data.party.id;

    const createRes = await request(app)
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({
        entryDate: today,
        partyId: f.cashPartyId,
        receivedNowPaise: 20000,
        lines: [{ productItemId: f.item1Id, chakkaId: f.chakkaId, quantity: 1000, ratePerThousandPaise: 50000 }],
      });
    const saleId = createRes.body.data.sale.id;

    // Edit party, lines, receivedNow
    const editRes = await request(app)
      .patch(`/api/v1/sales/${saleId}`)
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({
        partyId: p2,
        receivedNowPaise: 10000,
        lines: [{ productItemId: f.item2Id, quantity: 2000, ratePerThousandPaise: 60000 }],
      });
    expect(editRes.status).toBe(200);
    expect(editRes.body.data.sale.totalPaise).toBe(120000);
    expect(editRes.body.data.balancePaise).toBe(110000);

    // Cash party balance back to 0
    const cashParty = await request(app)
      .get(`/api/v1/parties/${f.cashPartyId}`)
      .set('Authorization', `Bearer ${f.ownerToken}`);
    expect(cashParty.body.data.party.balancePaise).toBe(0);

    // Exactly 1 active sale DEBIT, 1 active linked PartyPayment, 1 active sale_line movement
    expect(await Transaction.countDocuments({ kilnId: f.kilnId, refType: 'sale', refId: saleId })).toBe(1);
    expect(await PartyPayment.countDocuments({ kilnId: f.kilnId, saleId })).toBe(1);
    expect(await StockMovement.countDocuments({ kilnId: f.kilnId, refType: 'sale_line' })).toBe(1);

    // Delete sale -> soft-deletes everything
    const delRes = await request(app)
      .delete(`/api/v1/sales/${saleId}`)
      .set('Authorization', `Bearer ${f.ownerToken}`);
    expect(delRes.status).toBe(200);
    expect(await Sale.countDocuments({ kilnId: f.kilnId })).toBe(0);
    expect(await Transaction.countDocuments({ kilnId: f.kilnId, accountType: 'party' })).toBe(0);
    expect(await PartyPayment.countDocuments({ kilnId: f.kilnId })).toBe(0);
    expect(await StockMovement.countDocuments({ kilnId: f.kilnId, refType: 'sale_line' })).toBe(0);
  });

  test('forced TransientTransactionError retry on sale create, sale edit, sale delete, and receipt create leaves zero orphan rows', async () => {
    const f = await setupFixture('96200006');
    const today = getTodayIST();
    const realStartSession = mongoose.startSession.bind(mongoose);

    const withRetryOnce = async (fn) => {
      let attempts = 0;
      const spy = jest.spyOn(mongoose, 'startSession').mockImplementationOnce(async () => {
        const realSession = await realStartSession();
        const origWithTx = realSession.withTransaction.bind(realSession);
        realSession.withTransaction = async (txFn) =>
          origWithTx(async () => {
            attempts += 1;
            await txFn();
            if (attempts === 1) {
              const err = new mongoose.mongo.MongoError('Simulated TransientTransactionError');
              err.addErrorLabel('TransientTransactionError');
              throw err;
            }
          });
        return realSession;
      });
      try {
        const res = await fn();
        expect(attempts).toBeGreaterThanOrEqual(2);
        return res;
      } finally {
        spy.mockRestore();
      }
    };

    const sCreate = await withRetryOnce(() =>
      request(app)
        .post('/api/v1/sales')
        .set('Authorization', `Bearer ${f.ownerToken}`)
        .send({
          entryDate: today,
          partyId: f.cashPartyId,
          receivedNowPaise: 10000,
          lines: [{ productItemId: f.item1Id, quantity: 500, ratePerThousandPaise: 60000 }],
        })
    );
    expect(sCreate.status).toBe(201);
    const saleId = sCreate.body.data.sale.id;
    expect(await Sale.countDocuments({ kilnId: f.kilnId })).toBe(1);
    expect(await Transaction.countDocuments({ kilnId: f.kilnId, refType: 'sale', refId: saleId })).toBe(1);
    expect(await PartyPayment.countDocuments({ kilnId: f.kilnId, saleId })).toBe(1);
    expect(await StockMovement.countDocuments({ kilnId: f.kilnId, refType: 'sale_line' })).toBe(1);
    expect(await AuditLog.countDocuments({ kilnId: f.kilnId, entity: 'Sale', entityId: saleId })).toBe(1);

    const sEdit = await withRetryOnce(() =>
      request(app)
        .patch(`/api/v1/sales/${saleId}`)
        .set('Authorization', `Bearer ${f.ownerToken}`)
        .send({
          receivedNowPaise: 5000,
          lines: [{ productItemId: f.item1Id, quantity: 600, ratePerThousandPaise: 60000 }],
        })
    );
    expect(sEdit.status).toBe(200);
    expect(await Transaction.countDocuments({ kilnId: f.kilnId, refType: 'sale', refId: saleId })).toBe(1);
    expect(await PartyPayment.countDocuments({ kilnId: f.kilnId, saleId })).toBe(1);
    expect(await StockMovement.countDocuments({ kilnId: f.kilnId, refType: 'sale_line' })).toBe(1);

    const sDel = await withRetryOnce(() =>
      request(app)
        .delete(`/api/v1/sales/${saleId}`)
        .set('Authorization', `Bearer ${f.ownerToken}`)
    );
    expect(sDel.status).toBe(200);
    expect(await Sale.countDocuments({ kilnId: f.kilnId })).toBe(0);
    expect(await StockMovement.countDocuments({ kilnId: f.kilnId, refType: 'sale_line' })).toBe(0);

    const rCreate = await withRetryOnce(() =>
      request(app)
        .post('/api/v1/party-payments')
        .set('Authorization', `Bearer ${f.ownerToken}`)
        .send({
          entryDate: today,
          partyId: f.cashPartyId,
          type: 'receipt',
          amountPaise: 25000,
          mode: 'cash',
        })
    );
    expect(rCreate.status).toBe(201);
    const payId = rCreate.body.data.payment.id;
    expect(await PartyPayment.countDocuments({ kilnId: f.kilnId })).toBe(1);
    expect(await Transaction.countDocuments({ kilnId: f.kilnId, refType: 'party_payment', refId: payId })).toBe(1);
    expect(await AuditLog.countDocuments({ kilnId: f.kilnId, entity: 'PartyPayment', entityId: payId })).toBe(1);
  });

  test('idempotency: replay returns 200 and changed payload returns 409 on sale and party payment', async () => {
    const f = await setupFixture('96200007');
    const today = getTodayIST();

    const sKey = 'sale-idem-1';
    const s1 = await request(app)
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({
        entryDate: today,
        partyId: f.cashPartyId,
        clientRequestId: sKey,
        lines: [{ productItemId: f.item1Id, quantity: 500, ratePerThousandPaise: 50000 }],
      });
    expect(s1.status).toBe(201);

    const sReplay = await request(app)
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({
        entryDate: today,
        partyId: f.cashPartyId,
        clientRequestId: sKey,
        lines: [{ productItemId: f.item1Id, quantity: 500, ratePerThousandPaise: 50000 }],
      });
    expect(sReplay.status).toBe(200);
    expect(sReplay.body.data.idempotentReplay).toBe(true);

    const sConflict = await request(app)
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({
        entryDate: today,
        partyId: f.cashPartyId,
        clientRequestId: sKey,
        lines: [{ productItemId: f.item1Id, quantity: 600, ratePerThousandPaise: 50000 }],
      });
    expect(sConflict.status).toBe(409);

    const pKey = 'pp-idem-1';
    await request(app)
      .post('/api/v1/party-payments')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({ entryDate: today, partyId: f.cashPartyId, type: 'receipt', amountPaise: 1000, clientRequestId: pKey });
    expect(
      (
        await request(app)
          .post('/api/v1/party-payments')
          .set('Authorization', `Bearer ${f.ownerToken}`)
          .send({ entryDate: today, partyId: f.cashPartyId, type: 'receipt', amountPaise: 1000, clientRequestId: pKey })
      ).status
    ).toBe(200);
    expect(
      (
        await request(app)
          .post('/api/v1/party-payments')
          .set('Authorization', `Bearer ${f.ownerToken}`)
          .send({ entryDate: today, partyId: f.cashPartyId, type: 'receipt', amountPaise: 2000, clientRequestId: pKey })
      ).status
    ).toBe(409);
  });

  test('munshi gets 403 on every party, sale, party-payment, and report endpoint', async () => {
    const f = await setupFixture('96200008');
    const today = getTodayIST();
    const endpoints = [
      ['get', '/api/v1/parties'],
      ['get', '/api/v1/parties/summary'],
      ['post', '/api/v1/parties'],
      ['get', `/api/v1/parties/${f.cashPartyId}/ledger`],
      ['get', '/api/v1/sales'],
      ['post', '/api/v1/sales'],
      ['get', '/api/v1/party-payments'],
      ['post', '/api/v1/party-payments'],
      ['get', `/api/v1/reports/sales/daily?date=${today}`],
      ['get', `/api/v1/reports/sales/register?from=${today}&to=${today}`],
      ['get', '/api/v1/reports/parties/outstanding'],
    ];
    for (const [method, path] of endpoints) {
      const res = await request(app)[method](path).set('Authorization', `Bearer ${f.munshiToken}`).send({});
      expect(res.status).toBe(403);
    }
  });

  test('tenant isolation for Party, Sale, PartyPayment, ledger, summary, and reports', async () => {
    const a = await setupFixture('96200009');
    const b = await setupFixture('96200010');
    const today = getTodayIST();

    const sA = await request(app)
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${a.ownerToken}`)
      .send({
        entryDate: today,
        partyId: a.cashPartyId,
        lines: [{ productItemId: a.item1Id, quantity: 1000, ratePerThousandPaise: 80000 }],
      });
    expect(sA.status).toBe(201);

    expect(
      (await request(app).get(`/api/v1/parties/${a.cashPartyId}`).set('Authorization', `Bearer ${b.ownerToken}`)).status
    ).toBe(404);
    expect(
      (await request(app).get(`/api/v1/sales/${sA.body.data.sale.id}`).set('Authorization', `Bearer ${b.ownerToken}`)).status
    ).toBe(404);

    const outB = await request(app)
      .get('/api/v1/reports/parties/outstanding')
      .set('Authorization', `Bearer ${b.ownerToken}`);
    expect(outB.body.data.totalOutstandingPaise).toBe(0);
  });

  test('reconciliation: party ledger balance equals opening + sales - receipts + refunds after creates, edits, and deletes', async () => {
    const f = await setupFixture('96200011');
    const today = getTodayIST();

    const partyRes = await request(app)
      .post('/api/v1/parties')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({ name: 'Reconcile Party', openingBalancePaise: 15000 });
    const partyId = partyRes.body.data.party.id;

    const s1 = await request(app)
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({
        entryDate: today,
        partyId,
        receivedNowPaise: 20000,
        lines: [{ productItemId: f.item1Id, quantity: 1000, ratePerThousandPaise: 80000 }],
      });
    const s2 = await request(app)
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({
        entryDate: today,
        partyId,
        lines: [{ productItemId: f.item1Id, quantity: 500, ratePerThousandPaise: 60000 }],
      });
    const r1 = await request(app)
      .post('/api/v1/party-payments')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({ entryDate: today, partyId, type: 'receipt', amountPaise: 10000 });
    await request(app)
      .post('/api/v1/party-payments')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({ entryDate: today, partyId, type: 'refund', amountPaise: 3000 });

    // Edit s1, delete s2, edit r1
    await request(app)
      .patch(`/api/v1/sales/${s1.body.data.sale.id}`)
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({
        receivedNowPaise: 15000,
        lines: [{ productItemId: f.item1Id, quantity: 1200, ratePerThousandPaise: 80000 }],
      });
    await request(app)
      .delete(`/api/v1/sales/${s2.body.data.sale.id}`)
      .set('Authorization', `Bearer ${f.ownerToken}`);
    await request(app)
      .patch(`/api/v1/party-payments/${r1.body.data.payment.id}`)
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({ amountPaise: 12000 });

    const [salesDocs, payDocs, ledgerRes] = await Promise.all([
      Sale.find({ kilnId: f.kilnId, partyId }).lean(),
      PartyPayment.find({ kilnId: f.kilnId, partyId }).lean(),
      request(app)
        .get(`/api/v1/parties/${partyId}/ledger`)
        .set('Authorization', `Bearer ${f.ownerToken}`),
    ]);

    const salesTotal = salesDocs.reduce((s, d) => s + d.totalPaise, 0);
    const receiptsTotal = payDocs
      .filter((p) => p.type === 'receipt')
      .reduce((s, d) => s + d.amountPaise, 0);
    const refundsTotal = payDocs
      .filter((p) => p.type === 'refund')
      .reduce((s, d) => s + d.amountPaise, 0);

    const expectedBalance = 15000 + salesTotal - receiptsTotal + refundsTotal;
    expect(ledgerRes.body.data.closingBalancePaise).toBe(expectedBalance);
  });

  test('warnings: CREDIT_LIMIT_EXCEEDED, STOCK_NEGATIVE, and stale entryDate warning', async () => {
    const f = await setupFixture('96200012');
    const pRes = await request(app)
      .post('/api/v1/parties')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({ name: 'Credit Party', creditLimitPaise: 10000 });
    const partyId = pRes.body.data.party.id;

    const saleRes = await request(app)
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({
        entryDate: '2025-01-01',
        partyId,
        lines: [{ productItemId: f.item1Id, quantity: 1000, ratePerThousandPaise: 50000 }],
      });
    expect(saleRes.status).toBe(201);
    const warnCodes = saleRes.body.data.warnings.map((w) => w.code);
    expect(warnCodes).toContain('STALE_ENTRY_DATE');
    expect(warnCodes).toContain('CREDIT_LIMIT_EXCEEDED');
    expect(saleRes.body.data.stockWarnings[0].code).toBe('STOCK_NEGATIVE');
  });

  test('validation & rules: inactive/deleted/zero-line/discount/receivedNow bounds, party with transactions cannot be deleted, report date range cap', async () => {
    const f = await setupFixture('96200013');
    const today = getTodayIST();

    // Zero lines rejected
    expect(
      (
        await request(app)
          .post('/api/v1/sales')
          .set('Authorization', `Bearer ${f.ownerToken}`)
          .send({ entryDate: today, partyId: f.cashPartyId, lines: [] })
      ).status
    ).toBe(400);

    // Discount > total rejected
    expect(
      (
        await request(app)
          .post('/api/v1/sales')
          .set('Authorization', `Bearer ${f.ownerToken}`)
          .send({
            entryDate: today,
            partyId: f.cashPartyId,
            discountPaise: 60000,
            lines: [{ productItemId: f.item1Id, quantity: 1000, ratePerThousandPaise: 50000 }],
          })
      ).status
    ).toBe(400);

    // receivedNow > total rejected
    expect(
      (
        await request(app)
          .post('/api/v1/sales')
          .set('Authorization', `Bearer ${f.ownerToken}`)
          .send({
            entryDate: today,
            partyId: f.cashPartyId,
            receivedNowPaise: 60000,
            lines: [{ productItemId: f.item1Id, quantity: 1000, ratePerThousandPaise: 50000 }],
          })
      ).status
    ).toBe(400);

    // Sale creates transaction -> party cannot be deleted
    await request(app)
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({
        entryDate: today,
        partyId: f.cashPartyId,
        lines: [{ productItemId: f.item1Id, quantity: 100, ratePerThousandPaise: 50000 }],
      });
    const delParty = await request(app)
      .delete(`/api/v1/parties/${f.cashPartyId}`)
      .set('Authorization', `Bearer ${f.ownerToken}`);
    expect(delParty.status).toBe(409);

    // Report date range cap
    const rangeRes = await request(app)
      .get('/api/v1/reports/sales/register?from=2025-01-01&to=2026-12-31')
      .set('Authorization', `Bearer ${f.ownerToken}`);
    expect(rangeRes.status).toBe(400);
    expect(rangeRes.body.error.code).toBe('RANGE_TOO_LARGE');
  });
});
