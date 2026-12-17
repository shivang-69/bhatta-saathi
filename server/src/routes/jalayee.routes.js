const express = require('express');
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const { Kiln } = require('../models/Kiln');
const { Gher } = require('../models/Gher');
const { Labour } = require('../models/Labour');
const { FuelType } = require('../models/FuelType');
const { JalayeeEntry } = require('../models/JalayeeEntry');
const { RawMaterialMovement } = require('../models/RawMaterialMovement');
const { authenticate } = require('../middleware/auth');
const { scopeToKiln } = require('../middleware/tenantScope');
const { requireRole } = require('../middleware/roles');
const { validate } = require('../middleware/validate');
const { createWithAudit, updateWithAudit, softDeleteWithAudit } = require('../services/audit.service');
const { getTodayIST, runAtomic, validateEntryDateForRole } = require('../services/ledger.service');
const {
  acquireMaterialStockGuards,
  computeRawMaterialBalance,
} = require('../services/rawStock.service');
const { resolveFuelMaterialAndConvert } = require('../services/fuelInventory.service');
const { hashRequestPayload } = require('../utils/idempotency');
const { parseQuantityToMilli } = require('../validators/kachiMitti.validator');
const { createJalayeeSchema, updateJalayeeSchema } = require('../validators/jalayee.validator');

const router = express.Router();

router.use(authenticate, scopeToKiln);

const DEFAULT_UNIT_CAPS = {
  kg: 50000000,
  quintal: 500000,
  tonne: 50000,
  other: 100000000,
};

function isLabourAllowedForJalayee(labour, kilnSettings) {
  if (labour.labourType === 'jalayee') return true;
  if (labour.labourType === 'jamadar' && kilnSettings?.allowJamadarJalayee) return true;
  return false;
}

function formatJalayeeForRole(doc, role) {
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  obj.id = String(obj._id);
  if (role === 'munshi') {
    delete obj.fuelCostPaise;
  }
  return obj;
}

router.get('/today-summary', async (req, res, next) => {
  try {
    const today = getTodayIST();
    const kilnObjId = new mongoose.Types.ObjectId(req.kilnId);
    const agg = await JalayeeEntry.aggregate([
      { $match: { kilnId: kilnObjId, entryDate: today } },
      {
        $group: {
          _id: null,
          entryCount: { $sum: 1 },
          ghers: { $addToSet: '$gherId' },
        },
      },
      {
        $project: {
          _id: 0,
          entryCount: 1,
          ghersFiredCount: { $size: '$ghers' },
        },
      },
    ]);
    const row = agg[0] || { entryCount: 0, ghersFiredCount: 0 };
    return res.json({
      success: true,
      data: {
        entryDate: today,
        entryCount: row.entryCount,
        ghersFiredCount: row.ghersFiredCount,
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/', async (req, res, next) => {
  try {
    const { fromDate, toDate, date, gherId, fuelTypeId, stage, page = '1', limit = '50' } = req.query;
    const filter = { kilnId: req.kilnId };

    if (req.role === 'munshi') {
      filter.entryDate = getTodayIST();
      filter.createdBy = req.user._id;
    } else {
      if (date) {
        filter.entryDate = String(date);
      } else if (fromDate || toDate) {
        filter.entryDate = {};
        if (fromDate) filter.entryDate.$gte = String(fromDate);
        if (toDate) filter.entryDate.$lte = String(toDate);
      }
      if (gherId && mongoose.Types.ObjectId.isValid(String(gherId))) {
        filter.gherId = String(gherId);
      }
      if (fuelTypeId && mongoose.Types.ObjectId.isValid(String(fuelTypeId))) {
        filter.fuelTypeId = String(fuelTypeId);
      }
      if (stage) filter.stage = String(stage);
    }

    const pageNum = Math.max(1, parseInt(String(page), 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(String(limit), 10) || 50));
    const skip = (pageNum - 1) * limitNum;
    const selectFields = req.role === 'munshi' ? '-fuelCostPaise' : '';

    const [total, docs] = await Promise.all([
      JalayeeEntry.countDocuments(filter),
      JalayeeEntry.find(filter)
        .select(selectFields)
        .populate({ path: 'gherId', select: 'name', match: { kilnId: req.kilnId } })
        .populate({ path: 'fuelTypeId', select: 'nameHi nameEn defaultUnit', match: { kilnId: req.kilnId } })
        .populate({ path: 'labourId', select: 'name labourType', match: { kilnId: req.kilnId } })
        .sort({ entryDate: -1, createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),
    ]);

    return res.json({
      success: true,
      data: {
        entries: docs.map((d) => formatJalayeeForRole(d, req.role)),
        pagination: {
          page: pageNum,
          limit: limitNum,
          total,
          totalPages: Math.max(1, Math.ceil(total / limitNum)),
        },
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/', validate(createJalayeeSchema), async (req, res, next) => {
  try {
    if (req.role === 'munshi' && req.body.fuelCostPaise !== undefined) {
      throw new AppError('Munshi cannot set fuelCostPaise', 403, 'FORBIDDEN_COST_FIELD');
    }

    const {
      gherId,
      labourId = null,
      fuelTypeId,
      fuelQuantity,
      fuelUnit,
      fuelCostPaise,
      stage,
      note,
      clientRequestId,
    } = req.body;
    const entryDate = req.body.entryDate || getTodayIST();

    if (
      !mongoose.Types.ObjectId.isValid(gherId) ||
      !mongoose.Types.ObjectId.isValid(fuelTypeId) ||
      (labourId && !mongoose.Types.ObjectId.isValid(labourId))
    ) {
      throw new AppError('Invalid gher, fuel type, or labour ID', 400, 'INVALID_ID');
    }

    const kiln = await Kiln.findById(req.kilnId).select('settings').lean();
    const kilnSettings = kiln?.settings || {};

    const warnings = [];
    const staleWarning = validateEntryDateForRole(
      entryDate,
      req.role,
      kilnSettings.staleEntryDays ?? 30
    );
    if (staleWarning) warnings.push(staleWarning);

    const fuelQuantityMilli = parseQuantityToMilli(fuelQuantity);
    const capForUnit =
      kilnSettings.maxFuelQuantityMilliPerEntryByUnit?.[fuelUnit] ?? DEFAULT_UNIT_CAPS[fuelUnit];
    if (fuelQuantityMilli > capForUnit) {
      throw new AppError(
        `Fuel quantity exceeds max for unit ${fuelUnit}`,
        400,
        'MAX_QUANTITY_EXCEEDED'
      );
    }

    const [gher, fuelType, labour] = await Promise.all([
      Gher.findOne({ _id: gherId, kilnId: req.kilnId, isActive: true }),
      FuelType.findOne({ _id: fuelTypeId, kilnId: req.kilnId, isActive: true }),
      labourId ? Labour.findOne({ _id: labourId, kilnId: req.kilnId, isActive: true }) : null,
    ]);
    if (!gher) throw new AppError('Active gher not found', 400, 'INVALID_GHER');
    if (!fuelType) throw new AppError('Active fuel type not found', 400, 'INVALID_FUEL_TYPE');
    if (labourId && (!labour || !isLabourAllowedForJalayee(labour, kilnSettings))) {
      throw new AppError('Valid active jalayee labour not found', 400, 'INVALID_LABOUR');
    }

    const hashInput = {
      entryDate,
      gherId: String(gherId),
      labourId: labourId ? String(labourId) : null,
      fuelTypeId: String(fuelTypeId),
      fuelQuantityMilli,
      fuelUnit,
      stage,
    };
    if (fuelCostPaise !== undefined) hashInput.fuelCostPaise = fuelCostPaise;
    const requestHash = clientRequestId ? hashRequestPayload(hashInput) : undefined;

    if (clientRequestId) {
      const existing = await JalayeeEntry.findOne({ kilnId: req.kilnId, clientRequestId });
      if (existing) {
        if (existing.clientRequestHash && existing.clientRequestHash !== requestHash) {
          throw new AppError(
            'Idempotency key reused with a different payload',
            409,
            'IDEMPOTENCY_KEY_REUSED'
          );
        }
        return res.status(200).json({
          success: true,
          data: { entry: formatJalayeeForRole(existing, req.role), idempotentReplay: true },
        });
      }
    }

    // Non-blocking warnings
    const [existingDup, existingCompleted] = await Promise.all([
      JalayeeEntry.findOne({
        kilnId: req.kilnId,
        entryDate,
        gherId: gher._id,
        fuelTypeId: fuelType._id,
      }).lean(),
      stage === 'started'
        ? JalayeeEntry.findOne({
            kilnId: req.kilnId,
            entryDate,
            gherId: gher._id,
            stage: 'completed',
          }).lean()
        : null,
    ]);
    if (existingDup) {
      warnings.push({ code: 'DUPLICATE_JALAYEE_ENTRY', gherId: String(gher._id) });
    }
    if (existingCompleted) {
      warnings.push({ code: 'GHER_ALREADY_COMPLETED_TODAY', gherId: String(gher._id) });
    }

    const autoDeduct = Boolean(kilnSettings.autoDeductJalayeeFuel);
    let fuelMapping = null;
    if (autoDeduct) {
      fuelMapping = await resolveFuelMaterialAndConvert({
        kilnId: req.kilnId,
        fuelTypeId: fuelType._id,
        fuelQuantityMilli,
        fuelUnit,
      });
    }

    const entry = await runAtomic(async (session) => {
      if (autoDeduct && fuelMapping) {
        await acquireMaterialStockGuards(req.kilnId, [fuelMapping.material._id], session);
        const available = await computeRawMaterialBalance(
          { kilnId: req.kilnId, rawMaterialId: fuelMapping.material._id },
          session
        );
        if (available < fuelMapping.baseQuantityMilli) {
          throw new AppError(
            'Insufficient raw material stock for fuel consumption',
            409,
            'INSUFFICIENT_RAW_STOCK'
          );
        }
      }

      const created = await createWithAudit(
        JalayeeEntry,
        {
          entryDate,
          gherId: gher._id,
          labourId: labour ? labour._id : null,
          fuelTypeId: fuelType._id,
          fuelQuantityMilli,
          fuelUnit,
          fuelCostPaise: req.role === 'munshi' ? null : fuelCostPaise ?? null,
          stage,
          note: note || '',
          stockManaged: autoDeduct,
          rawMaterialId: autoDeduct && fuelMapping ? fuelMapping.material._id : null,
          stockRevision: 0,
          clientRequestId,
          clientRequestHash: requestHash,
          createdBy: req.user._id,
        },
        { kilnId: req.kilnId, actorId: req.user._id, entity: 'JalayeeEntry' },
        session
      );

      if (autoDeduct && fuelMapping) {
        await createWithAudit(
          RawMaterialMovement,
          {
            entryDate,
            rawMaterialId: fuelMapping.material._id,
            movementType: 'fuel_consumption',
            quantityMilli: -fuelMapping.baseQuantityMilli,
            originalQuantityMilli: -fuelQuantityMilli,
            originalUnit: fuelUnit,
            gherId: gher._id,
            refType: 'jalayee_entry',
            refId: created._id,
            refRevision: 0,
            reason: `Jalayee (${stage})`,
            createdBy: req.user._id,
          },
          { kilnId: req.kilnId, actorId: req.user._id, entity: 'RawMaterialMovement' },
          session
        );
      }

      return created;
    });

    return res.status(201).json({
      success: true,
      data: { entry: formatJalayeeForRole(entry, req.role), warnings },
    });
  } catch (err) {
    return next(err);
  }
});

router.patch(
  '/:id',
  requireRole('owner', 'accountant'),
  validate(updateJalayeeSchema),
  async (req, res, next) => {
    try {
      if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        throw new AppError('Invalid jalayee ID', 400, 'INVALID_ID');
      }
      const existing = await JalayeeEntry.findOne({ _id: req.params.id, kilnId: req.kilnId });
      if (!existing) throw new AppError('Jalayee entry not found', 404, 'NOT_FOUND');

      const kiln = await Kiln.findById(req.kilnId).select('settings').lean();
      const kilnSettings = kiln?.settings || {};

      const updates = { ...req.body };
      if (updates.entryDate) {
        validateEntryDateForRole(updates.entryDate, req.role, kilnSettings.staleEntryDays ?? 30);
      }
      if (updates.gherId) {
        const gher = await Gher.findOne({ _id: updates.gherId, kilnId: req.kilnId, isActive: true });
        if (!gher) throw new AppError('Active gher not found', 400, 'INVALID_GHER');
      }
      if (updates.fuelTypeId) {
        const ft = await FuelType.findOne({
          _id: updates.fuelTypeId,
          kilnId: req.kilnId,
          isActive: true,
        });
        if (!ft) throw new AppError('Active fuel type not found', 400, 'INVALID_FUEL_TYPE');
      }
      if (updates.labourId) {
        const lab = await Labour.findOne({
          _id: updates.labourId,
          kilnId: req.kilnId,
          isActive: true,
        });
        if (!lab || !isLabourAllowedForJalayee(lab, kilnSettings)) {
          throw new AppError('Valid active jalayee labour not found', 400, 'INVALID_LABOUR');
        }
      }

      if (updates.fuelQuantity !== undefined) {
        updates.fuelQuantityMilli = parseQuantityToMilli(updates.fuelQuantity);
        delete updates.fuelQuantity;
      }

      const updated = await runAtomic(async (session) => {
        const current = await JalayeeEntry.findOne({ _id: req.params.id, kilnId: req.kilnId }).session(session || null);
        if (!current) throw new AppError('Jalayee entry not found', 404, 'NOT_FOUND');

        const effectiveFuelTypeId = updates.fuelTypeId ?? current.fuelTypeId;
        const effectiveUnit = updates.fuelUnit ?? current.fuelUnit;
        const effectiveQtyMilli = updates.fuelQuantityMilli ?? current.fuelQuantityMilli;
        const effectiveGherId = updates.gherId ?? current.gherId;

        const capForUnit =
          kilnSettings.maxFuelQuantityMilliPerEntryByUnit?.[effectiveUnit] ??
          DEFAULT_UNIT_CAPS[effectiveUnit];
        if (effectiveQtyMilli > capForUnit) {
          throw new AppError(
            `Fuel quantity exceeds max for unit ${effectiveUnit}`,
            400,
            'MAX_QUANTITY_EXCEEDED'
          );
        }

        const effectiveUpdates = { ...updates };

        if (current.stockManaged) {
          const currentRevision = current.stockRevision || 0;
          const lockedEntry = await JalayeeEntry.findOneAndUpdate(
            { _id: current._id, kilnId: req.kilnId, stockRevision: currentRevision },
            { $inc: { stockRevision: 1 } },
            { new: false, session }
          );
          if (!lockedEntry) {
            throw new AppError(
              'Jalayee entry was modified concurrently',
              409,
              'CONCURRENT_MODIFICATION'
            );
          }

          const newFuelMapping = await resolveFuelMaterialAndConvert({
            kilnId: req.kilnId,
            fuelTypeId: effectiveFuelTypeId,
            fuelQuantityMilli: effectiveQtyMilli,
            fuelUnit: effectiveUnit,
            session,
          });

          const nextRevision = currentRevision + 1;
          const lastMovement = await RawMaterialMovement.findOne({
            kilnId: req.kilnId,
            refType: 'jalayee_entry',
            refId: current._id,
            refRevision: currentRevision,
          }).session(session || null);

          if (!lastMovement) {
            throw new AppError(
              'Expected Jalayee stock movement is missing',
              409,
              'JALAYEE_STOCK_MOVEMENT_MISSING'
            );
          }

          const guardIds = [lastMovement.rawMaterialId, newFuelMapping.material._id];
          await acquireMaterialStockGuards(req.kilnId, guardIds, session);

          const correctionDate = getTodayIST();
          await createWithAudit(
            RawMaterialMovement,
            {
              entryDate: correctionDate,
              rawMaterialId: lastMovement.rawMaterialId,
              movementType: 'reversal',
              quantityMilli: Math.abs(lastMovement.quantityMilli),
              originalQuantityMilli: Math.abs(lastMovement.originalQuantityMilli),
              originalUnit: lastMovement.originalUnit,
              gherId: current.gherId,
              refType: 'jalayee_reversal',
              refId: current._id,
              refRevision: nextRevision,
              reason: 'Jalayee entry updated',
              createdBy: req.user._id,
            },
            { kilnId: req.kilnId, actorId: req.user._id, entity: 'RawMaterialMovement' },
            session
          );

          const available = await computeRawMaterialBalance(
            { kilnId: req.kilnId, rawMaterialId: newFuelMapping.material._id },
            session
          );
          if (available < newFuelMapping.baseQuantityMilli) {
            throw new AppError(
              'Insufficient raw material stock for updated fuel consumption',
              409,
              'INSUFFICIENT_RAW_STOCK'
            );
          }

          await createWithAudit(
            RawMaterialMovement,
            {
              entryDate: correctionDate,
              rawMaterialId: newFuelMapping.material._id,
              movementType: 'fuel_consumption',
              quantityMilli: -newFuelMapping.baseQuantityMilli,
              originalQuantityMilli: -effectiveQtyMilli,
              originalUnit: effectiveUnit,
              gherId: effectiveGherId,
              refType: 'jalayee_entry',
              refId: current._id,
              refRevision: nextRevision,
              reason: 'Jalayee entry updated',
              createdBy: req.user._id,
            },
            { kilnId: req.kilnId, actorId: req.user._id, entity: 'RawMaterialMovement' },
            session
          );

          effectiveUpdates.rawMaterialId = newFuelMapping.material._id;
          effectiveUpdates.stockRevision = nextRevision;
        }

        return updateWithAudit(
          JalayeeEntry,
          { _id: req.params.id },
          effectiveUpdates,
          { kilnId: req.kilnId, actorId: req.user._id, entity: 'JalayeeEntry' },
          session
        );
      });

      return res.json({
        success: true,
        data: { entry: formatJalayeeForRole(updated, req.role) },
      });
    } catch (err) {
      return next(err);
    }
  }
);

router.delete('/:id', requireRole('owner', 'accountant'), async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw new AppError('Invalid jalayee ID', 400, 'INVALID_ID');
    }
    const existing = await JalayeeEntry.findOne({ _id: req.params.id, kilnId: req.kilnId });
    if (!existing) throw new AppError('Jalayee entry not found', 404, 'NOT_FOUND');

    const deleted = await runAtomic(async (session) => {
      const current = await JalayeeEntry.findOne({ _id: req.params.id, kilnId: req.kilnId }).session(session || null);
      if (!current) throw new AppError('Jalayee entry not found', 404, 'NOT_FOUND');

      if (current.stockManaged) {
        const currentRevision = current.stockRevision || 0;
        const lockedEntry = await JalayeeEntry.findOneAndUpdate(
          { _id: current._id, kilnId: req.kilnId, stockRevision: currentRevision },
          { $inc: { stockRevision: 1 } },
          { new: false, session }
        );
        if (!lockedEntry) {
          throw new AppError(
            'Jalayee entry was modified concurrently',
            409,
            'CONCURRENT_MODIFICATION'
          );
        }

        const nextRevision = currentRevision + 1;
        const lastMovement = await RawMaterialMovement.findOne({
          kilnId: req.kilnId,
          refType: 'jalayee_entry',
          refId: current._id,
          refRevision: currentRevision,
        }).session(session || null);

        if (!lastMovement) {
          throw new AppError(
            'Expected Jalayee stock movement is missing',
            409,
            'JALAYEE_STOCK_MOVEMENT_MISSING'
          );
        }

        await acquireMaterialStockGuards(req.kilnId, [lastMovement.rawMaterialId], session);
        await createWithAudit(
          RawMaterialMovement,
          {
            entryDate: getTodayIST(),
            rawMaterialId: lastMovement.rawMaterialId,
            movementType: 'reversal',
            quantityMilli: Math.abs(lastMovement.quantityMilli),
            originalQuantityMilli: Math.abs(lastMovement.originalQuantityMilli),
            originalUnit: lastMovement.originalUnit,
            gherId: current.gherId,
            refType: 'jalayee_reversal',
            refId: current._id,
            refRevision: nextRevision,
            reason: 'Jalayee entry deleted',
            createdBy: req.user._id,
          },
          { kilnId: req.kilnId, actorId: req.user._id, entity: 'RawMaterialMovement' },
          session
        );
      }

      return softDeleteWithAudit(
        JalayeeEntry,
        { _id: req.params.id },
        { kilnId: req.kilnId, actorId: req.user._id, entity: 'JalayeeEntry' },
        session
      );
    });
    if (!deleted) throw new AppError('Jalayee entry not found', 404, 'NOT_FOUND');
    return res.json({ success: true, data: { deleted: true } });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
