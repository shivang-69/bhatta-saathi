const express = require('express');
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const { Gher } = require('../models/Gher');
const { authenticate } = require('../middleware/auth');
const { scopeToKiln } = require('../middleware/tenantScope');
const { requireRole } = require('../middleware/roles');
const { validate } = require('../middleware/validate');
const { createWithAudit, updateWithAudit, softDeleteWithAudit } = require('../services/audit.service');
const { createMasterSchema, updateMasterSchema } = require('../validators/kachiMitti.validator');

const router = express.Router();

router.use(authenticate, scopeToKiln);

router.get('/', async (req, res, next) => {
  try {
    const filter = { kilnId: req.kilnId };
    if (req.query.isActive === 'true') filter.isActive = true;
    if (req.query.isActive === 'false') filter.isActive = false;

    const ghers = await Gher.find(filter).sort({ name: 1 }).lean();
    return res.json({
      success: true,
      data: { ghers: ghers.map((g) => ({ ...g, id: String(g._id) })) },
    });
  } catch (err) {
    return next(err);
  }
});

router.post(
  '/',
  requireRole('owner', 'accountant'),
  validate(createMasterSchema),
  async (req, res, next) => {
    try {
      const gher = await createWithAudit(
        Gher,
        req.body,
        { kilnId: req.kilnId, actorId: req.user._id, entity: 'Gher' }
      );
      return res.status(201).json({
        success: true,
        data: { gher: { ...gher.toObject(), id: String(gher._id) } },
      });
    } catch (err) {
      return next(err);
    }
  }
);

router.patch(
  '/:id',
  requireRole('owner', 'accountant'),
  validate(updateMasterSchema),
  async (req, res, next) => {
    try {
      if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        throw new AppError('Invalid gher ID', 400, 'INVALID_ID');
      }
      const updated = await updateWithAudit(
        Gher,
        { _id: req.params.id },
        req.body,
        { kilnId: req.kilnId, actorId: req.user._id, entity: 'Gher' }
      );
      if (!updated) throw new AppError('Gher not found', 404, 'NOT_FOUND');
      return res.json({
        success: true,
        data: { gher: { ...updated.toObject(), id: String(updated._id) } },
      });
    } catch (err) {
      return next(err);
    }
  }
);

router.delete('/:id', requireRole('owner', 'accountant'), async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw new AppError('Invalid gher ID', 400, 'INVALID_ID');
    }
    const deleted = await softDeleteWithAudit(
      Gher,
      { _id: req.params.id },
      { kilnId: req.kilnId, actorId: req.user._id, entity: 'Gher' }
    );
    if (!deleted) throw new AppError('Gher not found', 404, 'NOT_FOUND');
    return res.json({ success: true, data: { deleted: true } });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
