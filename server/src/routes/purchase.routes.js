const express = require('express');
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const { Kiln } = require('../models/Kiln');
const { Party } = require('../models/Party');
const { RawMaterial } = require('../models/RawMaterial');
const { Purchase } = require('../models/Purchase');
const { PartyPayment } = require('../models/PartyPayment');
const { RawMaterialMovement } = require('../models/RawMaterialMovement');
const { authenticate } = require('../middleware/auth');
const { scopeToKiln } = require('../middleware/tenantScope');
const { requireRole } = require('../middleware/roles');
const { validate } = require('../middleware/validate');
const { getTodayIST, validateEntryDateForRole } = require('../services/ledger.service');
const { hashRequestPayload } = require('../utils/idempotency');
const {
  postPurchaseAtomic,
  reversePurchaseAtomic,
} = require('../services/purchase.service');
const { computePartyRoleBalancesMap } = require('../services/partyLedger.service');
const {
  createPurchaseSchema,
  reversePurchaseSchema,
} = require('../validators/purchase.validator');

const router = express.Router();

router.use(authenticate, scopeToKiln, requireRole('owner', 'accountant'));

function diffDaysInclusive(from, to) {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  return Math.round((b - a) / 86400000) + 1;
}

function formatPurchase(doc) {
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  return {
    ...obj,
    id: String(obj._id),
    lines: (obj.lines || []).map((l) => ({ ...l, id: String(l._id) })),
  };
}

async function validatePurchaseRefs(kilnId, supplierId, lines) {
  if (!mongoose.Types.ObjectId.isValid(supplierId)) {
    throw new AppError('Invalid supplierId', 400, 'INVALID_ID');
  }
  const supplier = await Party.findOne({ _id: supplierId, kilnId, isActive: true });
  if (!supplier || (supplier.partyType !== 'supplier' && supplier.partyType !== 'both')) {
    throw new AppError('Active supplier not found', 400, 'INVALID_SUPPLIER');
  }

  const materialIds = [...new Set(lines.map((l) => String(l.rawMaterialId)))];
  for (const id of materialIds) {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid rawMaterialId', 400, 'INVALID_ID');
    }
  }

  const materials = await RawMaterial.find({
    _id: { $in: materialIds },
    kilnId,
    isActive: true,
  }).lean();
  if (materials.length !== materialIds.length) {
    throw new AppError('One or more active raw materials not found', 400, 'INVALID_RAW_MATERIAL');
  }

  const materialsById = new Map(materials.map((m) => [String(m._id), m]));
  return { supplier, materialsById };
}

router.get('/reports/summary', async (req, res, next) => {
  try {
    const { from, to, supplierId, rawMaterialId } = req.query;
    if (from && to && diffDaysInclusive(String(from), String(to)) > 366) {
      throw new AppError('Date range cannot exceed 366 days', 400, 'RANGE_TOO_LARGE');
    }
    const match = {
      kilnId: new mongoose.Types.ObjectId(req.kilnId),
      status: 'posted',
    };
    if (supplierId) {
      if (!mongoose.Types.ObjectId.isValid(String(supplierId))) {
        throw new AppError('Invalid supplierId', 400, 'INVALID_ID');
      }
      match.supplierId = new mongoose.Types.ObjectId(String(supplierId));
    }
    if (from || to) {
      match.entryDate = {};
      if (from) match.entryDate.$gte = String(from);
      if (to) match.entryDate.$lte = String(to);
    }

    const purchases = await Purchase.find(match)
      .populate({ path: 'supplierId', select: 'name partyType', match: { kilnId: req.kilnId } })
      .populate({ path: 'lines.rawMaterialId', select: 'nameHi nameEn baseUnit category', match: { kilnId: req.kilnId } })
      .lean();

    let totalPurchasesPaise = 0;
    let totalPaidNowPaise = 0;
    let totalOtherChargesPaise = 0;
    const bySupplierMap = new Map();
    const byMaterialMap = new Map();

    for (const p of purchases) {
      const matchingLines = rawMaterialId
        ? p.lines.filter((l) => String(l.rawMaterialId?._id || l.rawMaterialId) === String(rawMaterialId))
        : p.lines;
      if (rawMaterialId && matchingLines.length === 0) continue;

      totalPurchasesPaise += p.totalPaise || 0;
      totalPaidNowPaise += p.paidNowPaise || 0;
      totalOtherChargesPaise += p.otherChargesPaise || 0;

      const sId = String(p.supplierId?._id || p.supplierId);
      const sEntry = bySupplierMap.get(sId) || {
        supplierId: sId,
        supplierName: p.supplierId?.name || '',
        purchaseCount: 0,
        totalPaise: 0,
        paidNowPaise: 0,
      };
      sEntry.purchaseCount += 1;
      sEntry.totalPaise += p.totalPaise || 0;
      sEntry.paidNowPaise += p.paidNowPaise || 0;
      bySupplierMap.set(sId, sEntry);

      for (const l of matchingLines) {
        const mId = String(l.rawMaterialId?._id || l.rawMaterialId);
        const mEntry = byMaterialMap.get(mId) || {
          rawMaterialId: mId,
          nameHi: l.rawMaterialId?.nameHi || '',
          nameEn: l.rawMaterialId?.nameEn || '',
          baseUnit: l.baseUnit,
          totalBaseQuantityMilli: 0,
          totalPaise: 0,
        };
        mEntry.totalBaseQuantityMilli += l.baseQuantityMilli || 0;
        mEntry.totalPaise += l.lineTotalPaise || 0;
        byMaterialMap.set(mId, mEntry);
      }
    }

    return res.json({
      success: true,
      data: {
        totals: {
          purchaseCount: purchases.length,
          totalPurchasesPaise,
          totalPaidNowPaise,
          totalOtherChargesPaise,
        },
        bySupplier: Array.from(bySupplierMap.values()),
        byMaterial: Array.from(byMaterialMap.values()),
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/reports/suppliers-outstanding', async (req, res, next) => {
  try {
    const { asOf } = req.query;
    const suppliers = await Party.find({
      kilnId: req.kilnId,
      partyType: { $in: ['supplier', 'both'] },
    })
      .sort({ name: 1 })
      .lean();

    const balanceMap = await computePartyRoleBalancesMap(
      req.kilnId,
      suppliers,
      asOf ? String(asOf) : null
    );

    let totalPayablePaise = 0;
    let totalAdvancePaidPaise = 0;
    const rows = suppliers.map((s) => {
      const balances = balanceMap.get(String(s._id)) || {
        customerBalancePaise: 0,
        supplierBalancePaise: 0,
      };
      const supBal = balances.supplierBalancePaise;
      if (supBal < 0) totalPayablePaise += Math.abs(supBal);
      if (supBal > 0) totalAdvancePaidPaise += supBal;
      return {
        supplierId: String(s._id),
        name: s.name,
        mobile: s.mobile,
        partyType: s.partyType,
        supplierBalancePaise: supBal,
        payablePaise: supBal < 0 ? Math.abs(supBal) : 0,
        advancePaidPaise: supBal > 0 ? supBal : 0,
      };
    });

    return res.json({
      success: true,
      data: {
        suppliers: rows,
        totalPayablePaise,
        totalAdvancePaidPaise,
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/', async (req, res, next) => {
  try {
    const { supplierId, status, from, to, page = 1, limit = 50 } = req.query;
    const filter = { kilnId: req.kilnId };
    if (supplierId) {
      if (!mongoose.Types.ObjectId.isValid(String(supplierId))) {
        throw new AppError('Invalid supplierId', 400, 'INVALID_ID');
      }
      filter.supplierId = String(supplierId);
    }
    if (status) filter.status = String(status);
    if (from || to) {
      filter.entryDate = {};
      if (from) filter.entryDate.$gte = String(from);
      if (to) filter.entryDate.$lte = String(to);
    }

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(100, Math.max(1, Number(limit) || 50));
    const skip = (pageNum - 1) * limitNum;

    const [total, docs] = await Promise.all([
      Purchase.countDocuments(filter),
      Purchase.find(filter)
        .populate({ path: 'supplierId', select: 'name mobile partyType', match: { kilnId: req.kilnId } })
        .populate({ path: 'lines.rawMaterialId', select: 'nameHi nameEn baseUnit category', match: { kilnId: req.kilnId } })
        .sort({ entryDate: -1, createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),
    ]);

    const purchaseIds = docs.map((d) => d._id);
    const paymentSums = purchaseIds.length
      ? await PartyPayment.aggregate([
          {
            $match: {
              kilnId: new mongoose.Types.ObjectId(req.kilnId),
              purchaseId: { $in: purchaseIds },
              isDeleted: false,
              type: { $in: ['supplier_payment', 'supplier_refund'] },
            },
          },
          {
            $group: {
              _id: '$purchaseId',
              netPaidPaise: {
                $sum: {
                  $cond: [
                    { $eq: ['$type', 'supplier_payment'] },
                    '$amountPaise',
                    { $multiply: ['$amountPaise', -1] },
                  ],
                },
              },
            },
          },
        ])
      : [];

    const netPaidByPurchase = new Map(
      paymentSums.map((row) => [String(row._id), row.netPaidPaise || 0])
    );

    const purchases = docs.map((doc) => {
      const formatted = formatPurchase(doc);
      const linkedNetPaidPaise = netPaidByPurchase.get(formatted.id) || 0;
      const outstandingPaise =
        formatted.status === 'reversed'
          ? 0
          : Math.max(0, (formatted.totalPaise || 0) - linkedNetPaidPaise);
      return {
        ...formatted,
        linkedNetPaidPaise,
        outstandingPaise,
      };
    });

    return res.json({
      success: true,
      data: {
        purchases,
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

router.post('/', validate(createPurchaseSchema), async (req, res, next) => {
  try {
    const {
      supplierId,
      billNumber = '',
      lines,
      otherChargesPaise = 0,
      paidNowPaise = 0,
      paymentMode = 'cash',
      notes = '',
      clientRequestId,
    } = req.body;
    const entryDate = req.body.entryDate || getTodayIST();

    const kiln = await Kiln.findById(req.kilnId).select('settings.staleEntryDays').lean();
    validateEntryDateForRole(entryDate, req.role, kiln?.settings?.staleEntryDays ?? 30);

    const hashInput = {
      entryDate,
      supplierId: String(supplierId),
      billNumber,
      lines: lines.map((l) => ({
        rawMaterialId: String(l.rawMaterialId),
        quantity: String(l.quantity),
        unit: l.unit || null,
        ratePerUnitPaise: l.ratePerUnitPaise,
      })),
      otherChargesPaise,
      paidNowPaise,
      paymentMode,
      notes,
    };
    const requestHash = clientRequestId ? hashRequestPayload(hashInput) : undefined;

    if (clientRequestId) {
      const existing = await Purchase.findOne({ kilnId: req.kilnId, clientRequestId });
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
          data: { purchase: formatPurchase(existing), idempotentReplay: true },
        });
      }
    }

    const { supplier, materialsById } = await validatePurchaseRefs(
      req.kilnId,
      supplierId,
      lines
    );

    const { purchase, linkedPayment, supplierBalancePaise } = await postPurchaseAtomic({
      kilnId: req.kilnId,
      actorId: req.user._id,
      supplier,
      materialsById,
      entryDate,
      billNumber,
      linesInput: lines,
      otherChargesPaise,
      paidNowPaise,
      paymentMode,
      notes,
      clientRequestId,
      requestHash,
    });

    return res.status(201).json({
      success: true,
      data: {
        purchase: formatPurchase(purchase),
        linkedPayment: linkedPayment
          ? { ...linkedPayment.toObject(), id: String(linkedPayment._id) }
          : null,
        supplierBalancePaise,
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw new AppError('Invalid purchase ID', 400, 'INVALID_ID');
    }
    const purchase = await Purchase.findOne({ _id: req.params.id, kilnId: req.kilnId })
      .populate({ path: 'supplierId', select: 'name mobile partyType', match: { kilnId: req.kilnId } })
      .populate({ path: 'lines.rawMaterialId', select: 'nameHi nameEn baseUnit category', match: { kilnId: req.kilnId } })
      .lean();
    if (!purchase) throw new AppError('Purchase not found', 404, 'NOT_FOUND');

    const lineIds = (purchase.lines || []).map((l) => l._id);
    const [payments, movements] = await Promise.all([
      PartyPayment.find({ kilnId: req.kilnId, purchaseId: purchase._id })
        .sort({ entryDate: 1, createdAt: 1 })
        .lean(),
      RawMaterialMovement.find({
        kilnId: req.kilnId,
        refType: { $in: ['purchase_line', 'purchase_reversal'] },
        refId: { $in: lineIds },
      })
        .sort({ createdAt: 1 })
        .lean(),
    ]);

    return res.json({
      success: true,
      data: {
        purchase: formatPurchase(purchase),
        payments: payments.map((p) => ({ ...p, id: String(p._id) })),
        movements: movements.map((m) => ({ ...m, id: String(m._id) })),
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/:id/reverse', validate(reversePurchaseSchema), async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw new AppError('Invalid purchase ID', 400, 'INVALID_ID');
    }
    const { purchase, reversalMovements } = await reversePurchaseAtomic({
      kilnId: req.kilnId,
      actorId: req.user._id,
      purchaseId: req.params.id,
      reason: req.body.reason,
    });

    return res.json({
      success: true,
      data: {
        purchase: formatPurchase(purchase),
        reversalMovements: reversalMovements.map((m) => ({ ...m.toObject(), id: String(m._id) })),
      },
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
