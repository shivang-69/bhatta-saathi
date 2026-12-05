const express = require('express');
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const { Kiln } = require('../models/Kiln');
const { Party } = require('../models/Party');
const { ProductItem } = require('../models/ProductItem');
const { Chakka } = require('../models/Chakka');
const { Sale } = require('../models/Sale');
const { authenticate } = require('../middleware/auth');
const { scopeToKiln } = require('../middleware/tenantScope');
const { requireRole } = require('../middleware/roles');
const { validate } = require('../middleware/validate');
const { getTodayIST } = require('../services/ledger.service');
const { hashRequestPayload } = require('../utils/idempotency');
const {
  postSaleAtomic,
  updateSaleAtomic,
  deleteSaleAtomic,
} = require('../services/partyLedger.service');
const { createSaleSchema, updateSaleSchema } = require('../validators/partySales.validator');

const router = express.Router();

router.use(authenticate, scopeToKiln, requireRole('owner', 'accountant'));

function diffDays(later, earlier) {
  return Math.round((Date.parse(`${later}T00:00:00Z`) - Date.parse(`${earlier}T00:00:00Z`)) / 86400000);
}

function validateSaleDate(entryDate, staleDays = 30) {
  const today = getTodayIST();
  if (entryDate > today) {
    throw new AppError('Future entryDate is not allowed', 400, 'FUTURE_DATE_NOT_ALLOWED');
  }
  const ageDays = diffDays(today, entryDate);
  if (ageDays > staleDays) {
    return { code: 'STALE_ENTRY_DATE', entryDate, ageDays, staleEntryDays: staleDays };
  }
  return null;
}

function formatSale(doc) {
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  return {
    ...obj,
    id: String(obj._id),
    lines: (obj.lines || []).map((l) => ({ ...l, id: String(l._id) })),
  };
}

async function validateSaleRefs(kilnId, partyId, lines) {
  if (!mongoose.Types.ObjectId.isValid(partyId)) {
    throw new AppError('Invalid partyId', 400, 'INVALID_ID');
  }
  const party = await Party.findOne({ _id: partyId, kilnId, isActive: true });
  if (!party) throw new AppError('Active party not found', 400, 'INVALID_PARTY');

  const itemIds = [...new Set(lines.map((l) => String(l.productItemId)))];
  const chakkaIds = [...new Set(lines.map((l) => l.chakkaId).filter(Boolean).map(String))];

  for (const id of [...itemIds, ...chakkaIds]) {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid productItemId or chakkaId', 400, 'INVALID_ID');
    }
  }

  const [items, chakkas] = await Promise.all([
    ProductItem.find({ _id: { $in: itemIds }, kilnId, isActive: true }).lean(),
    chakkaIds.length > 0
      ? Chakka.find({ _id: { $in: chakkaIds }, kilnId, isActive: true }).lean()
      : [],
  ]);

  if (items.length !== itemIds.length) {
    throw new AppError('One or more active product items not found', 400, 'INVALID_PRODUCT_ITEM');
  }
  if (chakkas.length !== chakkaIds.length) {
    throw new AppError('One or more active chakkas not found', 400, 'INVALID_CHAKKA');
  }

  return party;
}

router.post('/', validate(createSaleSchema), async (req, res, next) => {
  try {
    const {
      partyId,
      vehicleNo = '',
      note = '',
      lines,
      discountPaise = 0,
      receivedNowPaise = 0,
      clientRequestId,
    } = req.body;
    const entryDate = req.body.entryDate || getTodayIST();

    const kiln = await Kiln.findById(req.kilnId).select('settings.staleEntryDays').lean();
    const staleWarn = validateSaleDate(entryDate, kiln?.settings?.staleEntryDays ?? 30);

    const hashInput = {
      entryDate,
      partyId: String(partyId),
      vehicleNo,
      note,
      lines: lines.map((l) => ({
        productItemId: String(l.productItemId),
        chakkaId: l.chakkaId ? String(l.chakkaId) : null,
        quantity: l.quantity,
        ratePerThousandPaise: l.ratePerThousandPaise,
      })),
      discountPaise,
      receivedNowPaise,
    };
    const requestHash = clientRequestId ? hashRequestPayload(hashInput) : undefined;

    if (clientRequestId) {
      const existing = await Sale.findOne({ kilnId: req.kilnId, clientRequestId });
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
          data: {
            sale: formatSale(existing),
            idempotentReplay: true,
          },
        });
      }
    }

    const party = await validateSaleRefs(req.kilnId, partyId, lines);

    const { sale, linkedPayment, txWarnings, stockWarnings, balancePaise } = await postSaleAtomic({
      kilnId: req.kilnId,
      actorId: req.user._id,
      role: req.role,
      party,
      entryDate,
      vehicleNo,
      note,
      linesInput: lines,
      discountPaise,
      receivedNowPaise,
      clientRequestId,
      requestHash,
    });

    const warnings = [...(staleWarn ? [staleWarn] : []), ...txWarnings];

    return res.status(201).json({
      success: true,
      data: {
        sale: formatSale(sale),
        linkedPayment: linkedPayment
          ? { ...linkedPayment.toObject(), id: String(linkedPayment._id) }
          : null,
        balancePaise,
        warnings,
        ...(stockWarnings.length > 0 ? { stockWarnings } : {}),
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/', async (req, res, next) => {
  try {
    const { from, to, partyId, productItemId, vehicleNo, page = 1, limit = 50 } = req.query;
    const filter = { kilnId: req.kilnId };
    if (from || to) {
      filter.entryDate = {};
      if (from) filter.entryDate.$gte = from;
      if (to) filter.entryDate.$lte = to;
    }
    if (partyId) {
      if (!mongoose.Types.ObjectId.isValid(partyId)) {
        throw new AppError('Invalid partyId', 400, 'INVALID_ID');
      }
      filter.partyId = partyId;
    }
    if (productItemId) {
      if (!mongoose.Types.ObjectId.isValid(productItemId)) {
        throw new AppError('Invalid productItemId', 400, 'INVALID_ID');
      }
      filter['lines.productItemId'] = productItemId;
    }
    if (vehicleNo && vehicleNo.trim()) {
      filter.vehicleNo = new RegExp(vehicleNo.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    }

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(200, Math.max(1, Number(limit) || 50));

    const [sales, total] = await Promise.all([
      Sale.find(filter)
        .populate('partyId', 'name isCashCustomer')
        .sort({ entryDate: -1, createdAt: -1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum)
        .lean(),
      Sale.countDocuments(filter),
    ]);

    return res.json({
      success: true,
      data: {
        sales: sales.map(formatSale),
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

router.get('/:id', async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw new AppError('Invalid sale ID', 400, 'INVALID_ID');
    }
    const sale = await Sale.findOne({ _id: req.params.id, kilnId: req.kilnId })
      .populate('partyId', 'name isCashCustomer')
      .lean();
    if (!sale) throw new AppError('Sale not found', 404, 'NOT_FOUND');
    return res.json({ success: true, data: { sale: formatSale(sale) } });
  } catch (err) {
    return next(err);
  }
});

router.patch('/:id', validate(updateSaleSchema), async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw new AppError('Invalid sale ID', 400, 'INVALID_ID');
    }
    const existing = await Sale.findOne({ _id: req.params.id, kilnId: req.kilnId });
    if (!existing) throw new AppError('Sale not found', 404, 'NOT_FOUND');

    const nextDate = req.body.entryDate ?? existing.entryDate;
    const kiln = await Kiln.findById(req.kilnId).select('settings.staleEntryDays').lean();
    const staleWarn = validateSaleDate(nextDate, kiln?.settings?.staleEntryDays ?? 30);

    const nextPartyId = req.body.partyId ?? existing.partyId;
    const nextLines = req.body.lines ?? existing.lines.map((l) => ({
      productItemId: String(l.productItemId),
      chakkaId: l.chakkaId ? String(l.chakkaId) : null,
      quantity: l.quantity,
      ratePerThousandPaise: l.ratePerThousandPaise,
    }));
    const party = await validateSaleRefs(req.kilnId, nextPartyId, nextLines);

    const { sale, linkedPayment, txWarnings, stockWarnings, balancePaise } = await updateSaleAtomic({
      kilnId: req.kilnId,
      actorId: req.user._id,
      role: req.role,
      saleId: existing._id,
      party,
      entryDate: nextDate,
      vehicleNo: req.body.vehicleNo ?? existing.vehicleNo,
      note: req.body.note ?? existing.note,
      linesInput: nextLines,
      discountPaise: req.body.discountPaise ?? existing.discountPaise,
      receivedNowPaise: req.body.receivedNowPaise ?? existing.receivedNowPaise,
    });

    const warnings = [...(staleWarn ? [staleWarn] : []), ...txWarnings];

    return res.json({
      success: true,
      data: {
        sale: formatSale(sale),
        linkedPayment: linkedPayment
          ? { ...linkedPayment.toObject(), id: String(linkedPayment._id) }
          : null,
        balancePaise,
        warnings,
        ...(stockWarnings.length > 0 ? { stockWarnings } : {}),
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw new AppError('Invalid sale ID', 400, 'INVALID_ID');
    }
    const result = await deleteSaleAtomic({
      kilnId: req.kilnId,
      actorId: req.user._id,
      saleId: req.params.id,
    });
    return res.json({ success: true, data: result });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
