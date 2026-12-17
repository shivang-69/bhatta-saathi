const express = require('express');
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const { Kiln } = require('../models/Kiln');
const { RawMaterial } = require('../models/RawMaterial');
const { RawMaterialMovement } = require('../models/RawMaterialMovement');
const { FuelType } = require('../models/FuelType');
const { validateAllFuelInventoryMappings } = require('../services/fuelInventory.service');
const { isWeightUnit, parseDecimalToMilli } = require('../utils/unitConversion');
const { authenticate } = require('../middleware/auth');
const { scopeToKiln } = require('../middleware/tenantScope');
const { requireRole } = require('../middleware/roles');
const { validate } = require('../middleware/validate');
const { createWithAudit, updateWithAudit } = require('../services/audit.service');
const { runAtomic } = require('../services/ledger.service');
const {
  createRawMaterialSchema,
  updateRawMaterialSchema,
} = require('../validators/rawMaterial.validator');

const router = express.Router();

router.use(authenticate, scopeToKiln);

function formatMaterial(doc, role) {
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  obj.id = String(obj._id);
  if (role === 'munshi') {
    delete obj.unitConversions;
  }
  return obj;
}

function validateMaterialConfig({ baseUnit, unitConversions = [] }) {
  if (isWeightUnit(baseUnit) && baseUnit !== 'kg') {
    throw new AppError(
      'Weight-based materials must use kg as the canonical baseUnit',
      400,
      'CANONICAL_WEIGHT_BASE_UNIT_REQUIRED'
    );
  }
  const seen = new Set();
  for (const r of unitConversions) {
    if (r.fromUnit === baseUnit) {
      throw new AppError('Conversion fromUnit cannot equal baseUnit', 400, 'INVALID_UNIT_CONVERSION');
    }
    if (baseUnit === 'kg' && isWeightUnit(r.fromUnit)) {
      throw new AppError(
        'Cannot override built-in metric conversions (kg/quintal/tonne)',
        400,
        'INVALID_UNIT_CONVERSION'
      );
    }
    if (seen.has(r.fromUnit)) {
      throw new AppError(`Duplicate conversion rule for ${r.fromUnit}`, 400, 'INVALID_UNIT_CONVERSION');
    }
    seen.add(r.fromUnit);
  }
}

router.get('/', async (req, res, next) => {
  try {
    const { category, isActive } = req.query;
    const filter = { kilnId: req.kilnId };
    if (req.role === 'munshi') {
      filter.isActive = true;
    } else if (isActive !== undefined) {
      filter.isActive = isActive === 'true';
    }
    if (category) filter.category = String(category);

    const materials = await RawMaterial.find(filter)
      .sort({ category: 1, nameEn: 1 })
      .lean();

    return res.json({
      success: true,
      data: {
        materials: materials.map((m) => formatMaterial(m, req.role)),
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/', requireRole('owner', 'accountant'), validate(createRawMaterialSchema), async (req, res, next) => {
  try {
    const {
      nameHi,
      nameEn,
      category,
      baseUnit,
      fuelTypeId = null,
      unitConversions = [],
      reorderLevel,
    } = req.body;

    validateMaterialConfig({ baseUnit, unitConversions });

    let resolvedFuelTypeId = null;
    if (fuelTypeId) {
      if (!mongoose.Types.ObjectId.isValid(fuelTypeId)) {
        throw new AppError('Invalid fuelTypeId', 400, 'INVALID_ID');
      }
      const ft = await FuelType.findOne({ _id: fuelTypeId, kilnId: req.kilnId, isActive: true });
      if (!ft) throw new AppError('Active fuel type not found', 400, 'INVALID_FUEL_TYPE');
      resolvedFuelTypeId = ft._id;
    }

    const reorderLevelMilli =
      reorderLevel === null || reorderLevel === undefined
        ? null
        : parseDecimalToMilli(reorderLevel, { allowNegative: false, allowZero: true });

    const material = await runAtomic((session) =>
      createWithAudit(
        RawMaterial,
        {
          nameHi,
          nameEn,
          category,
          baseUnit,
          fuelTypeId: resolvedFuelTypeId,
          unitConversions,
          reorderLevelMilli,
          isActive: true,
        },
        { kilnId: req.kilnId, actorId: req.user._id, entity: 'RawMaterial' },
        session
      )
    );

    return res.status(201).json({
      success: true,
      data: { material: formatMaterial(material, req.role) },
    });
  } catch (err) {
    return next(err);
  }
});

router.patch('/:id', requireRole('owner', 'accountant'), validate(updateRawMaterialSchema), async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw new AppError('Invalid material ID', 400, 'INVALID_ID');
    }

    const existing = await RawMaterial.findOne({ _id: req.params.id, kilnId: req.kilnId });
    if (!existing) throw new AppError('Raw material not found', 404, 'NOT_FOUND');

    const updates = { ...req.body };

    if (updates.baseUnit !== undefined && updates.baseUnit !== existing.baseUnit) {
      const hasMovements = await RawMaterialMovement.exists({
        kilnId: req.kilnId,
        rawMaterialId: existing._id,
      });
      if (hasMovements) {
        throw new AppError(
          'Cannot change baseUnit after stock movements exist',
          409,
          'BASE_UNIT_LOCKED'
        );
      }
    }

    const nextBaseUnit = updates.baseUnit ?? existing.baseUnit;
    const nextConversions = updates.unitConversions ?? existing.unitConversions ?? [];
    validateMaterialConfig({ baseUnit: nextBaseUnit, unitConversions: nextConversions });

    if (updates.fuelTypeId !== undefined) {
      if (updates.fuelTypeId === null) {
        updates.fuelTypeId = null;
      } else {
        if (!mongoose.Types.ObjectId.isValid(updates.fuelTypeId)) {
          throw new AppError('Invalid fuelTypeId', 400, 'INVALID_ID');
        }
        const ft = await FuelType.findOne({
          _id: updates.fuelTypeId,
          kilnId: req.kilnId,
          isActive: true,
        });
        if (!ft) throw new AppError('Active fuel type not found', 400, 'INVALID_FUEL_TYPE');
        updates.fuelTypeId = ft._id;
      }
    }

    if ('reorderLevel' in updates) {
      updates.reorderLevelMilli =
        updates.reorderLevel === null || updates.reorderLevel === undefined
          ? null
          : parseDecimalToMilli(updates.reorderLevel, { allowNegative: false, allowZero: true });
      delete updates.reorderLevel;
    }

    const kiln = await Kiln.findById(req.kilnId).select('settings.autoDeductJalayeeFuel').lean();
    if (kiln?.settings?.autoDeductJalayeeFuel) {
      await validateAllFuelInventoryMappings(req.kilnId, {
        overrideMaterial: { ...existing.toObject(), ...updates },
      });
    }

    const updated = await runAtomic((session) =>
      updateWithAudit(
        RawMaterial,
        existing._id,
        updates,
        { kilnId: req.kilnId, actorId: req.user._id, entity: 'RawMaterial' },
        session
      )
    );

    return res.json({
      success: true,
      data: { material: formatMaterial(updated, req.role) },
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
