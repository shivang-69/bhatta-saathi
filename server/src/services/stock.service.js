const mongoose = require('mongoose');
const { StockMovement } = require('../models/StockMovement');
const { ProductItem } = require('../models/ProductItem');
const { Chakka } = require('../models/Chakka');
const { PatherEntry } = require('../models/PatherEntry');
const { KachiBharayeeEntry } = require('../models/KachiBharayeeEntry');
const { NikashiEntry } = require('../models/NikashiEntry');
const { KharabaEntry } = require('../models/KharabaEntry');
const { runAtomic } = require('./ledger.service');
const { recordAudit } = require('./audit.service');

const NO_CHAKKA_LABEL = 'No chakka / बिना चक्का';

async function createProductionMovement(
  {
    kilnId,
    entryDate,
    stockType,
    productItemId,
    chakkaId = null,
    quantity,
    refType,
    refId,
    createdBy,
  },
  session = null
) {
  const createOpts = session ? { session, ordered: true } : {};
  const [movement] = await StockMovement.create(
    [
      {
        kilnId,
        entryDate,
        stockType,
        productItemId,
        chakkaId: stockType === 'pakka' ? chakkaId || null : null,
        quantity,
        movementType: 'production',
        refType,
        refId,
        reason: '',
        createdBy,
      },
    ],
    createOpts
  );
  return movement;
}

async function softDeleteProductionMovement({ kilnId, refType, refId, actorId }, session = null) {
  const opts = session ? { session } : {};
  return StockMovement.updateMany(
    { kilnId, movementType: 'production', refType, refId },
    {
      $set: {
        isDeleted: true,
        deletedBy: actorId,
        deletedAt: new Date(),
      },
    },
    opts
  );
}

async function replaceProductionMovement(
  {
    kilnId,
    entryDate,
    stockType,
    productItemId,
    chakkaId = null,
    quantity,
    refType,
    refId,
    actorId,
  },
  session = null
) {
  await softDeleteProductionMovement({ kilnId, refType, refId, actorId }, session);
  return createProductionMovement(
    {
      kilnId,
      entryDate,
      stockType,
      productItemId,
      chakkaId,
      quantity,
      refType,
      refId,
      createdBy: actorId,
    },
    session
  );
}

async function computeStockBalance(
  { kilnId, stockType, productItemId, chakkaId, asOf = null },
  session = null
) {
  const match = {
    kilnId: new mongoose.Types.ObjectId(kilnId),
    stockType,
    productItemId: new mongoose.Types.ObjectId(productItemId),
  };
  if (stockType === 'pakka' && chakkaId !== undefined) {
    match.chakkaId = chakkaId ? new mongoose.Types.ObjectId(chakkaId) : null;
  }
  if (asOf) {
    match.entryDate = { $lte: asOf };
  }

  const agg = StockMovement.aggregate([
    { $match: match },
    { $group: { _id: null, balance: { $sum: '$quantity' } } },
  ]);
  if (session) agg.session(session);
  const rows = await agg;
  return rows[0]?.balance || 0;
}

async function buildStockWarning(
  { kilnId, stockType, productItemId, chakkaId = null, role },
  session = null
) {
  const balance = await computeStockBalance(
    {
      kilnId,
      stockType,
      productItemId,
      chakkaId: stockType === 'pakka' ? chakkaId || null : undefined,
    },
    session
  );
  if (balance >= 0) return null;

  if (role === 'munshi') {
    return {
      code: 'STOCK_CHECK_NEEDED',
      stockType,
    };
  }
  return {
    code: 'STOCK_NEGATIVE',
    stockType,
    productItemId: String(productItemId),
    chakkaId: stockType === 'pakka' && chakkaId ? String(chakkaId) : null,
    balance,
  };
}

async function computeStockSummary({ kilnId, asOf = null }) {
  const match = { kilnId: new mongoose.Types.ObjectId(kilnId) };
  if (asOf) match.entryDate = { $lte: asOf };

  const [grouped, items, chakkas] = await Promise.all([
    StockMovement.aggregate([
      { $match: match },
      {
        $group: {
          _id: {
            stockType: '$stockType',
            productItemId: '$productItemId',
            chakkaId: '$chakkaId',
          },
          quantity: { $sum: '$quantity' },
        },
      },
    ]),
    ProductItem.find({ kilnId }).setOptions({ includeDeleted: true }).lean(),
    Chakka.find({ kilnId }).setOptions({ includeDeleted: true }).lean(),
  ]);

  const itemMap = new Map(items.map((it) => [String(it._id), it]));
  const chakkaMap = new Map(chakkas.map((c) => [String(c._id), c]));

  const kachaByItem = [];
  const pakkaByItemChakka = [];
  let totalKacha = 0;
  let totalPakka = 0;
  let hasNegative = false;

  for (const row of grouped) {
    const itemId = String(row._id.productItemId);
    const item = itemMap.get(itemId);
    const qty = row.quantity || 0;
    const isNegative = qty < 0;
    if (isNegative) hasNegative = true;

    if (row._id.stockType === 'kacha') {
      totalKacha += qty;
      kachaByItem.push({
        productItemId: itemId,
        nameHi: item?.nameHi || '',
        nameEn: item?.nameEn || '',
        quantity: qty,
        isNegative,
      });
    } else {
      totalPakka += qty;
      const cId = row._id.chakkaId ? String(row._id.chakkaId) : null;
      const chakka = cId ? chakkaMap.get(cId) : null;
      pakkaByItemChakka.push({
        productItemId: itemId,
        nameHi: item?.nameHi || '',
        nameEn: item?.nameEn || '',
        chakkaId: cId,
        chakkaName: chakka?.name || NO_CHAKKA_LABEL,
        quantity: qty,
        isNegative,
      });
    }
  }

  kachaByItem.sort((a, b) => a.nameEn.localeCompare(b.nameEn));
  pakkaByItemChakka.sort(
    (a, b) => a.nameEn.localeCompare(b.nameEn) || a.chakkaName.localeCompare(b.chakkaName)
  );

  return {
    asOf: asOf || null,
    totals: {
      kacha: totalKacha,
      pakka: totalPakka,
    },
    kachaByItem,
    pakkaByItemChakka,
    hasNegative,
  };
}

async function computeStockByChakka({ kilnId, asOf = null }) {
  const match = {
    kilnId: new mongoose.Types.ObjectId(kilnId),
    stockType: 'pakka',
  };
  if (asOf) match.entryDate = { $lte: asOf };

  const [grouped, items, chakkas] = await Promise.all([
    StockMovement.aggregate([
      { $match: match },
      {
        $group: {
          _id: {
            chakkaId: '$chakkaId',
            productItemId: '$productItemId',
          },
          quantity: { $sum: '$quantity' },
        },
      },
    ]),
    ProductItem.find({ kilnId }).setOptions({ includeDeleted: true }).lean(),
    Chakka.find({ kilnId }).setOptions({ includeDeleted: true }).lean(),
  ]);

  const itemMap = new Map(items.map((it) => [String(it._id), it]));
  const chakkaMap = new Map(chakkas.map((c) => [String(c._id), c]));
  const bucketMap = new Map();

  for (const row of grouped) {
    const cId = row._id.chakkaId ? String(row._id.chakkaId) : null;
    const key = cId || '__none__';
    if (!bucketMap.has(key)) {
      const chakka = cId ? chakkaMap.get(cId) : null;
      bucketMap.set(key, {
        chakkaId: cId,
        chakkaName: chakka?.name || NO_CHAKKA_LABEL,
        totalQuantity: 0,
        isNegative: false,
        items: [],
      });
    }
    const bucket = bucketMap.get(key);
    const itemId = String(row._id.productItemId);
    const item = itemMap.get(itemId);
    const qty = row.quantity || 0;
    bucket.totalQuantity += qty;
    if (qty < 0) bucket.isNegative = true;
    bucket.items.push({
      productItemId: itemId,
      nameHi: item?.nameHi || '',
      nameEn: item?.nameEn || '',
      quantity: qty,
      isNegative: qty < 0,
    });
  }

  const rows = Array.from(bucketMap.values());
  rows.sort((a, b) => a.chakkaName.localeCompare(b.chakkaName));
  return { asOf: asOf || null, rows };
}

async function getStockLedger({
  kilnId,
  stockType,
  productItemId,
  chakkaId,
  from,
  to,
  page = 1,
  limit = 50,
}) {
  const baseFilter = { kilnId, stockType, productItemId };
  if (stockType === 'pakka' && chakkaId !== undefined) {
    baseFilter.chakkaId = chakkaId || null;
  }

  let openingBalance = 0;
  if (from) {
    const preAgg = await StockMovement.aggregate([
      {
        $match: {
          kilnId: new mongoose.Types.ObjectId(kilnId),
          stockType,
          productItemId: new mongoose.Types.ObjectId(productItemId),
          ...(stockType === 'pakka' && chakkaId !== undefined
            ? { chakkaId: chakkaId ? new mongoose.Types.ObjectId(chakkaId) : null }
            : {}),
          entryDate: { $lt: from },
        },
      },
      { $group: { _id: null, balance: { $sum: '$quantity' } } },
    ]);
    openingBalance = preAgg[0]?.balance || 0;
  }

  const rangeFilter = { ...baseFilter };
  if (from || to) {
    rangeFilter.entryDate = {};
    if (from) rangeFilter.entryDate.$gte = from;
    if (to) rangeFilter.entryDate.$lte = to;
  }

  const allMovements = await StockMovement.find(rangeFilter)
    .sort({ entryDate: 1, createdAt: 1, _id: 1 })
    .lean();

  let running = openingBalance;
  const withBalance = allMovements.map((m) => {
    running += m.quantity;
    return {
      ...m,
      id: String(m._id),
      runningBalance: running,
    };
  });

  const total = withBalance.length;
  const pageNum = Math.max(1, Number(page) || 1);
  const limitNum = Math.min(200, Math.max(1, Number(limit) || 50));
  const start = (pageNum - 1) * limitNum;
  const movements = withBalance.slice(start, start + limitNum);

  return {
    openingBalance,
    closingBalance: running,
    movements,
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.max(1, Math.ceil(total / limitNum)),
    },
  };
}

function movementMatchesExpected(mov, exp) {
  return (
    mov.entryDate === exp.entryDate &&
    mov.stockType === exp.stockType &&
    String(mov.productItemId) === String(exp.productItemId) &&
    String(mov.chakkaId || '') === String(exp.chakkaId || '') &&
    mov.quantity === exp.quantity
  );
}

async function rebuildProductionStock({ kilnId, actorId, batchSize = 200 }) {
  const [patherDocs, kachiDocs, nikashiDocs, kharabaDocs, existingMovs] = await Promise.all([
    PatherEntry.find({ kilnId }).lean(),
    KachiBharayeeEntry.find({ kilnId }).lean(),
    NikashiEntry.find({ kilnId }).lean(),
    KharabaEntry.find({ kilnId, stage: { $in: ['pather', 'kachi_bharayee'] } }).lean(),
    StockMovement.find({ kilnId, movementType: 'production' }).lean(),
  ]);

  const expectedMap = new Map();
  const addExpected = (refType, doc, stockType, quantity, chakkaId = null) => {
    const key = `${refType}:${String(doc._id)}`;
    expectedMap.set(key, {
      refType,
      refId: doc._id,
      entryDate: doc.entryDate,
      stockType,
      productItemId: doc.productItemId,
      chakkaId: stockType === 'pakka' ? chakkaId || null : null,
      quantity,
      createdBy: doc.createdBy || actorId,
    });
  };

  for (const d of patherDocs) addExpected('pather_entry', d, 'kacha', d.quantity);
  for (const d of kachiDocs) addExpected('kachi_bharayee_entry', d, 'kacha', -d.quantity);
  for (const d of nikashiDocs) addExpected('nikashi_entry', d, 'pakka', d.quantity, d.chakkaId);
  for (const d of kharabaDocs) addExpected('kharaba_entry', d, 'kacha', -d.quantity);

  const existingMap = new Map();
  const toRemove = [];
  for (const m of existingMovs) {
    const key = `${m.refType}:${String(m.refId)}`;
    if (!expectedMap.has(key) || existingMap.has(key)) {
      toRemove.push(m);
    } else {
      existingMap.set(key, m);
    }
  }

  const toCreate = [];
  const toCorrect = [];
  for (const [key, exp] of expectedMap.entries()) {
    const existing = existingMap.get(key);
    if (!existing) {
      toCreate.push(exp);
    } else if (!movementMatchesExpected(existing, exp)) {
      toCorrect.push({ existing, exp });
    }
  }

  const ops = [
    ...toRemove.map((m) => ({ kind: 'remove', m })),
    ...toCorrect.map((c) => ({ kind: 'correct', ...c })),
    ...toCreate.map((exp) => ({ kind: 'create', exp })),
  ];

  let batches = 0;
  let created = 0;
  let corrected = 0;
  let removed = 0;

  for (let i = 0; i < ops.length; i += batchSize) {
    const slice = ops.slice(i, i + batchSize);
    const batchCounts = await runAtomic(async (session) => {
      let bCreated = 0;
      let bCorrected = 0;
      let bRemoved = 0;
      for (const op of slice) {
        if (op.kind === 'remove') {
          await StockMovement.updateOne(
            { _id: op.m._id, kilnId },
            { $set: { isDeleted: true, deletedBy: actorId, deletedAt: new Date() } },
            session ? { session } : {}
          );
          bRemoved += 1;
        } else if (op.kind === 'correct') {
          await replaceProductionMovement(
            {
              kilnId,
              entryDate: op.exp.entryDate,
              stockType: op.exp.stockType,
              productItemId: op.exp.productItemId,
              chakkaId: op.exp.chakkaId,
              quantity: op.exp.quantity,
              refType: op.exp.refType,
              refId: op.exp.refId,
              actorId,
            },
            session
          );
          bCorrected += 1;
        } else {
          await createProductionMovement(
            {
              kilnId,
              entryDate: op.exp.entryDate,
              stockType: op.exp.stockType,
              productItemId: op.exp.productItemId,
              chakkaId: op.exp.chakkaId,
              quantity: op.exp.quantity,
              refType: op.exp.refType,
              refId: op.exp.refId,
              createdBy: op.exp.createdBy,
            },
            session
          );
          bCreated += 1;
        }
      }
      return { bCreated, bCorrected, bRemoved };
    });

    batches += 1;
    created += batchCounts.bCreated;
    corrected += batchCounts.bCorrected;
    removed += batchCounts.bRemoved;
  }

  await runAtomic((session) =>
    recordAudit(
      {
        kilnId,
        actorId,
        action: 'create',
        entity: 'StockMovement',
        entityId: null,
        before: null,
        after: { rebuild: true, batches, created, corrected, removed },
      },
      session
    )
  );

  return { batches, created, corrected, removed };
}

module.exports = {
  NO_CHAKKA_LABEL,
  createProductionMovement,
  softDeleteProductionMovement,
  replaceProductionMovement,
  computeStockBalance,
  buildStockWarning,
  computeStockSummary,
  computeStockByChakka,
  getStockLedger,
  rebuildProductionStock,
};
