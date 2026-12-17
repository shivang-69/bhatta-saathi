const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const { Sale } = require('../models/Sale');
const { PartyPayment } = require('../models/PartyPayment');
const { Transaction } = require('../models/Transaction');
const { StockMovement } = require('../models/StockMovement');
const { computePerThousandWagePaise } = require('../utils/wage');
const { recordAudit } = require('./audit.service');
const { runAtomic } = require('./ledger.service');
const { buildStockWarning } = require('./stock.service');

function roleMatchFilter(ledgerRole = 'customer') {
  return ledgerRole === 'supplier'
    ? { ledgerRole: 'supplier' }
    : { ledgerRole: { $in: ['customer', null] } };
}

function getOpeningBalanceForRole(party, ledgerRole = 'customer') {
  return ledgerRole === 'supplier'
    ? party.supplierOpeningBalancePaise || 0
    : party.openingBalancePaise || 0;
}

async function computePartyBalance(kilnId, party, session = null, ledgerRole = 'customer') {
  const agg = Transaction.aggregate([
    {
      $match: {
        kilnId: new mongoose.Types.ObjectId(kilnId),
        accountType: 'party',
        accountId: new mongoose.Types.ObjectId(party._id),
        ...roleMatchFilter(ledgerRole),
      },
    },
    {
      $group: {
        _id: null,
        totalDebit: { $sum: '$debitPaise' },
        totalCredit: { $sum: '$creditPaise' },
      },
    },
  ]);
  if (session) agg.session(session);
  const rows = await agg;
  const { totalDebit = 0, totalCredit = 0 } = rows[0] || {};
  return getOpeningBalanceForRole(party, ledgerRole) + totalDebit - totalCredit;
}

async function computePartyBalanceMap(kilnId, parties, asOf = null, ledgerRole = 'customer') {
  if (!parties.length) return new Map();
  const match = {
    kilnId: new mongoose.Types.ObjectId(kilnId),
    accountType: 'party',
    accountId: { $in: parties.map((p) => new mongoose.Types.ObjectId(p._id)) },
    ...roleMatchFilter(ledgerRole),
  };
  if (asOf) {
    match.entryDate = { $lte: asOf };
  }

  const rows = await Transaction.aggregate([
    { $match: match },
    {
      $group: {
        _id: '$accountId',
        totalDebit: { $sum: '$debitPaise' },
        totalCredit: { $sum: '$creditPaise' },
      },
    },
  ]);

  const txMap = new Map(rows.map((r) => [String(r._id), r]));
  const result = new Map();
  for (const p of parties) {
    const agg = txMap.get(String(p._id));
    const debit = agg?.totalDebit || 0;
    const credit = agg?.totalCredit || 0;
    result.set(String(p._id), getOpeningBalanceForRole(p, ledgerRole) + debit - credit);
  }
  return result;
}

async function computePartyRoleBalancesMap(kilnId, parties, asOf = null) {
  if (!parties.length) return new Map();
  const match = {
    kilnId: new mongoose.Types.ObjectId(kilnId),
    accountType: 'party',
    accountId: { $in: parties.map((p) => new mongoose.Types.ObjectId(p._id)) },
  };
  if (asOf) {
    match.entryDate = { $lte: asOf };
  }

  const rows = await Transaction.aggregate([
    { $match: match },
    {
      $group: {
        _id: {
          accountId: '$accountId',
          role: { $cond: [{ $eq: ['$ledgerRole', 'supplier'] }, 'supplier', 'customer'] },
        },
        totalDebit: { $sum: '$debitPaise' },
        totalCredit: { $sum: '$creditPaise' },
      },
    },
  ]);

  const txMap = new Map();
  for (const r of rows) {
    txMap.set(`${String(r._id.accountId)}:${r._id.role}`, r);
  }

  const result = new Map();
  for (const p of parties) {
    const cust = txMap.get(`${String(p._id)}:customer`);
    const sup = txMap.get(`${String(p._id)}:supplier`);
    result.set(String(p._id), {
      customerBalancePaise:
        (p.openingBalancePaise || 0) + (cust?.totalDebit || 0) - (cust?.totalCredit || 0),
      supplierBalancePaise:
        (p.supplierOpeningBalancePaise || 0) + (sup?.totalDebit || 0) - (sup?.totalCredit || 0),
    });
  }
  return result;
}

async function getPartyLedger({ kilnId, party, from, to, page = 1, limit = 50, ledgerRole = 'customer' }) {
  let startingBalancePaise = getOpeningBalanceForRole(party, ledgerRole);
  if (from) {
    const preRows = await Transaction.aggregate([
      {
        $match: {
          kilnId: new mongoose.Types.ObjectId(kilnId),
          accountType: 'party',
          accountId: new mongoose.Types.ObjectId(party._id),
          ...roleMatchFilter(ledgerRole),
          entryDate: { $lt: from },
        },
      },
      {
        $group: {
          _id: null,
          totalDebit: { $sum: '$debitPaise' },
          totalCredit: { $sum: '$creditPaise' },
        },
      },
    ]);
    const pre = preRows[0];
    if (pre) {
      startingBalancePaise += (pre.totalDebit || 0) - (pre.totalCredit || 0);
    }
  }

  const filter = {
    kilnId,
    accountType: 'party',
    accountId: party._id,
    ...roleMatchFilter(ledgerRole),
  };
  if (from || to) {
    filter.entryDate = {};
    if (from) filter.entryDate.$gte = from;
    if (to) filter.entryDate.$lte = to;
  }

  const allTxs = await Transaction.find(filter)
    .sort({ entryDate: 1, createdAt: 1, _id: 1 })
    .lean();

  let running = startingBalancePaise;
  const withBalance = allTxs.map((tx) => {
    running += (tx.debitPaise || 0) - (tx.creditPaise || 0);
    return {
      ...tx,
      id: String(tx._id),
      runningBalancePaise: running,
    };
  });

  const total = withBalance.length;
  const pageNum = Math.max(1, Number(page) || 1);
  const limitNum = Math.min(200, Math.max(1, Number(limit) || 50));
  const start = (pageNum - 1) * limitNum;

  return {
    startingBalancePaise,
    closingBalancePaise: running,
    transactions: withBalance.slice(start, start + limitNum),
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.max(1, Math.ceil(total / limitNum)),
    },
  };
}

function computeSaleLinesAndTotals(linesInput, discountPaise = 0, receivedNowPaise = 0) {
  const computedLines = linesInput.map((l) => {
    const lineAmountPaise = computePerThousandWagePaise(l.quantity, l.ratePerThousandPaise);
    return {
      productItemId: l.productItemId,
      chakkaId: l.chakkaId || null,
      quantity: l.quantity,
      ratePerThousandPaise: l.ratePerThousandPaise,
      lineAmountPaise,
    };
  });
  const grossTotalPaise = computedLines.reduce((sum, l) => sum + l.lineAmountPaise, 0);
  if (discountPaise > grossTotalPaise) {
    throw new AppError('Discount cannot exceed sale total', 400, 'INVALID_DISCOUNT');
  }
  const totalPaise = grossTotalPaise - discountPaise;
  if (receivedNowPaise > totalPaise) {
    throw new AppError('receivedNowPaise cannot exceed sale total', 400, 'INVALID_RECEIVED_NOW');
  }
  return { computedLines, totalPaise };
}

async function createSaleMovementsAndWarnings({ kilnId, entryDate, lines, actorId, role }, session) {
  const createOpts = session ? { session, ordered: true } : {};
  const movementDocs = lines.map((line) => ({
    kilnId,
    entryDate,
    stockType: 'pakka',
    productItemId: line.productItemId,
    chakkaId: line.chakkaId || null,
    quantity: -line.quantity,
    movementType: 'sale',
    refType: 'sale_line',
    refId: line._id,
    reason: '',
    createdBy: actorId,
  }));
  await StockMovement.create(movementDocs, createOpts);

  const seenBuckets = new Set();
  const stockWarnings = [];
  for (const line of lines) {
    const key = `${String(line.productItemId)}:${line.chakkaId ? String(line.chakkaId) : 'null'}`;
    if (seenBuckets.has(key)) continue;
    seenBuckets.add(key);
    const warn = await buildStockWarning(
      {
        kilnId,
        stockType: 'pakka',
        productItemId: line.productItemId,
        chakkaId: line.chakkaId || null,
        role,
      },
      session
    );
    if (warn) stockWarnings.push(warn);
  }
  return stockWarnings;
}

async function softDeleteSaleLinkedRecords({ kilnId, saleDoc, actorId }, session) {
  const opts = session ? { session } : {};
  const now = new Date();
  const lineIds = (saleDoc.lines || []).map((l) => l._id);

  await Transaction.updateMany(
    { kilnId, refType: 'sale', refId: saleDoc._id },
    { $set: { isDeleted: true, deletedBy: actorId, deletedAt: now } },
    opts
  );

  const linkedPayments = await PartyPayment.find({ kilnId, saleId: saleDoc._id })
    .session(session || null)
    .lean();
  if (linkedPayments.length > 0) {
    const payIds = linkedPayments.map((p) => p._id);
    await PartyPayment.updateMany(
      { _id: { $in: payIds }, kilnId },
      { $set: { isDeleted: true, deletedBy: actorId, deletedAt: now } },
      opts
    );
    await Transaction.updateMany(
      { kilnId, refType: 'party_payment', refId: { $in: payIds } },
      { $set: { isDeleted: true, deletedBy: actorId, deletedAt: now } },
      opts
    );
  }

  if (lineIds.length > 0) {
    await StockMovement.updateMany(
      { kilnId, refType: 'sale_line', refId: { $in: lineIds } },
      { $set: { isDeleted: true, deletedBy: actorId, deletedAt: now } },
      opts
    );
  }
}

async function postSaleAtomic({
  kilnId,
  actorId,
  role,
  party,
  entryDate,
  vehicleNo = '',
  note = '',
  linesInput,
  discountPaise = 0,
  receivedNowPaise = 0,
  clientRequestId,
  requestHash,
}) {
  const { computedLines, totalPaise } = computeSaleLinesAndTotals(
    linesInput,
    discountPaise,
    receivedNowPaise
  );

  return runAtomic(async (session) => {
    const createOpts = session ? { session, ordered: true } : {};
    const localWarnings = [];

    const [sale] = await Sale.create(
      [
        {
          kilnId,
          entryDate,
          partyId: party._id,
          vehicleNo,
          note,
          lines: computedLines,
          discountPaise,
          totalPaise,
          receivedNowPaise,
          clientRequestId,
          clientRequestHash: requestHash,
          createdBy: actorId,
        },
      ],
      createOpts
    );

    if (totalPaise > 0) {
      await Transaction.create(
        [
          {
            kilnId,
            entryDate,
            accountType: 'party',
            ledgerRole: 'customer',
            accountId: party._id,
            debitPaise: totalPaise,
            creditPaise: 0,
            refType: 'sale',
            refId: sale._id,
            narration: `Sale (${sale.lines.length} items${vehicleNo ? `, ${vehicleNo}` : ''})`,
            createdBy: actorId,
          },
        ],
        createOpts
      );
    }

    let linkedPayment = null;
    if (receivedNowPaise > 0) {
      const [pay] = await PartyPayment.create(
        [
          {
            kilnId,
            entryDate,
            partyId: party._id,
            type: 'receipt',
            amountPaise: receivedNowPaise,
            mode: 'cash',
            saleId: sale._id,
            note: note || 'Received with sale',
            createdBy: actorId,
          },
        ],
        createOpts
      );
      linkedPayment = pay;

      await Transaction.create(
        [
          {
            kilnId,
            entryDate,
            accountType: 'party',
            ledgerRole: 'customer',
            accountId: party._id,
            debitPaise: 0,
            creditPaise: receivedNowPaise,
            refType: 'party_payment',
            refId: pay._id,
            narration: 'Receipt with sale',
            createdBy: actorId,
          },
        ],
        createOpts
      );

      await recordAudit(
        {
          kilnId,
          actorId,
          action: 'create',
          entity: 'PartyPayment',
          entityId: pay._id,
          before: null,
          after: pay,
        },
        session
      );
    }

    const stockWarnings = await createSaleMovementsAndWarnings(
      { kilnId, entryDate, lines: sale.lines, actorId, role },
      session
    );

    const balancePaise = await computePartyBalance(kilnId, party, session);
    if (party.creditLimitPaise !== null && balancePaise > party.creditLimitPaise) {
      localWarnings.push({
        code: 'CREDIT_LIMIT_EXCEEDED',
        partyId: String(party._id),
        balancePaise,
        creditLimitPaise: party.creditLimitPaise,
      });
    }

    await recordAudit(
      {
        kilnId,
        actorId,
        action: 'create',
        entity: 'Sale',
        entityId: sale._id,
        before: null,
        after: sale,
      },
      session
    );

    return { sale, linkedPayment, txWarnings: localWarnings, stockWarnings, balancePaise };
  });
}

async function updateSaleAtomic({
  kilnId,
  actorId,
  role,
  saleId,
  party,
  entryDate,
  vehicleNo,
  note,
  linesInput,
  discountPaise,
  receivedNowPaise,
}) {
  const { computedLines, totalPaise } = computeSaleLinesAndTotals(
    linesInput,
    discountPaise,
    receivedNowPaise
  );

  return runAtomic(async (session) => {
    const opts = session ? { session } : {};
    const createOpts = session ? { session, ordered: true } : {};
    const localWarnings = [];

    const doc = await Sale.findOne({ _id: saleId, kilnId }).session(session || null);
    if (!doc) throw new AppError('Sale not found', 404, 'NOT_FOUND');

    const before = doc.toObject({ depopulate: true });
    const oldLines = [...doc.lines];

    await softDeleteSaleLinkedRecords({ kilnId, saleDoc: doc, actorId }, session);

    doc.entryDate = entryDate;
    doc.partyId = party._id;
    doc.vehicleNo = vehicleNo;
    doc.note = note;
    doc.lines = computedLines;
    doc.discountPaise = discountPaise;
    doc.totalPaise = totalPaise;
    doc.receivedNowPaise = receivedNowPaise;
    await doc.save(opts);

    if (totalPaise > 0) {
      await Transaction.create(
        [
          {
            kilnId,
            entryDate,
            accountType: 'party',
            ledgerRole: 'customer',
            accountId: party._id,
            debitPaise: totalPaise,
            creditPaise: 0,
            refType: 'sale',
            refId: doc._id,
            narration: `Sale (${doc.lines.length} items${vehicleNo ? `, ${vehicleNo}` : ''})`,
            createdBy: actorId,
          },
        ],
        createOpts
      );
    }

    let linkedPayment = null;
    if (receivedNowPaise > 0) {
      const [pay] = await PartyPayment.create(
        [
          {
            kilnId,
            entryDate,
            partyId: party._id,
            type: 'receipt',
            amountPaise: receivedNowPaise,
            mode: 'cash',
            saleId: doc._id,
            note: note || 'Received with sale',
            createdBy: actorId,
          },
        ],
        createOpts
      );
      linkedPayment = pay;

      await Transaction.create(
        [
          {
            kilnId,
            entryDate,
            accountType: 'party',
            ledgerRole: 'customer',
            accountId: party._id,
            debitPaise: 0,
            creditPaise: receivedNowPaise,
            refType: 'party_payment',
            refId: pay._id,
            narration: 'Receipt with sale',
            createdBy: actorId,
          },
        ],
        createOpts
      );
    }

    const stockWarnings = await createSaleMovementsAndWarnings(
      { kilnId, entryDate, lines: doc.lines, actorId, role },
      session
    );

    // Also check if any old line bucket is still negative
    const newKeys = new Set(
      doc.lines.map((l) => `${String(l.productItemId)}:${l.chakkaId ? String(l.chakkaId) : 'null'}`)
    );
    for (const oldLine of oldLines) {
      const key = `${String(oldLine.productItemId)}:${oldLine.chakkaId ? String(oldLine.chakkaId) : 'null'}`;
      if (!newKeys.has(key)) {
        newKeys.add(key);
        const w = await buildStockWarning(
          {
            kilnId,
            stockType: 'pakka',
            productItemId: oldLine.productItemId,
            chakkaId: oldLine.chakkaId || null,
            role,
          },
          session
        );
        if (w) stockWarnings.push(w);
      }
    }

    const balancePaise = await computePartyBalance(kilnId, party, session);
    if (party.creditLimitPaise !== null && balancePaise > party.creditLimitPaise) {
      localWarnings.push({
        code: 'CREDIT_LIMIT_EXCEEDED',
        partyId: String(party._id),
        balancePaise,
        creditLimitPaise: party.creditLimitPaise,
      });
    }

    await recordAudit(
      {
        kilnId,
        actorId,
        action: 'update',
        entity: 'Sale',
        entityId: doc._id,
        before,
        after: doc,
      },
      session
    );

    return { sale: doc, linkedPayment, txWarnings: localWarnings, stockWarnings, balancePaise };
  });
}

async function deleteSaleAtomic({ kilnId, actorId, saleId }) {
  return runAtomic(async (session) => {
    const opts = session ? { session } : {};
    const doc = await Sale.findOne({ _id: saleId, kilnId }).session(session || null);
    if (!doc) throw new AppError('Sale not found', 404, 'NOT_FOUND');

    const before = doc.toObject({ depopulate: true });
    await softDeleteSaleLinkedRecords({ kilnId, saleDoc: doc, actorId }, session);

    doc.isDeleted = true;
    doc.deletedBy = actorId;
    doc.deletedAt = new Date();
    await doc.save(opts);

    await recordAudit(
      {
        kilnId,
        actorId,
        action: 'soft_delete',
        entity: 'Sale',
        entityId: doc._id,
        before,
        after: doc,
      },
      session
    );
    return { deleted: true };
  });
}

function ledgerRoleForPaymentType(type) {
  return type === 'supplier_payment' || type === 'supplier_refund' ? 'supplier' : 'customer';
}

function isDebitPaymentType(type) {
  return type === 'refund' || type === 'supplier_payment';
}

async function postPartyPaymentAtomic({
  kilnId,
  actorId,
  party,
  entryDate,
  type,
  amountPaise,
  mode,
  purchaseId = null,
  note,
  clientRequestId,
  requestHash,
}) {
  const ledgerRole = ledgerRoleForPaymentType(type);
  const isDebit = isDebitPaymentType(type);

  return runAtomic(async (session) => {
    const createOpts = session ? { session, ordered: true } : {};
    const [payment] = await PartyPayment.create(
      [
        {
          kilnId,
          entryDate,
          partyId: party._id,
          type,
          ledgerRole,
          amountPaise,
          mode,
          saleId: null,
          purchaseId: purchaseId || null,
          note,
          clientRequestId,
          clientRequestHash: requestHash,
          createdBy: actorId,
        },
      ],
      createOpts
    );

    await Transaction.create(
      [
        {
          kilnId,
          entryDate,
          accountType: 'party',
          ledgerRole,
          accountId: party._id,
          debitPaise: isDebit ? amountPaise : 0,
          creditPaise: !isDebit ? amountPaise : 0,
          refType: 'party_payment',
          refId: payment._id,
          narration: note || `${type} (${mode})`,
          createdBy: actorId,
        },
      ],
      createOpts
    );

    const balancePaise = await computePartyBalance(kilnId, party, session, ledgerRole);

    await recordAudit(
      {
        kilnId,
        actorId,
        action: 'create',
        entity: 'PartyPayment',
        entityId: payment._id,
        before: null,
        after: payment,
      },
      session
    );

    return { payment, balancePaise };
  });
}

async function updatePartyPaymentAtomic({
  kilnId,
  actorId,
  paymentId,
  party,
  entryDate,
  type,
  amountPaise,
  mode,
  note,
}) {
  return runAtomic(async (session) => {
    const opts = session ? { session } : {};
    const createOpts = session ? { session, ordered: true } : {};
    const doc = await PartyPayment.findOne({ _id: paymentId, kilnId }).session(session || null);
    if (!doc) throw new AppError('Party payment not found', 404, 'NOT_FOUND');
    if (doc.saleId) {
      throw new AppError(
        'Payment linked to a sale can only be edited via the sale',
        400,
        'LINKED_TO_SALE'
      );
    }
    if (doc.purchaseId) {
      throw new AppError(
        'Payment linked to a purchase cannot be edited directly',
        400,
        'LINKED_TO_PURCHASE'
      );
    }

    const ledgerRole = ledgerRoleForPaymentType(type);
    const isDebit = isDebitPaymentType(type);
    const before = doc.toObject({ depopulate: true });
    await Transaction.updateMany(
      { kilnId, refType: 'party_payment', refId: doc._id },
      { $set: { isDeleted: true, deletedBy: actorId, deletedAt: new Date() } },
      opts
    );

    doc.entryDate = entryDate;
    doc.partyId = party._id;
    doc.type = type;
    doc.ledgerRole = ledgerRole;
    doc.amountPaise = amountPaise;
    doc.mode = mode;
    doc.note = note;
    await doc.save(opts);

    await Transaction.create(
      [
        {
          kilnId,
          entryDate,
          accountType: 'party',
          ledgerRole,
          accountId: party._id,
          debitPaise: isDebit ? amountPaise : 0,
          creditPaise: !isDebit ? amountPaise : 0,
          refType: 'party_payment',
          refId: doc._id,
          narration: note || `${type} (${mode})`,
          createdBy: actorId,
        },
      ],
      createOpts
    );

    const balancePaise = await computePartyBalance(kilnId, party, session, ledgerRole);

    await recordAudit(
      {
        kilnId,
        actorId,
        action: 'update',
        entity: 'PartyPayment',
        entityId: doc._id,
        before,
        after: doc,
      },
      session
    );

    return { payment: doc, balancePaise };
  });
}

async function deletePartyPaymentAtomic({ kilnId, actorId, paymentId }) {
  return runAtomic(async (session) => {
    const opts = session ? { session } : {};
    const doc = await PartyPayment.findOne({ _id: paymentId, kilnId }).session(session || null);
    if (!doc) throw new AppError('Party payment not found', 404, 'NOT_FOUND');
    if (doc.saleId) {
      throw new AppError(
        'Payment linked to a sale can only be deleted via the sale',
        400,
        'LINKED_TO_SALE'
      );
    }
    if (doc.purchaseId) {
      throw new AppError(
        'Payment linked to a purchase cannot be deleted directly',
        400,
        'LINKED_TO_PURCHASE'
      );
    }

    const before = doc.toObject({ depopulate: true });
    await Transaction.updateMany(
      { kilnId, refType: 'party_payment', refId: doc._id },
      { $set: { isDeleted: true, deletedBy: actorId, deletedAt: new Date() } },
      opts
    );

    doc.isDeleted = true;
    doc.deletedBy = actorId;
    doc.deletedAt = new Date();
    await doc.save(opts);

    await recordAudit(
      {
        kilnId,
        actorId,
        action: 'soft_delete',
        entity: 'PartyPayment',
        entityId: doc._id,
        before,
        after: doc,
      },
      session
    );
    return { deleted: true };
  });
}

module.exports = {
  computePartyBalance,
  computePartyBalanceMap,
  computePartyRoleBalancesMap,
  getPartyLedger,
  postSaleAtomic,
  updateSaleAtomic,
  deleteSaleAtomic,
  postPartyPaymentAtomic,
  updatePartyPaymentAtomic,
  deletePartyPaymentAtomic,
};
