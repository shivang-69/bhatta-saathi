const express = require('express');
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const { FuelType, seedDefaultFuelTypes } = require('../models/FuelType');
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
