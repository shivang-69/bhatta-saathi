const AppError = require('../utils/AppError');
const { Purchase } = require('../models/Purchase');
const { RawMaterialMovement } = require('../models/RawMaterialMovement');
const { PartyPayment } = require('../models/PartyPayment');
const { Transaction } = require('../models/Transaction');
const { recordAudit } = require('./audit.service');
const { getTodayIST, runAtomic } = require('./ledger.service');
const { computePartyBalance } = require('./partyLedger.service');
const {
  acquireMaterialStockGuards,
  computeRawMaterialBalanceMap,
} = require('./rawStock.service');
const { parseDecimalToMilli, convertQuantityMilliToBase } = require('../utils/unitConversion');

function computeLineTotalPaise(originalQuantityMilli, ratePerUnitPaise) {
  if (!Number.isInteger(originalQuantityMilli) || originalQuantityMilli <= 0) {
    throw new AppError('originalQuantityMilli must be a positive integer', 400, 'INVALID_QUANTITY');
  }
  if (!Number.isInteger(ratePerUnitPaise) || ratePerUnitPaise <= 0) {
    throw new AppError('ratePerUnitPaise must be a positive integer', 400, 'INVALID_RATE');
  }
  const result = (BigInt(originalQuantityMilli) * BigInt(ratePerUnitPaise) + 500n) / 1000n;
  if (result <= 0n) {
    throw new AppError('Purchase line total must be at least 1 paisa', 400, 'INVALID_LINE_TOTAL');
  }
  if (result > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new AppError('Purchase line total exceeds safe integer range', 400, 'INVALID_LINE_TOTAL');
  }
  return Number(result);
}

function computePurchaseLinesAndTotals(
  linesInput,
  materialsById,
  otherChargesPaise = 0,
  paidNowPaise = 0
) {
  const computedLines = linesInput.map((line) => {
    const material = materialsById.get(String(line.rawMaterialId));
    if (!material) {
      throw new AppError('Active raw material not found', 400, 'INVALID_RAW_MATERIAL');
    }
    const originalUnit = line.unit || material.baseUnit;
    const originalQuantityMilli = parseDecimalToMilli(line.quantity, {
      allowNegative: false,
      allowZero: false,
    });
    const baseQuantityMilli = convertQuantityMilliToBase({
      quantityMilli: originalQuantityMilli,
      fromUnit: originalUnit,
      baseUnit: material.baseUnit,
      unitConversions: material.unitConversions,
    });
    const lineTotalPaise = computeLineTotalPaise(originalQuantityMilli, line.ratePerUnitPaise);

    return {
      rawMaterialId: material._id,
      originalQuantityMilli,
      originalUnit,
      baseQuantityMilli,
      baseUnit: material.baseUnit,
      ratePerUnitPaise: line.ratePerUnitPaise,
      lineTotalPaise,
    };
  });

  const subtotalBig = computedLines.reduce((sum, l) => sum + BigInt(l.lineTotalPaise), 0n);
  const totalBig = subtotalBig + BigInt(otherChargesPaise);
  if (totalBig <= 0n || totalBig > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new AppError('Purchase total is out of valid range', 400, 'INVALID_TOTAL');
  }
  const totalPaise = Number(totalBig);

  if (paidNowPaise > totalPaise) {
    throw new AppError('paidNowPaise cannot exceed purchase total', 400, 'INVALID_PAID_NOW');
  }

  return { computedLines, totalPaise };
}

async function postPurchaseAtomic({
  kilnId,
  actorId,
  supplier,
  materialsById,
  entryDate,
  billNumber = '',
  linesInput,
  otherChargesPaise = 0,
  paidNowPaise = 0,
  paymentMode = 'cash',
  notes = '',
  clientRequestId,
  requestHash,
}) {
  const { computedLines, totalPaise } = computePurchaseLinesAndTotals(
    linesInput,
    materialsById,
    otherChargesPaise,
    paidNowPaise
  );

  return runAtomic(async (session) => {
    const createOpts = session ? { session, ordered: true } : {};

    await acquireMaterialStockGuards(
      kilnId,
      computedLines.map((l) => l.rawMaterialId),
      session
    );

    const [purchase] = await Purchase.create(
      [
        {
          kilnId,
          entryDate,
          supplierId: supplier._id,
          billNumber,
          lines: computedLines,
          otherChargesPaise,
          totalPaise,
          paidNowPaise,
          paymentMode,
          notes,
          status: 'posted',
          clientRequestId,
          clientRequestHash: requestHash,
          createdBy: actorId,
        },
      ],
      createOpts
    );

    const movementDocs = purchase.lines.map((line) => ({
      kilnId,
      entryDate,
      rawMaterialId: line.rawMaterialId,
      movementType: 'purchase',
      quantityMilli: line.baseQuantityMilli,
      originalQuantityMilli: line.originalQuantityMilli,
      originalUnit: line.originalUnit,
      gherId: null,
      refType: 'purchase_line',
      refId: line._id,
      reason: billNumber ? `Purchase Bill #${billNumber}` : 'Raw material purchase',
      createdBy: actorId,
    }));
    const createdMovements = await RawMaterialMovement.create(movementDocs, createOpts);

    for (const mv of createdMovements) {
      await recordAudit(
        {
          kilnId,
          actorId,
          action: 'create',
          entity: 'RawMaterialMovement',
          entityId: mv._id,
          before: null,
          after: mv.toObject(),
        },
        session
      );
    }

    await Transaction.create(
      [
        {
          kilnId,
          entryDate,
          accountType: 'party',
          ledgerRole: 'supplier',
          accountId: supplier._id,
          debitPaise: 0,
          creditPaise: totalPaise,
          refType: 'purchase',
          refId: purchase._id,
          narration: `Purchase (${purchase.lines.length} items${billNumber ? `, Bill #${billNumber}` : ''})`,
          createdBy: actorId,
        },
      ],
      createOpts
    );

    let linkedPayment = null;
    if (paidNowPaise > 0) {
      const [pay] = await PartyPayment.create(
        [
          {
            kilnId,
            entryDate,
            partyId: supplier._id,
            type: 'supplier_payment',
            ledgerRole: 'supplier',
            amountPaise: paidNowPaise,
            mode: paymentMode,
            purchaseId: purchase._id,
            note: notes || 'Paid with purchase',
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
            ledgerRole: 'supplier',
            accountId: supplier._id,
            debitPaise: paidNowPaise,
            creditPaise: 0,
            refType: 'party_payment',
            refId: pay._id,
            narration: `Supplier payment with purchase (${paymentMode})`,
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
          after: pay.toObject(),
        },
        session
      );
    }

    const supplierBalancePaise = await computePartyBalance(
      kilnId,
      supplier,
      session,
      'supplier'
    );

    await recordAudit(
      {
        kilnId,
        actorId,
        action: 'create',
        entity: 'Purchase',
        entityId: purchase._id,
        before: null,
        after: purchase.toObject(),
      },
      session
    );

    return {
      purchase,
      movements: createdMovements,
      linkedPayment,
      supplierBalancePaise,
    };
  });
}

async function reversePurchaseAtomic({ kilnId, actorId, purchaseId, reason }) {
  return runAtomic(async (session) => {
    const opts = session ? { session } : {};
    const createOpts = session ? { session, ordered: true } : {};

    const purchase = await Purchase.findOne({ _id: purchaseId, kilnId }).session(session || null);
    if (!purchase) throw new AppError('Purchase not found', 404, 'NOT_FOUND');
    if (purchase.status === 'reversed') {
      throw new AppError('Purchase is already reversed', 409, 'ALREADY_REVERSED');
    }

    const before = purchase.toObject({ depopulate: true });

    const requiredByMaterial = new Map();
    for (const line of purchase.lines) {
      const mId = String(line.rawMaterialId);
      requiredByMaterial.set(mId, (requiredByMaterial.get(mId) || 0) + line.baseQuantityMilli);
    }
    const distinctMaterialIds = Array.from(requiredByMaterial.keys());

    await acquireMaterialStockGuards(kilnId, distinctMaterialIds, session);
    const balanceMap = await computeRawMaterialBalanceMap(
      kilnId,
      distinctMaterialIds,
      null,
      session
    );

    for (const [matId, requiredQty] of requiredByMaterial.entries()) {
      const availableQty = balanceMap.get(matId) || 0;
      if (availableQty < requiredQty) {
        throw new AppError(
          'Insufficient raw material stock to reverse purchase',
          409,
          'PURCHASE_REVERSAL_STOCK_CONFLICT'
        );
      }
    }

    const reversalDate = getTodayIST();
    const reversalMovements = purchase.lines.map((line) => ({
      kilnId,
      entryDate: reversalDate,
      rawMaterialId: line.rawMaterialId,
      movementType: 'reversal',
      quantityMilli: -line.baseQuantityMilli,
      originalQuantityMilli: -line.originalQuantityMilli,
      originalUnit: line.originalUnit,
      gherId: null,
      refType: 'purchase_reversal',
      refId: line._id,
      reason: `Purchase reversal: ${reason}`,
      createdBy: actorId,
    }));
    const createdMovements = await RawMaterialMovement.create(reversalMovements, createOpts);

    for (const mv of createdMovements) {
      await recordAudit(
        {
          kilnId,
          actorId,
          action: 'create',
          entity: 'RawMaterialMovement',
          entityId: mv._id,
          before: null,
          after: mv.toObject(),
        },
        session
      );
    }

    await Transaction.create(
      [
        {
          kilnId,
          entryDate: reversalDate,
          accountType: 'party',
          ledgerRole: 'supplier',
          accountId: purchase.supplierId,
          debitPaise: purchase.totalPaise,
          creditPaise: 0,
          refType: 'purchase_reversal',
          refId: purchase._id,
          narration: `Purchase reversal: ${reason}`,
          createdBy: actorId,
        },
      ],
      createOpts
    );

    purchase.status = 'reversed';
    purchase.reversedAt = new Date();
    purchase.reversedBy = actorId;
    purchase.reversalReason = reason;
    await purchase.save(opts);

    await recordAudit(
      {
        kilnId,
        actorId,
        action: 'update',
        entity: 'Purchase',
        entityId: purchase._id,
        before,
        after: purchase.toObject({ depopulate: true }),
      },
      session
    );

    return { purchase, reversalMovements: createdMovements };
  });
}

module.exports = {
  computeLineTotalPaise,
  computePurchaseLinesAndTotals,
  postPurchaseAtomic,
  reversePurchaseAtomic,
};
