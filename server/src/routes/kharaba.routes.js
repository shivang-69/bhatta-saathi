const express = require('express');
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const { Kiln } = require('../models/Kiln');
const { Gher } = require('../models/Gher');
const { ProductItem } = require('../models/ProductItem');
const { KharabaEntry } = require('../models/KharabaEntry');
const { authenticate } = require('../middleware/auth');
const { scopeToKiln } = require('../middleware/tenantScope');
const { requireRole } = require('../middleware/roles');
const { validate } = require('../middleware/validate');
const { createWithAudit, updateWithAudit, softDeleteWithAudit } = require('../services/audit.service');
const { getTodayIST, runAtomic, validateEntryDateForRole } = require('../services/ledger.service');
const { hashRequestPayload } = require('../utils/idempotency');
const {
  createKharabaSchema,
  updateKharabaSchema,
} = require('../validators/nikashiKharaba.validator');

const router = express.Router();

router.use(authenticate, scopeToKiln);

function diffDays(later, earlier) {
  return Math.round((Date.parse(`${later}T00:00:00Z`) - Date.parse(`${earlier}T00:00:00Z`)) / 86400000);
}

function validateDate(entryDate, staleEntryDays = 30) {
  const today = getTodayIST();
  if (entryDate > today) {
    throw new AppError('Future entryDate is not allowed', 400, 'FUTURE_DATE_NOT_ALLOWED');
  }
  const ageDays = diffDays(today, entryDate);
  if (ageDays > staleEntryDays) {
    return { code: 'STALE_ENTRY_DATE', entryDate, ageDays, staleEntryDays };
  }
  return null;
}

router.get('/today-summary', async (req, res, next) => {
  try {
    const today = getTodayIST();
    const agg = await KharabaEntry.aggregate([
      {
        $match: {
          kilnId: new mongoose.Types.ObjectId(req.kilnId),
          entryDate: today,
        },
      },
      {
        $group: {
          _id: null,
          totalBricks: { $sum: '$quantity' },
          entryCount: { $sum: 1 },
        },
      },
    ]);
    const row = agg[0] || { totalBricks: 0, entryCount: 0 };
    return res.json({
      success: true,
      data: {
        entryDate: today,
        totalBricks: row.totalBricks,
        entryCount: row.entryCount,
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/', async (req, res, next) => {
  try {
    const { fromDate, toDate, date, stage, reason, productItemId, page = '1', limit = '50' } = req.query;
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
      if (stage) filter.stage = String(stage);
      if (reason) filter.reason = String(reason);
      if (productItemId && mongoose.Types.ObjectId.isValid(String(productItemId))) {
        filter.productItemId = String(productItemId);
      }
    }

    const pageNum = Math.max(1, parseInt(String(page), 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(String(limit), 10) || 50));
    const skip = (pageNum - 1) * limitNum;

    const [total, docs] = await Promise.all([
      KharabaEntry.countDocuments(filter),
      KharabaEntry.find(filter)
        .populate({ path: 'productItemId', select: 'nameHi nameEn', match: { kilnId: req.kilnId } })
        .populate({ path: 'gherId', select: 'name', match: { kilnId: req.kilnId } })
        .sort({ entryDate: -1, createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),
    ]);

    return res.json({
      success: true,
      data: {
        entries: docs.map((d) => ({ ...d, id: String(d._id) })),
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

router.post('/', validate(createKharabaSchema), async (req, res, next) => {
  try {
    const { stage, reason, productItemId, quantity, gherId = null, note, clientRequestId } = req.body;
    const entryDate = req.body.entryDate || getTodayIST();

    if (
      !mongoose.Types.ObjectId.isValid(productItemId) ||
      (gherId && !mongoose.Types.ObjectId.isValid(gherId))
    ) {
      throw new AppError('Invalid product item or gher ID', 400, 'INVALID_ID');
    }

    const kiln = await Kiln.findById(req.kilnId).select('settings').lean();
    const maxQty = kiln?.settings?.maxKharabaQuantityPerEntry ?? 100000;
    if (quantity > maxQty) {
      throw new AppError(`Quantity exceeds max (${maxQty})`, 400, 'MAX_QUANTITY_EXCEEDED');
    }

    const warnings = [];
    const staleWarning = validateEntryDateForRole(entryDate, req.role, kiln?.settings?.staleEntryDays ?? 30);
    if (staleWarning) warnings.push(staleWarning);

    const [item, gher] = await Promise.all([
      ProductItem.findOne({ _id: productItemId, kilnId: req.kilnId, isActive: true }),
      gherId ? Gher.findOne({ _id: gherId, kilnId: req.kilnId, isActive: true }) : null,
    ]);
    if (!item) throw new AppError('Active product item not found', 400, 'INVALID_PRODUCT_ITEM');
    if (gherId && !gher) throw new AppError('Active gher not found', 400, 'INVALID_GHER');

    const requestHash = clientRequestId
      ? hashRequestPayload({
          entryDate,
          stage,
          reason,
          productItemId: String(productItemId),
          quantity,
          gherId: gherId ? String(gherId) : null,
        })
      : undefined;

    if (clientRequestId) {
      const existing = await KharabaEntry.findOne({ kilnId: req.kilnId, clientRequestId });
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
          data: { entry: { ...existing.toObject(), id: String(existing._id) }, idempotentReplay: true },
        });
      }
    }

    const entry = await runAtomic((session) =>
      createWithAudit(
        KharabaEntry,
        {
          entryDate,
          stage,
          reason,
          productItemId: item._id,
          quantity,
          gherId: gher ? gher._id : null,
          note: note || '',
          clientRequestId,
          clientRequestHash: requestHash,
          createdBy: req.user._id,
        },
        { kilnId: req.kilnId, actorId: req.user._id, entity: 'KharabaEntry' },
        session
      )
    );

    return res.status(201).json({
      success: true,
      data: {
        entry: { ...entry.toObject(), id: String(entry._id) },
        warnings,
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.patch(
  '/:id',
  requireRole('owner', 'accountant'),
  validate(updateKharabaSchema),
  async (req, res, next) => {
    try {
      if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        throw new AppError('Invalid kharaba ID', 400, 'INVALID_ID');
      }
      const kiln = await Kiln.findById(req.kilnId).select('settings').lean();
      const maxQty = kiln?.settings?.maxKharabaQuantityPerEntry ?? 100000;
      if (req.body.quantity !== undefined && req.body.quantity > maxQty) {
        throw new AppError(`Quantity exceeds max (${maxQty})`, 400, 'MAX_QUANTITY_EXCEEDED');
      }
      if (req.body.entryDate) {
        validateDate(req.body.entryDate, kiln?.settings?.staleEntryDays ?? 30);
      }
      if (req.body.productItemId) {
        const item = await ProductItem.findOne({
          _id: req.body.productItemId,
          kilnId: req.kilnId,
          isActive: true,
        });
        if (!item) throw new AppError('Active product item not found', 400, 'INVALID_PRODUCT_ITEM');
      }
      if (req.body.gherId) {
        const gher = await Gher.findOne({
          _id: req.body.gherId,
          kilnId: req.kilnId,
          isActive: true,
        });
        if (!gher) throw new AppError('Active gher not found', 400, 'INVALID_GHER');
      }

      const updated = await runAtomic((session) =>
        updateWithAudit(
          KharabaEntry,
          { _id: req.params.id },
          req.body,
          { kilnId: req.kilnId, actorId: req.user._id, entity: 'KharabaEntry' },
          session
        )
      );
      if (!updated) throw new AppError('Kharaba entry not found', 404, 'NOT_FOUND');

      return res.json({
        success: true,
        data: { entry: { ...updated.toObject(), id: String(updated._id) } },
      });
    } catch (err) {
      return next(err);
    }
  }
);

router.delete('/:id', requireRole('owner', 'accountant'), async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw new AppError('Invalid kharaba ID', 400, 'INVALID_ID');
    }
    const deleted = await runAtomic((session) =>
      softDeleteWithAudit(
        KharabaEntry,
        { _id: req.params.id },
        { kilnId: req.kilnId, actorId: req.user._id, entity: 'KharabaEntry' },
        session
      )
    );
    if (!deleted) throw new AppError('Kharaba entry not found', 404, 'NOT_FOUND');
    return res.json({ success: true, data: { deleted: true } });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
