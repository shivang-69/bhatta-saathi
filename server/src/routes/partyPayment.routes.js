const express = require('express');
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const { Party } = require('../models/Party');
const { Purchase } = require('../models/Purchase');
const { PartyPayment } = require('../models/PartyPayment');
const { authenticate } = require('../middleware/auth');
const { scopeToKiln } = require('../middleware/tenantScope');
const { requireRole } = require('../middleware/roles');
const { validate } = require('../middleware/validate');
const { getTodayIST } = require('../services/ledger.service');
const { hashRequestPayload } = require('../utils/idempotency');
const {
  postPartyPaymentAtomic,
  updatePartyPaymentAtomic,
  deletePartyPaymentAtomic,
} = require('../services/partyLedger.service');
const {
  createPartyPaymentSchema,
  updatePartyPaymentSchema,
} = require('../validators/partySales.validator');

const router = express.Router();

router.use(authenticate, scopeToKiln, requireRole('owner', 'accountant'));

function formatPayment(doc) {
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  return { ...obj, id: String(obj._id) };
}

router.post('/', validate(createPartyPaymentSchema), async (req, res, next) => {
  try {
    const {
      partyId,
      type,
      amountPaise,
      mode = 'cash',
      purchaseId = null,
      note = '',
      clientRequestId,
    } = req.body;
    const entryDate = req.body.entryDate || getTodayIST();
    if (entryDate > getTodayIST()) {
      throw new AppError('Future entryDate is not allowed', 400, 'FUTURE_DATE_NOT_ALLOWED');
    }

    if (!mongoose.Types.ObjectId.isValid(partyId)) {
      throw new AppError('Invalid partyId', 400, 'INVALID_ID');
    }
    if (purchaseId && !mongoose.Types.ObjectId.isValid(purchaseId)) {
      throw new AppError('Invalid purchaseId', 400, 'INVALID_ID');
    }

    const hashInput = {
      entryDate,
      partyId: String(partyId),
      type,
      amountPaise,
      mode,
      purchaseId: purchaseId ? String(purchaseId) : null,
      note,
    };
    const requestHash = clientRequestId ? hashRequestPayload(hashInput) : undefined;

    if (clientRequestId) {
      const existing = await PartyPayment.findOne({ kilnId: req.kilnId, clientRequestId });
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
          data: { payment: formatPayment(existing), idempotentReplay: true },
        });
      }
    }

    const party = await Party.findOne({ _id: partyId, kilnId: req.kilnId, isActive: true });
    if (!party) throw new AppError('Active party not found', 400, 'INVALID_PARTY');

    const isSupplierPayment = type === 'supplier_payment' || type === 'supplier_refund';
    if (isSupplierPayment && party.partyType !== 'supplier' && party.partyType !== 'both') {
      throw new AppError('Supplier payment requires a supplier party', 400, 'INVALID_SUPPLIER');
    }
    if (!isSupplierPayment && purchaseId) {
      throw new AppError('purchaseId is only allowed for supplier payments', 400, 'INVALID_PURCHASE');
    }
    if (purchaseId) {
      const purchase = await Purchase.findOne({
        _id: purchaseId,
        kilnId: req.kilnId,
        supplierId: party._id,
        status: 'posted',
      });
      if (!purchase) {
        throw new AppError('Posted purchase for this supplier not found', 400, 'INVALID_PURCHASE');
      }
    }

    const { payment, balancePaise } = await postPartyPaymentAtomic({
      kilnId: req.kilnId,
      actorId: req.user._id,
      party,
      entryDate,
      type,
      amountPaise,
      mode,
      purchaseId,
      note,
      clientRequestId,
      requestHash,
    });

    return res.status(201).json({
      success: true,
      data: { payment: formatPayment(payment), balancePaise },
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/', async (req, res, next) => {
  try {
    const { partyId, type, from, to, page = 1, limit = 50 } = req.query;
    const filter = { kilnId: req.kilnId };
    if (partyId) {
      if (!mongoose.Types.ObjectId.isValid(partyId)) {
        throw new AppError('Invalid partyId', 400, 'INVALID_ID');
      }
      filter.partyId = partyId;
    }
    if (type) filter.type = type;
    if (from || to) {
      filter.entryDate = {};
      if (from) filter.entryDate.$gte = from;
      if (to) filter.entryDate.$lte = to;
    }

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(200, Math.max(1, Number(limit) || 50));

    const [payments, total] = await Promise.all([
      PartyPayment.find(filter)
        .populate('partyId', 'name')
        .sort({ entryDate: -1, createdAt: -1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum)
        .lean(),
      PartyPayment.countDocuments(filter),
    ]);

    return res.json({
      success: true,
      data: {
        payments: payments.map(formatPayment),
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

router.patch('/:id', validate(updatePartyPaymentSchema), async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw new AppError('Invalid payment ID', 400, 'INVALID_ID');
    }
    const existing = await PartyPayment.findOne({ _id: req.params.id, kilnId: req.kilnId });
    if (!existing) throw new AppError('Party payment not found', 404, 'NOT_FOUND');
    if (existing.saleId) {
      throw new AppError(
        'Payment linked to a sale can only be edited via the sale',
        400,
        'LINKED_TO_SALE'
      );
    }
    if (existing.purchaseId) {
      throw new AppError(
        'Payment linked to a purchase cannot be edited directly',
        400,
        'LINKED_TO_PURCHASE'
      );
    }

    const nextDate = req.body.entryDate ?? existing.entryDate;
    if (nextDate > getTodayIST()) {
      throw new AppError('Future entryDate is not allowed', 400, 'FUTURE_DATE_NOT_ALLOWED');
    }
    const nextPartyId = req.body.partyId ?? existing.partyId;
    if (!mongoose.Types.ObjectId.isValid(nextPartyId)) {
      throw new AppError('Invalid partyId', 400, 'INVALID_ID');
    }
    const party = await Party.findOne({ _id: nextPartyId, kilnId: req.kilnId, isActive: true });
    if (!party) throw new AppError('Active party not found', 400, 'INVALID_PARTY');

    const nextType = req.body.type ?? existing.type;
    const isSupplierPayment = nextType === 'supplier_payment' || nextType === 'supplier_refund';
    if (isSupplierPayment && party.partyType !== 'supplier' && party.partyType !== 'both') {
      throw new AppError('Supplier payment requires a supplier party', 400, 'INVALID_SUPPLIER');
    }

    const { payment, balancePaise } = await updatePartyPaymentAtomic({
      kilnId: req.kilnId,
      actorId: req.user._id,
      paymentId: existing._id,
      party,
      entryDate: nextDate,
      type: req.body.type ?? existing.type,
      amountPaise: req.body.amountPaise ?? existing.amountPaise,
      mode: req.body.mode ?? existing.mode,
      note: req.body.note ?? existing.note,
    });

    return res.json({
      success: true,
      data: { payment: formatPayment(payment), balancePaise },
    });
  } catch (err) {
    return next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw new AppError('Invalid payment ID', 400, 'INVALID_ID');
    }
    const result = await deletePartyPaymentAtomic({
      kilnId: req.kilnId,
      actorId: req.user._id,
      paymentId: req.params.id,
    });
    return res.json({ success: true, data: result });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
