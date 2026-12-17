const express = require('express');
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const { Kiln } = require('../models/Kiln');
const { FuelType, seedDefaultFuelTypes } = require('../models/FuelType');
const { validateAllFuelInventoryMappings } = require('../services/fuelInventory.service');
const { authenticate } = require('../middleware/auth');
const { scopeToKiln } = require('../middleware/tenantScope');
const { requireRole } = require('../middleware/roles');
const { validate } = require('../middleware/validate');
const { createWithAudit, updateWithAudit, softDeleteWithAudit } = require('../services/audit.service');
const { createFuelTypeSchema, updateFuelTypeSchema } = require('../validators/jalayee.validator');

const router = express.Router();

router.use(authenticate, scopeToKiln);

router.get('/', async (req, res, next) => {
  try {
    const filter = { kilnId: req.kilnId };
    if (req.query.isActive === 'true') filter.isActive = true;
    if (req.query.isActive === 'false') filter.isActive = false;

    const fuelTypes = await FuelType.find(filter).sort({ createdAt: 1 }).lean();
    return res.json({
      success: true,
      data: { fuelTypes: fuelTypes.map((f) => ({ ...f, id: String(f._id) })) },
    });
  } catch (err) {
    return next(err);
  }
});

// One-time idempotent seed path for existing kilns (owner-only, not on read)
router.post('/seed', requireRole('owner'), async (req, res, next) => {
  try {
    const kiln = await Kiln.findById(req.kilnId).select('settings.autoDeductJalayeeFuel').lean();
    if (kiln?.settings?.autoDeductJalayeeFuel) {
      throw new AppError(
        'Cannot seed unmapped fuel types while autoDeductJalayeeFuel is enabled',
        400,
        'FUEL_INVENTORY_MAPPING_INCOMPLETE'
      );
    }
    const result = await seedDefaultFuelTypes(req.kilnId);
    const fuelTypes = await FuelType.find({ kilnId: req.kilnId }).sort({ createdAt: 1 }).lean();
    return res.status(result.alreadySeeded ? 200 : 201).json({
      success: true,
      data: {
        ...result,
        fuelTypes: fuelTypes.map((f) => ({ ...f, id: String(f._id) })),
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.post(
  '/',
  requireRole('owner', 'accountant'),
  validate(createFuelTypeSchema),
  async (req, res, next) => {
    try {
      const kiln = await Kiln.findById(req.kilnId).select('settings.autoDeductJalayeeFuel').lean();
      if (kiln?.settings?.autoDeductJalayeeFuel) {
        throw new AppError(
          'Create and map a RawMaterial to this fuel type or disable autoDeductJalayeeFuel first',
          400,
          'FUEL_INVENTORY_MAPPING_INCOMPLETE'
        );
      }
      const fuelType = await createWithAudit(
        FuelType,
        req.body,
        { kilnId: req.kilnId, actorId: req.user._id, entity: 'FuelType' }
      );
      return res.status(201).json({
        success: true,
        data: { fuelType: { ...fuelType.toObject(), id: String(fuelType._id) } },
      });
    } catch (err) {
      return next(err);
    }
  }
);

router.patch(
  '/:id',
  requireRole('owner', 'accountant'),
  validate(updateFuelTypeSchema),
  async (req, res, next) => {
    try {
      if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        throw new AppError('Invalid fuel type ID', 400, 'INVALID_ID');
      }
      const existing = await FuelType.findOne({ _id: req.params.id, kilnId: req.kilnId }).lean();
      if (!existing) throw new AppError('Fuel type not found', 404, 'NOT_FOUND');

      const kiln = await Kiln.findById(req.kilnId).select('settings.autoDeductJalayeeFuel').lean();
      if (kiln?.settings?.autoDeductJalayeeFuel) {
        await validateAllFuelInventoryMappings(req.kilnId, {
          overrideFuelType: { ...existing, ...req.body },
        });
      }
      const updated = await updateWithAudit(
        FuelType,
        { _id: req.params.id },
        req.body,
        { kilnId: req.kilnId, actorId: req.user._id, entity: 'FuelType' }
      );
      if (!updated) throw new AppError('Fuel type not found', 404, 'NOT_FOUND');
      return res.json({
        success: true,
        data: { fuelType: { ...updated.toObject(), id: String(updated._id) } },
      });
    } catch (err) {
      return next(err);
    }
  }
);

router.delete('/:id', requireRole('owner', 'accountant'), async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw new AppError('Invalid fuel type ID', 400, 'INVALID_ID');
    }
    const kiln = await Kiln.findById(req.kilnId).select('settings.autoDeductJalayeeFuel').lean();
    if (kiln?.settings?.autoDeductJalayeeFuel) {
      const existing = await FuelType.findOne({ _id: req.params.id, kilnId: req.kilnId }).lean();
      if (existing?.isActive) {
        throw new AppError(
          'Cannot delete an active fuel type while autoDeductJalayeeFuel is enabled',
          400,
          'FUEL_INVENTORY_MAPPING_INCOMPLETE'
        );
      }
    }
    const deleted = await softDeleteWithAudit(
      FuelType,
      { _id: req.params.id },
      { kilnId: req.kilnId, actorId: req.user._id, entity: 'FuelType' }
    );
    if (!deleted) throw new AppError('Fuel type not found', 404, 'NOT_FOUND');
    return res.json({ success: true, data: { deleted: true } });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
