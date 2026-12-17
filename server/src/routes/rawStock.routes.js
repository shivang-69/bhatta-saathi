const express = require('express');
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const { Kiln } = require('../models/Kiln');
const { Gher } = require('../models/Gher');
const { RawMaterial } = require('../models/RawMaterial');
const { RawMaterialMovement } = require('../models/RawMaterialMovement');
const { authenticate } = require('../middleware/auth');
const { scopeToKiln } = require('../middleware/tenantScope');
const { requireRole } = require('../middleware/roles');
const { validate } = require('../middleware/validate');
const { getTodayIST, validateEntryDateForRole } = require('../services/ledger.service');
const { hashRequestPayload } = require('../utils/idempotency');
const {
  parseDecimalToMilli,
  convertQuantityMilliToBase,
} = require('../utils/unitConversion');
const {
  computeRawStockSummary,
  getRawStockLedger,
  recordRawMovementAtomic,
  reconcileRawMaterialAtomic,
} = require('../services/rawStock.service');
const {
  openingRawStockSchema,
  adjustRawStockSchema,
  consumeRawStockSchema,
  reconcileRawStockSchema,
} = require('../validators/rawMaterial.validator');

const router = express.Router();

router.use(authenticate, scopeToKiln);

function diffDaysInclusive(from, to) {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  return Math.round((b - a) / 86400000) + 1;
}

async function resolveActiveMaterial(kilnId, rawMaterialId) {
  if (!mongoose.Types.ObjectId.isValid(rawMaterialId)) {
    throw new AppError('Invalid rawMaterialId', 400, 'INVALID_ID');
  }
  const material = await RawMaterial.findOne({ _id: rawMaterialId, kilnId, isActive: true });
  if (!material) {
    throw new AppError('Active raw material not found', 400, 'INVALID_RAW_MATERIAL');
  }
  return material;
}

async function checkIdempotency(kilnId, clientRequestId, hashInput) {
  if (!clientRequestId) return { requestHash: undefined, replayMovement: null };
  const requestHash = hashRequestPayload(hashInput);
  const existing = await RawMaterialMovement.findOne({ kilnId, clientRequestId });
  if (!existing) return { requestHash, replayMovement: null };
  if (existing.clientRequestHash && existing.clientRequestHash !== requestHash) {
    throw new AppError(
      'Idempotency key reused with a different payload',
      409,
      'IDEMPOTENCY_KEY_REUSED'
    );
  }
  return { requestHash, replayMovement: existing };
}

router.get('/summary', async (req, res, next) => {
  try {
    const { asOf, category, lowStockOnly } = req.query;
    const summary = await computeRawStockSummary({
      kilnId: req.kilnId,
      asOf: asOf ? String(asOf) : null,
      category: category ? String(category) : null,
      lowStockOnly: lowStockOnly === 'true',
    });
    return res.json({ success: true, data: summary });
  } catch (err) {
    return next(err);
  }
});

router.get('/ledger', requireRole('owner', 'accountant'), async (req, res, next) => {
  try {
    const { rawMaterialId, from, to, movementType, page = 1, limit = 50 } = req.query;
    if (rawMaterialId && !mongoose.Types.ObjectId.isValid(String(rawMaterialId))) {
      throw new AppError('Invalid rawMaterialId', 400, 'INVALID_ID');
    }
    if (from && to && diffDaysInclusive(String(from), String(to)) > 366) {
      throw new AppError('Date range cannot exceed 366 days', 400, 'RANGE_TOO_LARGE');
    }
    const ledger = await getRawStockLedger({
      kilnId: req.kilnId,
      rawMaterialId: rawMaterialId ? String(rawMaterialId) : null,
      from: from ? String(from) : null,
      to: to ? String(to) : null,
      movementType: movementType ? String(movementType) : null,
      page,
      limit,
    });
    return res.json({ success: true, data: ledger });
  } catch (err) {
    return next(err);
  }
});

router.post('/opening', requireRole('owner', 'accountant'), validate(openingRawStockSchema), async (req, res, next) => {
  try {
    const { rawMaterialId, quantity, unit, reason, clientRequestId } = req.body;
    const entryDate = req.body.entryDate || getTodayIST();
    if (entryDate > getTodayIST()) {
      throw new AppError('Future entryDate is not allowed', 400, 'FUTURE_DATE_NOT_ALLOWED');
    }

    const material = await resolveActiveMaterial(req.kilnId, rawMaterialId);
    const originalUnit = unit || material.baseUnit;
    const originalQuantityMilli = parseDecimalToMilli(quantity, { allowNegative: false, allowZero: false });
    const quantityMilli = convertQuantityMilliToBase({
      quantityMilli: originalQuantityMilli,
      fromUnit: originalUnit,
      baseUnit: material.baseUnit,
      unitConversions: material.unitConversions,
    });

    const { requestHash, replayMovement } = await checkIdempotency(req.kilnId, clientRequestId, {
      movementType: 'opening',
      entryDate,
      rawMaterialId: String(material._id),
      quantityMilli,
      originalQuantityMilli,
      originalUnit,
      reason,
    });
    if (replayMovement) {
      return res.status(200).json({
        success: true,
        data: {
          movement: { ...replayMovement.toObject(), id: String(replayMovement._id) },
          idempotentReplay: true,
        },
      });
    }

    const { movement, balanceMilli } = await recordRawMovementAtomic({
      kilnId: req.kilnId,
      actorId: req.user._id,
      rawMaterialId: material._id,
      entryDate,
      movementType: 'opening',
      quantityMilli,
      originalQuantityMilli,
      originalUnit,
      reason,
      refType: 'manual',
      clientRequestId,
      clientRequestHash: requestHash,
    });

    return res.status(201).json({
      success: true,
      data: {
        movement: { ...movement.toObject(), id: String(movement._id) },
        balanceMilli,
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/adjustments', requireRole('owner', 'accountant'), validate(adjustRawStockSchema), async (req, res, next) => {
  try {
    const { rawMaterialId, quantity, unit, reason, clientRequestId } = req.body;
    const entryDate = req.body.entryDate || getTodayIST();
    if (entryDate > getTodayIST()) {
      throw new AppError('Future entryDate is not allowed', 400, 'FUTURE_DATE_NOT_ALLOWED');
    }

    const material = await resolveActiveMaterial(req.kilnId, rawMaterialId);
    const originalUnit = unit || material.baseUnit;
    const originalQuantityMilli = parseDecimalToMilli(quantity, { allowNegative: true, allowZero: false });
    const quantityMilli = convertQuantityMilliToBase({
      quantityMilli: originalQuantityMilli,
      fromUnit: originalUnit,
      baseUnit: material.baseUnit,
      unitConversions: material.unitConversions,
    });

    const { requestHash, replayMovement } = await checkIdempotency(req.kilnId, clientRequestId, {
      movementType: 'adjustment',
      entryDate,
      rawMaterialId: String(material._id),
      quantityMilli,
      originalQuantityMilli,
      originalUnit,
      reason,
    });
    if (replayMovement) {
      return res.status(200).json({
        success: true,
        data: {
          movement: { ...replayMovement.toObject(), id: String(replayMovement._id) },
          idempotentReplay: true,
        },
      });
    }

    const { movement, balanceMilli } = await recordRawMovementAtomic({
      kilnId: req.kilnId,
      actorId: req.user._id,
      rawMaterialId: material._id,
      entryDate,
      movementType: 'adjustment',
      quantityMilli,
      originalQuantityMilli,
      originalUnit,
      reason,
      refType: 'manual',
      clientRequestId,
      clientRequestHash: requestHash,
    });

    return res.status(201).json({
      success: true,
      data: {
        movement: { ...movement.toObject(), id: String(movement._id) },
        balanceMilli,
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/consume', validate(consumeRawStockSchema), async (req, res, next) => {
  try {
    const {
      rawMaterialId,
      quantity,
      unit,
      gherId = null,
      movementType = 'production_consumption',
      reason = '',
      clientRequestId,
    } = req.body;
    const entryDate = req.body.entryDate || getTodayIST();

    const kiln = await Kiln.findById(req.kilnId).select('settings').lean();
    validateEntryDateForRole(entryDate, req.role, kiln?.settings?.staleEntryDays ?? 30);

    const material = await resolveActiveMaterial(req.kilnId, rawMaterialId);

    let gher = null;
    if (gherId) {
      if (!mongoose.Types.ObjectId.isValid(gherId)) {
        throw new AppError('Invalid gherId', 400, 'INVALID_ID');
      }
      gher = await Gher.findOne({ _id: gherId, kilnId: req.kilnId, isActive: true });
      if (!gher) throw new AppError('Active gher not found', 400, 'INVALID_GHER');
    }

    const originalUnit = unit || material.baseUnit;
    const posOriginalMilli = parseDecimalToMilli(quantity, { allowNegative: false, allowZero: false });
    const posBaseMilli = convertQuantityMilliToBase({
      quantityMilli: posOriginalMilli,
      fromUnit: originalUnit,
      baseUnit: material.baseUnit,
      unitConversions: material.unitConversions,
    });

    const originalQuantityMilli = -posOriginalMilli;
    const quantityMilli = -posBaseMilli;

    const { requestHash, replayMovement } = await checkIdempotency(req.kilnId, clientRequestId, {
      movementType,
      entryDate,
      rawMaterialId: String(material._id),
      gherId: gher ? String(gher._id) : null,
      quantityMilli,
      originalQuantityMilli,
      originalUnit,
      reason,
    });
    if (replayMovement) {
      return res.status(200).json({
        success: true,
        data: {
          movement: { ...replayMovement.toObject(), id: String(replayMovement._id) },
          idempotentReplay: true,
        },
      });
    }

    const { movement, balanceMilli } = await recordRawMovementAtomic({
      kilnId: req.kilnId,
      actorId: req.user._id,
      rawMaterialId: material._id,
      entryDate,
      movementType,
      quantityMilli,
      originalQuantityMilli,
      originalUnit,
      gherId: gher ? gher._id : null,
      reason,
      refType: 'manual',
      clientRequestId,
      clientRequestHash: requestHash,
    });

    return res.status(201).json({
      success: true,
      data: {
        movement: { ...movement.toObject(), id: String(movement._id) },
        balanceMilli,
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/reconcile', requireRole('owner', 'accountant'), validate(reconcileRawStockSchema), async (req, res, next) => {
  try {
    const { rawMaterialId, actualQuantity, reason, clientRequestId } = req.body;
    const today = getTodayIST();
    const entryDate = req.body.entryDate || today;
    if (entryDate > today) {
      throw new AppError('Future entryDate is not allowed', 400, 'FUTURE_DATE_NOT_ALLOWED');
    }
    if (entryDate < today) {
      throw new AppError('Reconciliation entryDate must be today', 400, 'RECONCILIATION_MUST_BE_TODAY');
    }

    const material = await resolveActiveMaterial(req.kilnId, rawMaterialId);
    const actualBalanceMilli = parseDecimalToMilli(actualQuantity, {
      allowNegative: false,
      allowZero: true,
    });

    const { requestHash, replayMovement } = await checkIdempotency(req.kilnId, clientRequestId, {
      reconcile: true,
      entryDate,
      rawMaterialId: String(material._id),
      actualBalanceMilli,
      reason,
    });
    if (replayMovement) {
      return res.status(200).json({
        success: true,
        data: {
          movement: { ...replayMovement.toObject(), id: String(replayMovement._id) },
          idempotentReplay: true,
        },
      });
    }

    const result = await reconcileRawMaterialAtomic({
      kilnId: req.kilnId,
      actorId: req.user._id,
      rawMaterial: material,
      entryDate,
      actualBalanceMilli,
      reason,
      clientRequestId,
      clientRequestHash: requestHash,
    });

    return res.status(200).json({
      success: true,
      data: {
        movement: result.movement
          ? { ...result.movement.toObject(), id: String(result.movement._id) }
          : null,
        systemBalanceMilli: result.systemBalanceMilli,
        actualBalanceMilli: result.actualBalanceMilli,
        varianceMilli: result.varianceMilli,
      },
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
