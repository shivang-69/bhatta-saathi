const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const { RawMaterial } = require('../models/RawMaterial');
const { RawMaterialMovement } = require('../models/RawMaterialMovement');
const { runAtomic } = require('./ledger.service');
const { recordAudit } = require('./audit.service');

async function acquireMaterialStockGuards(kilnId, rawMaterialIds, session = null) {
  if (!session) {
    throw new AppError(
      'Raw stock mutation requires an active database transaction',
      503,
      'STOCK_MUTATION_REQUIRES_TRANSACTION'
    );
  }
  const uniqueSorted = [...new Set(rawMaterialIds.map((id) => String(id)))].sort();
  for (const id of uniqueSorted) {
    await RawMaterial.updateOne(
      { _id: id, kilnId },
      { $inc: { stockRevision: 1 } },
      { session }
    );
  }
}

async function computeRawMaterialBalance({ kilnId, rawMaterialId, asOf = null }, session = null) {
  const match = {
    kilnId: new mongoose.Types.ObjectId(kilnId),
    rawMaterialId: new mongoose.Types.ObjectId(rawMaterialId),
  };
  if (asOf) {
    match.entryDate = { $lte: asOf };
  }
  const agg = RawMaterialMovement.aggregate([
    { $match: match },
    { $group: { _id: null, balanceMilli: { $sum: '$quantityMilli' } } },
  ]);
  if (session) agg.session(session);
  const rows = await agg;
  return rows[0]?.balanceMilli || 0;
}

async function computeRawMaterialBalanceMap(kilnId, rawMaterialIds, asOf = null, session = null) {
  if (!rawMaterialIds.length) return new Map();
  const match = {
    kilnId: new mongoose.Types.ObjectId(kilnId),
    rawMaterialId: { $in: rawMaterialIds.map((id) => new mongoose.Types.ObjectId(id)) },
  };
  if (asOf) {
    match.entryDate = { $lte: asOf };
  }
  const agg = RawMaterialMovement.aggregate([
    { $match: match },
    { $group: { _id: '$rawMaterialId', balanceMilli: { $sum: '$quantityMilli' } } },
  ]);
  if (session) agg.session(session);
  const rows = await agg;
  return new Map(rows.map((r) => [String(r._id), r.balanceMilli || 0]));
}

async function computeRawStockSummary({ kilnId, asOf = null, category = null, lowStockOnly = false }) {
  const filter = { kilnId, isActive: true };
  if (category) filter.category = category;

  const materials = await RawMaterial.find(filter)
    .sort({ category: 1, nameEn: 1 })
    .lean();

  const balanceMap = await computeRawMaterialBalanceMap(
    kilnId,
    materials.map((m) => m._id),
    asOf
  );

  let items = materials.map((m) => {
    const balanceMilli = balanceMap.get(String(m._id)) || 0;
    const isLowStock =
      m.reorderLevelMilli !== null &&
      m.reorderLevelMilli !== undefined &&
      balanceMilli <= m.reorderLevelMilli;

    return {
      rawMaterialId: String(m._id),
      nameHi: m.nameHi,
      nameEn: m.nameEn,
      category: m.category,
      baseUnit: m.baseUnit,
      reorderLevelMilli: m.reorderLevelMilli ?? null,
      balanceMilli,
      isLowStock,
    };
  });

  if (lowStockOnly) {
    items = items.filter((item) => item.isLowStock);
  }

  return {
    asOf: asOf || null,
    items,
    lowStockCount: items.filter((item) => item.isLowStock).length,
  };
}

async function getRawStockLedger({
  kilnId,
  rawMaterialId = null,
  from = null,
  to = null,
  movementType = null,
  page = 1,
  limit = 50,
}) {
  let startingBalanceMilli = 0;

  if (rawMaterialId && from) {
    const preRows = await RawMaterialMovement.aggregate([
      {
        $match: {
          kilnId: new mongoose.Types.ObjectId(kilnId),
          rawMaterialId: new mongoose.Types.ObjectId(rawMaterialId),
          entryDate: { $lt: from },
        },
      },
      { $group: { _id: null, balanceMilli: { $sum: '$quantityMilli' } } },
    ]);
    startingBalanceMilli = preRows[0]?.balanceMilli || 0;
  }

  const filter = { kilnId };
  if (rawMaterialId) filter.rawMaterialId = rawMaterialId;
  if (from || to) {
    filter.entryDate = {};
    if (from) filter.entryDate.$gte = from;
    if (to) filter.entryDate.$lte = to;
  }

  const allMovements = await RawMaterialMovement.find(filter)
    .populate({ path: 'rawMaterialId', select: 'nameHi nameEn category baseUnit', match: { kilnId } })
    .populate({ path: 'gherId', select: 'name', match: { kilnId } })
    .sort({ entryDate: 1, createdAt: 1, _id: 1 })
    .lean();

  let running = startingBalanceMilli;
  const withBalance = allMovements.map((mv) => {
    running += mv.quantityMilli || 0;
    return {
      ...mv,
      id: String(mv._id),
      runningBalanceMilli: rawMaterialId ? running : null,
    };
  });

  const closingBalanceMilli = rawMaterialId ? running : null;
  const displayed = movementType
    ? withBalance.filter((mv) => mv.movementType === movementType)
    : withBalance;

  const total = displayed.length;
  const pageNum = Math.max(1, Number(page) || 1);
  const limitNum = Math.min(200, Math.max(1, Number(limit) || 50));
  const start = (pageNum - 1) * limitNum;

  return {
    startingBalanceMilli: rawMaterialId ? startingBalanceMilli : null,
    closingBalanceMilli,
    movements: displayed.slice(start, start + limitNum),
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.max(1, Math.ceil(total / limitNum)),
    },
  };
}

async function recordRawMovementAtomic({
  kilnId,
  actorId,
  rawMaterialId,
  entryDate,
  movementType,
  quantityMilli,
  originalQuantityMilli,
  originalUnit,
  gherId = null,
  reason = '',
  refType = 'manual',
  refId = null,
  clientRequestId,
  clientRequestHash,
}) {
  return runAtomic(async (session) => {
    await acquireMaterialStockGuards(kilnId, [rawMaterialId], session);

    if (quantityMilli < 0) {
      const availableBalance = await computeRawMaterialBalance(
        { kilnId, rawMaterialId },
        session
      );
      if (availableBalance + quantityMilli < 0) {
        throw new AppError(
          'Insufficient raw material stock for this operation',
          409,
          'INSUFFICIENT_RAW_STOCK'
        );
      }
    }

    const createOpts = session ? { session, ordered: true } : {};
    const [movement] = await RawMaterialMovement.create(
      [
        {
          kilnId,
          entryDate,
          rawMaterialId,
          movementType,
          quantityMilli,
          originalQuantityMilli,
          originalUnit,
          gherId,
          refType,
          refId,
          reason,
          clientRequestId,
          clientRequestHash,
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
        entity: 'RawMaterialMovement',
        entityId: movement._id,
        after: movement.toObject(),
      },
      session
    );

    const balanceMilli = await computeRawMaterialBalance(
      { kilnId, rawMaterialId },
      session
    );

    return { movement, balanceMilli };
  });
}

async function reconcileRawMaterialAtomic({
  kilnId,
  actorId,
  rawMaterial,
  entryDate,
  actualBalanceMilli,
  reason,
  clientRequestId,
  clientRequestHash,
}) {
  return runAtomic(async (session) => {
    await acquireMaterialStockGuards(kilnId, [rawMaterial._id], session);
    const systemBalanceMilli = await computeRawMaterialBalance(
      { kilnId, rawMaterialId: rawMaterial._id },
      session
    );
    const varianceMilli = actualBalanceMilli - systemBalanceMilli;

    if (varianceMilli === 0) {
      return {
        movement: null,
        systemBalanceMilli,
        actualBalanceMilli,
        varianceMilli: 0,
      };
    }

    const createOpts = session ? { session, ordered: true } : {};
    const [movement] = await RawMaterialMovement.create(
      [
        {
          kilnId,
          entryDate,
          rawMaterialId: rawMaterial._id,
          movementType: 'adjustment',
          quantityMilli: varianceMilli,
          originalQuantityMilli: varianceMilli,
          originalUnit: rawMaterial.baseUnit,
          gherId: null,
          refType: 'manual',
          refId: null,
          reason,
          clientRequestId,
          clientRequestHash,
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
        entity: 'RawMaterialMovement',
        entityId: movement._id,
        after: movement.toObject(),
        meta: {
          reconciliation: true,
          systemBalanceMilli,
          actualBalanceMilli,
          varianceMilli,
        },
      },
      session
    );

    return {
      movement,
      systemBalanceMilli,
      actualBalanceMilli,
      varianceMilli,
    };
  });
}

module.exports = {
  acquireMaterialStockGuards,
  computeRawMaterialBalance,
  computeRawMaterialBalanceMap,
  computeRawStockSummary,
  getRawStockLedger,
  recordRawMovementAtomic,
  reconcileRawMaterialAtomic,
};
