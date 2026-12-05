const express = require('express');
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const { Kiln } = require('../models/Kiln');
const { MittiSource } = require('../models/MittiSource');
const { MittiEntry } = require('../models/MittiEntry');
const { authenticate } = require('../middleware/auth');
const { scopeToKiln } = require('../middleware/tenantScope');
const { requireRole } = require('../middleware/roles');
const { validate } = require('../middleware/validate');
const { createWithAudit, updateWithAudit, softDeleteWithAudit } = require('../services/audit.service');
const { getTodayIST, runAtomic, validateEntryDateForRole } = require('../services/ledger.service');
const { hashRequestPayload } = require('../utils/idempotency');
const {
  parseQuantityToMilli,
  createMittiEntrySchema,
  updateMittiEntrySchema,
} = require('../validators/kachiMitti.validator');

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

function formatMittiForRole(doc, role) {
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  obj.id = String(obj._id);
  if (role === 'munshi') {
    delete obj.costPaise;
  }
  return obj;
}

router.get('/', async (req, res, next) => {
  try {
    const { fromDate, toDate, date, mittiSourceId, materialType, page = '1', limit = '50' } = req.query;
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
      if (mittiSourceId && mongoose.Types.ObjectId.isValid(String(mittiSourceId))) {
        filter.mittiSourceId = String(mittiSourceId);
      }
      if (materialType) filter.materialType = String(materialType);
    }

    const pageNum = Math.max(1, parseInt(String(page), 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(String(limit), 10) || 50));
    const skip = (pageNum - 1) * limitNum;
    const selectFields = req.role === 'munshi' ? '-costPaise' : '';

    const [total, docs] = await Promise.all([
      MittiEntry.countDocuments(filter),
      MittiEntry.find(filter)
        .select(selectFields)
        .populate({ path: 'mittiSourceId', select: 'name', match: { kilnId: req.kilnId } })
        .sort({ entryDate: -1, createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),
    ]);

    return res.json({
      success: true,
      data: {
        entries: docs.map((d) => formatMittiForRole(d, req.role)),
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

router.post('/', validate(createMittiEntrySchema), async (req, res, next) => {
  try {
    if (req.role === 'munshi' && req.body.costPaise !== undefined) {
      throw new AppError('Munshi cannot set costPaise', 403, 'FORBIDDEN_COST_FIELD');
    }

    const { mittiSourceId, materialType, quantity, unit, costPaise, note, clientRequestId } = req.body;
    const entryDate = req.body.entryDate || getTodayIST();

    if (!mongoose.Types.ObjectId.isValid(mittiSourceId)) {
      throw new AppError('Invalid mittiSourceId', 400, 'INVALID_ID');
    }

    const kiln = await Kiln.findById(req.kilnId).select('settings.staleEntryDays').lean();
    const warnings = [];
    const staleWarning = validateEntryDateForRole(entryDate, req.role, kiln?.settings?.staleEntryDays ?? 30);
    if (staleWarning) warnings.push(staleWarning);

    const source = await MittiSource.findOne({
      _id: mittiSourceId,
      kilnId: req.kilnId,
      isActive: true,
    });
    if (!source) {
      throw new AppError('Active mitti source not found', 400, 'INVALID_SOURCE');
    }

    const quantityMilli = parseQuantityToMilli(quantity);
    const hashInput = {
      mittiSourceId: String(mittiSourceId),
      entryDate,
      materialType,
      quantityMilli,
      unit,
    };
    if (costPaise !== undefined) hashInput.costPaise = costPaise;
    const requestHash = clientRequestId ? hashRequestPayload(hashInput) : undefined;

    if (clientRequestId) {
      const existing = await MittiEntry.findOne({ kilnId: req.kilnId, clientRequestId });
      if (existing) {
        if (existing.clientRequestHash && existing.clientRequestHash !== requestHash) {
          throw new AppError('Idempotency key reused with a different payload', 409, 'IDEMPOTENCY_KEY_REUSED');
        }
        return res.status(200).json({
          success: true,
          data: { entry: formatMittiForRole(existing, req.role), idempotentReplay: true },
        });
      }
    }

    const entry = await runAtomic((session) =>
      createWithAudit(
        MittiEntry,
        {
          entryDate,
          mittiSourceId: source._id,
          materialType,
          quantityMilli,
          unit,
          costPaise: req.role === 'munshi' ? null : costPaise ?? null,
          note: note || '',
          clientRequestId,
          clientRequestHash: requestHash,
          createdBy: req.user._id,
        },
        { kilnId: req.kilnId, actorId: req.user._id, entity: 'MittiEntry' },
        session
      )
    );

    return res.status(201).json({
      success: true,
      data: {
        entry: formatMittiForRole(entry, req.role),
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
  validate(updateMittiEntrySchema),
  async (req, res, next) => {
    try {
      if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        throw new AppError('Invalid mitti entry ID', 400, 'INVALID_ID');
      }
      const updates = { ...req.body };
      if (updates.entryDate) {
        const kiln = await Kiln.findById(req.kilnId).select('settings.staleEntryDays').lean();
        validateDate(updates.entryDate, kiln?.settings?.staleEntryDays ?? 30);
      }
      if (updates.mittiSourceId) {
        if (!mongoose.Types.ObjectId.isValid(updates.mittiSourceId)) {
          throw new AppError('Invalid mittiSourceId', 400, 'INVALID_ID');
        }
        const source = await MittiSource.findOne({
          _id: updates.mittiSourceId,
          kilnId: req.kilnId,
          isActive: true,
        });
        if (!source) throw new AppError('Active mitti source not found', 400, 'INVALID_SOURCE');
      }
      if (updates.quantity !== undefined) {
        updates.quantityMilli = parseQuantityToMilli(updates.quantity);
        delete updates.quantity;
      }

      const updated = await runAtomic((session) =>
        updateWithAudit(
          MittiEntry,
          { _id: req.params.id },
          updates,
          { kilnId: req.kilnId, actorId: req.user._id, entity: 'MittiEntry' },
          session
        )
      );
      if (!updated) throw new AppError('Mitti entry not found', 404, 'NOT_FOUND');

      return res.json({
        success: true,
        data: { entry: formatMittiForRole(updated, req.role) },
      });
    } catch (err) {
      return next(err);
    }
  }
);

router.delete('/:id', requireRole('owner', 'accountant'), async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw new AppError('Invalid mitti entry ID', 400, 'INVALID_ID');
    }
    const deleted = await runAtomic((session) =>
      softDeleteWithAudit(
        MittiEntry,
        { _id: req.params.id },
        { kilnId: req.kilnId, actorId: req.user._id, entity: 'MittiEntry' },
        session
      )
    );
    if (!deleted) throw new AppError('Mitti entry not found', 404, 'NOT_FOUND');
    return res.json({ success: true, data: { deleted: true } });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
