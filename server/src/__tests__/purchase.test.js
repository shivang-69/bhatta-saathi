const request = require('supertest');
const mongoose = require('mongoose');
const { createApp } = require('../app');
const { Party } = require('../models/Party');
const { ProductItem } = require('../models/ProductItem');
const { Purchase } = require('../models/Purchase');
const { PartyPayment } = require('../models/PartyPayment');
const { Transaction } = require('../models/Transaction');
const { RawMaterialMovement } = require('../models/RawMaterialMovement');
const { AuditLog } = require('../models/AuditLog');
const { postPurchaseAtomic } = require('../services/purchase.service');

const app = createApp();

async function registerOwner(mobile, kilnName = 'Purchase Kiln') {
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
    userId: res.body.data.user.id,
  };
}

describe('Milestone B: Purchase Management & Supplier Accounting', () => {
  it('creates single-material full-payment purchase and multi-material partial/credit purchases with exact BigInt math', async () => {
    const { token, kilnId } = await registerOwner('9822001101');

    const supRes = await request(app)
      .post('/api/v1/parties')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Shree Coal Suppliers',
        partyType: 'supplier',
        supplierOpeningBalancePaise: -10000, // ₹100 opening payable
      });
    expect(supRes.status).toBe(201);
    const supplierId = supRes.body.data.party.id;
    expect(supRes.body.data.party.supplierBalancePaise).toBe(-10000);
    expect(supRes.body.data.party.customerBalancePaise).toBe(0);

    const coalRes = await request(app)
      .post('/api/v1/raw-materials')
      .set('Authorization', `Bearer ${token}`)
      .send({
        nameHi: 'कोयला',
        nameEn: 'Coal',
        category: 'coal',
        baseUnit: 'kg',
        unitConversions: [{ fromUnit: 'trolley', numerator: 3000, denominator: 1 }],
      });
    const coalId = coalRes.body.data.material.id;

    const woodRes = await request(app)
      .post('/api/v1/raw-materials')
      .set('Authorization', `Bearer ${token}`)
      .send({ nameHi: 'लकड़ी', nameEn: 'Wood', category: 'wood', baseUnit: 'kg' });
    const woodId = woodRes.body.data.material.id;

    // 1. Single-material full payment: 2 tonne @ ₹8000/tonne (800,000 paise/tonne) = ₹16,000 (1,600,000 paise)
    const p1 = await request(app)
      .post('/api/v1/purchases')
      .set('Authorization', `Bearer ${token}`)
      .send({
        supplierId,
        billNumber: 'INV-101',
        lines: [{ rawMaterialId: coalId, quantity: 2, unit: 'tonne', ratePerUnitPaise: 800000 }],
        paidNowPaise: 1600000,
        paymentMode: 'bank',
      });
    expect(p1.status).toBe(201);
    expect(p1.body.data.purchase.totalPaise).toBe(1600000);
    expect(p1.body.data.purchase.lines[0].baseQuantityMilli).toBe(2000000); // 2000 kg
    expect(p1.body.data.linkedPayment.type).toBe('supplier_payment');
    // Supplier balance remains -10000 (opening payable; full bill was paid immediately)
    expect(p1.body.data.supplierBalancePaise).toBe(-10000);

    // 2. Multi-material partial payment:
    // Coal: 1 trolley @ ₹20000/trolley (2,000,000 paise) => 3000 kg
    // Wood: 5 quintal @ ₹700/quintal (70,000 paise) = ₹3,500 (350,000 paise) => 500 kg
    // Other charges: ₹500 (50,000 paise) => Total = 2,400,000 paise; Paid now = 400,000 paise
    const p2 = await request(app)
      .post('/api/v1/purchases')
      .set('Authorization', `Bearer ${token}`)
      .send({
        supplierId,
        billNumber: 'INV-102',
        lines: [
          { rawMaterialId: coalId, quantity: 1, unit: 'trolley', ratePerUnitPaise: 2000000 },
          { rawMaterialId: woodId, quantity: 5, unit: 'quintal', ratePerUnitPaise: 70000 },
        ],
        otherChargesPaise: 50000,
        paidNowPaise: 400000,
        paymentMode: 'upi',
      });
    expect(p2.status).toBe(201);
    expect(p2.body.data.purchase.totalPaise).toBe(2400000);
    // Payable increased by 2,000,000 => -2,010,000
    expect(p2.body.data.supplierBalancePaise).toBe(-2010000);

    // 3. Credit purchase (0 paid): 100 kg Wood @ ₹6/kg (600 paise) = 60,000 paise
    const p3 = await request(app)
      .post('/api/v1/purchases')
      .set('Authorization', `Bearer ${token}`)
      .send({
        supplierId,
        lines: [{ rawMaterialId: woodId, quantity: 100, unit: 'kg', ratePerUnitPaise: 600 }],
      });
    expect(p3.status).toBe(201);
    expect(p3.body.data.supplierBalancePaise).toBe(-2070000);

    // Raw stock balances: Coal = 2000 + 3000 = 5000 kg (5,000,000); Wood = 500 + 100 = 600 kg (600,000)
    const stockRes = await request(app)
      .get('/api/v1/raw-stock/summary')
      .set('Authorization', `Bearer ${token}`);
    expect(stockRes.status).toBe(200);
    const coalBal = stockRes.body.data.items.find((i) => i.rawMaterialId === coalId).balanceMilli;
    const woodBal = stockRes.body.data.items.find((i) => i.rawMaterialId === woodId).balanceMilli;
    expect(coalBal).toBe(5000000);
    expect(woodBal).toBe(600000);

    // Additional supplier payment reduces payable
    const payRes = await request(app)
      .post('/api/v1/party-payments')
      .set('Authorization', `Bearer ${token}`)
      .send({
        partyId: supplierId,
        type: 'supplier_payment',
        amountPaise: 1070000,
        mode: 'bank',
        purchaseId: p2.body.data.purchase.id,
        clientRequestId: 'sup-pay-1',
      });
    expect(payRes.status).toBe(201);
    expect(payRes.body.data.balancePaise).toBe(-1000000);

    // Idempotent replay of supplier payment
    const payReplay = await request(app)
      .post('/api/v1/party-payments')
      .set('Authorization', `Bearer ${token}`)
      .send({
        partyId: supplierId,
        type: 'supplier_payment',
        amountPaise: 1070000,
        mode: 'bank',
        purchaseId: p2.body.data.purchase.id,
        clientRequestId: 'sup-pay-1',
      });
    expect(payReplay.status).toBe(200);
    expect(payReplay.body.data.idempotentReplay).toBe(true);

    // AuditLog recorded Purchase, RawMaterialMovement, and PartyPayment
    const purchaseAudits = await AuditLog.countDocuments({ kilnId, entity: 'Purchase' });
    expect(purchaseAudits).toBe(3);
  });

  it('keeps customer and supplier sub-ledgers strictly separated for partyType=both and legacy transactions', async () => {
    const { token, kilnId, userId } = await registerOwner('9822001102');

    // Create a party of type 'both' with separate opening balances
    const partyRes = await request(app)
      .post('/api/v1/parties')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Dual Brick & Coal Co',
        partyType: 'both',
        openingBalancePaise: 50000, // Customer owes ₹500
        supplierOpeningBalancePaise: -120000, // Kiln owes ₹1200
      });
    expect(partyRes.status).toBe(201);
    const partyId = partyRes.body.data.party.id;

    // Insert a legacy transaction without ledgerRole -> must stay in customer lane only
    await Transaction.create({
      kilnId,
      entryDate: '2026-12-01',
      accountType: 'party',
      accountId: partyId,
      debitPaise: 30000,
      creditPaise: 0,
      refType: 'sale',
      refId: new mongoose.Types.ObjectId(),
      narration: 'Legacy sale',
      createdBy: userId,
    });

    // Sell bricks to this party (customer lane)
    const item = await ProductItem.findOne({ kilnId, isActive: true });
    const saleRes = await request(app)
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${token}`)
      .send({
        partyId,
        lines: [{ productItemId: item._id, quantity: 1000, ratePerThousandPaise: 600000 }],
      });
    expect(saleRes.status).toBe(201);

    // Buy coal from this party (supplier lane)
    const coalRes = await request(app)
      .post('/api/v1/raw-materials')
      .set('Authorization', `Bearer ${token}`)
      .send({ nameHi: 'कोयला', nameEn: 'Coal', category: 'coal', baseUnit: 'kg' });
    const purchRes = await request(app)
      .post('/api/v1/purchases')
      .set('Authorization', `Bearer ${token}`)
      .send({
        supplierId: partyId,
        lines: [{ rawMaterialId: coalRes.body.data.material.id, quantity: 100, ratePerUnitPaise: 1000 }],
      });
    expect(purchRes.status).toBe(201);

    // Check GET /parties/:id -> separate balances, never netted
    const getParty = await request(app)
      .get(`/api/v1/parties/${partyId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(getParty.status).toBe(200);
    // Customer: 50000 + 30000 + 600000 = 680000
    expect(getParty.body.data.party.customerBalancePaise).toBe(680000);
    expect(getParty.body.data.party.balancePaise).toBe(680000);
    // Supplier: -120000 - 100000 = -220000
    expect(getParty.body.data.party.supplierBalancePaise).toBe(-220000);

    // Check separate ledger queries
    const custLedger = await request(app)
      .get(`/api/v1/parties/${partyId}/ledger?ledgerRole=customer`)
      .set('Authorization', `Bearer ${token}`);
    expect(custLedger.body.data.closingBalancePaise).toBe(680000);
    expect(custLedger.body.data.transactions).toHaveLength(2);

    const supLedger = await request(app)
      .get(`/api/v1/parties/${partyId}/ledger?ledgerRole=supplier`)
      .set('Authorization', `Bearer ${token}`);
    expect(supLedger.body.data.closingBalancePaise).toBe(-220000);
    expect(supLedger.body.data.transactions).toHaveLength(1);

    // Summary keeps receivables and payables completely separate
    const sumRes = await request(app)
      .get('/api/v1/parties/summary')
      .set('Authorization', `Bearer ${token}`);
    expect(sumRes.body.data.totalReceivablePaise).toBe(680000);
    expect(sumRes.body.data.totalSupplierPayablePaise).toBe(220000);
  });

  it('reverses posted purchases atomically, preserves payments, blocks double reversal, and updates reports', async () => {
    const { token, kilnId } = await registerOwner('9822001103');

    const supRes = await request(app)
      .post('/api/v1/parties')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Rev Supplier', partyType: 'supplier' });
    const supplierId = supRes.body.data.party.id;

    const coalRes = await request(app)
      .post('/api/v1/raw-materials')
      .set('Authorization', `Bearer ${token}`)
      .send({ nameHi: 'कोयला', nameEn: 'Coal', category: 'coal', baseUnit: 'kg' });
    const coalId = coalRes.body.data.material.id;

    const pRes = await request(app)
      .post('/api/v1/purchases')
      .set('Authorization', `Bearer ${token}`)
      .send({
        supplierId,
        lines: [{ rawMaterialId: coalId, quantity: 500, ratePerUnitPaise: 1000 }], // ₹5000 (500,000 paise)
        paidNowPaise: 200000, // ₹2000 paid
        clientRequestId: 'rev-p1',
      });
    expect(pRes.status).toBe(201);
    const purchaseId = pRes.body.data.purchase.id;

    // Idempotent replay on purchase
    const replay = await request(app)
      .post('/api/v1/purchases')
      .set('Authorization', `Bearer ${token}`)
      .send({
        supplierId,
        lines: [{ rawMaterialId: coalId, quantity: 500, ratePerUnitPaise: 1000 }],
        paidNowPaise: 200000,
        clientRequestId: 'rev-p1',
      });
    expect(replay.status).toBe(200);
    expect(replay.body.data.idempotentReplay).toBe(true);

    // Reverse requires reason
    const noReason = await request(app)
      .post(`/api/v1/purchases/${purchaseId}/reverse`)
      .set('Authorization', `Bearer ${token}`)
      .send({ reason: '   ' });
    expect(noReason.status).toBe(400);

    // Reverse succeeds
    const revRes = await request(app)
      .post(`/api/v1/purchases/${purchaseId}/reverse`)
      .set('Authorization', `Bearer ${token}`)
      .send({ reason: 'Wrong supplier bill' });
    expect(revRes.status).toBe(200);
    expect(revRes.body.data.purchase.status).toBe('reversed');

    // Double reversal blocked
    const doubleRev = await request(app)
      .post(`/api/v1/purchases/${purchaseId}/reverse`)
      .set('Authorization', `Bearer ${token}`)
      .send({ reason: 'Retry' });
    expect(doubleRev.status).toBe(409);
    expect(doubleRev.body.error.code).toBe('ALREADY_REVERSED');

    // Stock returns to 0
    const stockRes = await request(app)
      .get('/api/v1/raw-stock/summary')
      .set('Authorization', `Bearer ${token}`);
    expect(stockRes.body.data.items[0].balanceMilli).toBe(0);

    // Linked payment (₹2000) is preserved as separate event => supplier balance is +200000 (advance/credit with supplier)
    const supGet = await request(app)
      .get(`/api/v1/parties/${supplierId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(supGet.body.data.party.supplierBalancePaise).toBe(200000);
    expect(await PartyPayment.countDocuments({ kilnId, purchaseId })).toBe(1);

    // Purchase report excludes reversed purchases
    const repRes = await request(app)
      .get('/api/v1/purchases/reports/summary')
      .set('Authorization', `Bearer ${token}`);
    expect(repRes.status).toBe(200);
    expect(repRes.body.data.totals.purchaseCount).toBe(0);

    // Suppliers outstanding report shows +200000 advance paid
    const outRes = await request(app)
      .get('/api/v1/purchases/reports/suppliers-outstanding')
      .set('Authorization', `Bearer ${token}`);
    expect(outRes.status).toBe(200);
    expect(outRes.body.data.totalAdvancePaidPaise).toBe(200000);
    expect(outRes.body.data.totalPayablePaise).toBe(0);
  });

  it('enforces tenant isolation, supplier/unit validation, munshi RBAC, and atomic rollback', async () => {
    const ownerA = await registerOwner('9822001104', 'Kiln A');
    const ownerB = await registerOwner('9822001105', 'Kiln B');

    const supA = await request(app)
      .post('/api/v1/parties')
      .set('Authorization', `Bearer ${ownerA.token}`)
      .send({ name: 'Sup A', partyType: 'supplier' });
    const custA = await request(app)
      .post('/api/v1/parties')
      .set('Authorization', `Bearer ${ownerA.token}`)
      .send({ name: 'Cust A', partyType: 'customer' });
    const matA = await request(app)
      .post('/api/v1/raw-materials')
      .set('Authorization', `Bearer ${ownerA.token}`)
      .send({ nameHi: 'रेत', nameEn: 'Sand', category: 'sand', baseUnit: 'kg' });

    // Customer-only party rejected for purchase & supplier_payment
    const badSup = await request(app)
      .post('/api/v1/purchases')
      .set('Authorization', `Bearer ${ownerA.token}`)
      .send({
        supplierId: custA.body.data.party.id,
        lines: [{ rawMaterialId: matA.body.data.material.id, quantity: 10, ratePerUnitPaise: 500 }],
      });
    expect(badSup.status).toBe(400);
    expect(badSup.body.error.code).toBe('INVALID_SUPPLIER');

    // Unconfigured unit rejected
    const badUnit = await request(app)
      .post('/api/v1/purchases')
      .set('Authorization', `Bearer ${ownerA.token}`)
      .send({
        supplierId: supA.body.data.party.id,
        lines: [{ rawMaterialId: matA.body.data.material.id, quantity: 2, unit: 'trolley', ratePerUnitPaise: 50000 }],
      });
    expect(badUnit.status).toBe(400);
    expect(badUnit.body.error.code).toBe('UNIT_CONVERSION_NOT_CONFIGURED');

    // Cross-kiln supplier rejected
    const matB = await request(app)
      .post('/api/v1/raw-materials')
      .set('Authorization', `Bearer ${ownerB.token}`)
      .send({ nameHi: 'रेत', nameEn: 'Sand B', category: 'sand', baseUnit: 'kg' });
    const crossKiln = await request(app)
      .post('/api/v1/purchases')
      .set('Authorization', `Bearer ${ownerB.token}`)
      .send({
        supplierId: supA.body.data.party.id,
        lines: [{ rawMaterialId: matB.body.data.material.id, quantity: 10, ratePerUnitPaise: 500 }],
      });
    expect(crossKiln.status).toBe(400);
    expect(crossKiln.body.error.code).toBe('INVALID_SUPPLIER');

    // Munshi blocked from purchases
    await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${ownerA.token}`)
      .send({ name: 'Munshi B', mobile: '9822001106', pin: '4829', role: 'munshi' });
    const loginTemp = await request(app)
      .post('/api/v1/auth/login')
      .send({ mobile: '9822001106', pin: '4829' });
    await request(app)
      .post('/api/v1/auth/change-pin')
      .set('Authorization', `Bearer ${loginTemp.body.data.accessToken}`)
      .send({ currentPin: '4829', newPin: '5937' });
    const munshiLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ mobile: '9822001106', pin: '5937' });
    const munshiToken = munshiLogin.body.data.accessToken;

    expect(
      (await request(app).get('/api/v1/purchases').set('Authorization', `Bearer ${munshiToken}`)).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .post('/api/v1/purchases')
          .set('Authorization', `Bearer ${munshiToken}`)
          .send({
            supplierId: supA.body.data.party.id,
            lines: [{ rawMaterialId: matA.body.data.material.id, quantity: 10, ratePerUnitPaise: 500 }],
          })
      ).status
    ).toBe(403);

    // Atomic rollback if a step fails inside runAtomic
    const spy = jest.spyOn(Transaction, 'create').mockRejectedValueOnce(new Error('Simulated DB failure'));
    const supplierDoc = await Party.findOne({ _id: supA.body.data.party.id, kilnId: ownerA.kilnId });
    const matDoc = matA.body.data.material;
    await expect(
      postPurchaseAtomic({
        kilnId: ownerA.kilnId,
        actorId: ownerA.userId,
        supplier: supplierDoc,
        materialsById: new Map([[String(matDoc.id), { ...matDoc, _id: matDoc.id }]]),
        entryDate: '2026-12-18',
        linesInput: [{ rawMaterialId: matDoc.id, quantity: 10, ratePerUnitPaise: 500 }],
        paidNowPaise: 1000,
      })
    ).rejects.toThrow('Simulated DB failure');
    spy.mockRestore();

    expect(await Purchase.countDocuments({ kilnId: ownerA.kilnId })).toBe(0);
    expect(await RawMaterialMovement.countDocuments({ kilnId: ownerA.kilnId })).toBe(0);
    expect(await PartyPayment.countDocuments({ kilnId: ownerA.kilnId })).toBe(0);
  });
});
