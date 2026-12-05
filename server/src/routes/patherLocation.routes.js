const express = require('express');
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const { PatherLocation } = require('../models/PatherLocation');
const { authenticate } = require('../middleware/auth');
const { scopeToKiln } = require('../middleware/tenantScope');
const { requireRole } = require('../middleware/roles');
const { validate } = require('../middleware/validate');
const { createWithAudit, updateWithAudit, softDeleteWithAudit } = require('../services/audit.service');
const {
  createPatherLocationSchema,
  updatePatherLocationSchema,
} = require('../validators/pather.validator');

const router = express.Router();

router.use(authenticate, scopeToKiln);

router.get('/', async (req, res, next) => {
  try {
    const filter = { kilnId: req.kilnId };
    if (req.query.isActive === 'true') filter.isActive = true;
    if (req.query.isActive === 'false') filter.isActive = false;

    const locations = await PatherLocation.find(filter).sort({ name: 1 }).lean();
    return res.json({
      success: true,
      data: {
        locations: locations.map((l) => ({ ...l, id: String(l._id) })),
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.post(
  '/',
  requireRole('owner', 'accountant'),
  validate(createPatherLocationSchema),
  async (req, res, next) => {
    try {
      const location = await createWithAudit(
        PatherLocation,
        req.body,
        { kilnId: req.kilnId, actorId: req.user._id, entity: 'PatherLocation' }
      );
      return res.status(201).json({
        success: true,
        data: { location: { ...location.toObject(), id: String(location._id) } },
      });
    } catch (err) {
      return next(err);
    }
  }
);

router.patch(
  '/:id',
  requireRole('owner', 'accountant'),
  validate(updatePatherLocationSchema),
  async (req, res, next) => {
    try {
      if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        throw new AppError('Invalid location ID', 400, 'INVALID_ID');
      }
      const updated = await updateWithAudit(
        PatherLocation,
        { _id: req.params.id },
        req.body,
        { kilnId: req.kilnId, actorId: req.user._id, entity: 'PatherLocation' }
      );
      if (!updated) {
        throw new AppError('Pather location not found', 404, 'NOT_FOUND');
      }
      return res.json({
        success: true,
        data: { location: { ...updated.toObject(), id: String(updated._id) } },
      });
    } catch (err) {
      return next(err);
    }
  }
);

router.delete('/:id', requireRole('owner', 'accountant'), async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw new AppError('Invalid location ID', 400, 'INVALID_ID');
    }
    const deleted = await softDeleteWithAudit(
      PatherLocation,
      { _id: req.params.id },
      { kilnId: req.kilnId, actorId: req.user._id, entity: 'PatherLocation' }
    );
    if (!deleted) {
      throw new AppError('Pather location not found', 404, 'NOT_FOUND');
    }
    return res.json({ success: true, data: { deleted: true } });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
