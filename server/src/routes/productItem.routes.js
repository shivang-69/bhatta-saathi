const express = require('express');
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const { ProductItem } = require('../models/ProductItem');
const { authenticate } = require('../middleware/auth');
const { scopeToKiln } = require('../middleware/tenantScope');
const { requireRole } = require('../middleware/roles');
const { validate } = require('../middleware/validate');
const { createWithAudit, updateWithAudit, softDeleteWithAudit } = require('../services/audit.service');
const { createProductItemSchema, updateProductItemSchema } = require('../validators/pather.validator');

const router = express.Router();

router.use(authenticate, scopeToKiln);

router.get('/', async (req, res, next) => {
  try {
    const filter = { kilnId: req.kilnId };
    if (req.query.isActive === 'true') filter.isActive = true;
    if (req.query.isActive === 'false') filter.isActive = false;

    const items = await ProductItem.find(filter).sort({ createdAt: 1 }).lean();
    return res.json({
      success: true,
      data: {
        items: items.map((i) => ({ ...i, id: String(i._id) })),
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.post(
  '/',
  requireRole('owner', 'accountant'),
  validate(createProductItemSchema),
  async (req, res, next) => {
    try {
      const item = await createWithAudit(
        ProductItem,
        { ...req.body, unit: 'brick' },
        { kilnId: req.kilnId, actorId: req.user._id, entity: 'ProductItem' }
      );
      return res.status(201).json({
        success: true,
        data: { item: { ...item.toObject(), id: String(item._id) } },
      });
    } catch (err) {
      return next(err);
    }
  }
);

router.patch(
  '/:id',
  requireRole('owner', 'accountant'),
  validate(updateProductItemSchema),
  async (req, res, next) => {
    try {
      if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        throw new AppError('Invalid product item ID', 400, 'INVALID_ID');
      }
      const updated = await updateWithAudit(
        ProductItem,
        { _id: req.params.id },
        req.body,
        { kilnId: req.kilnId, actorId: req.user._id, entity: 'ProductItem' }
      );
      if (!updated) {
        throw new AppError('Product item not found', 404, 'NOT_FOUND');
      }
      return res.json({
        success: true,
        data: { item: { ...updated.toObject(), id: String(updated._id) } },
      });
    } catch (err) {
      return next(err);
    }
  }
);

router.delete('/:id', requireRole('owner', 'accountant'), async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw new AppError('Invalid product item ID', 400, 'INVALID_ID');
    }
    const deleted = await softDeleteWithAudit(
      ProductItem,
      { _id: req.params.id },
      { kilnId: req.kilnId, actorId: req.user._id, entity: 'ProductItem' }
    );
    if (!deleted) {
      throw new AppError('Product item not found', 404, 'NOT_FOUND');
    }
    return res.json({ success: true, data: { deleted: true } });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
