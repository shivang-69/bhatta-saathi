const express = require('express');
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const { Kiln } = require('../models/Kiln');
const { ProductItem } = require('../models/ProductItem');
const { Chakka } = require('../models/Chakka');
const { StockMovement, STOCK_TYPES } = require('../models/StockMovement');
const { authenticate } = require('../middleware/auth');
const { scopeToKiln } = require('../middleware/tenantScope');
const { requireRole } = require('../middleware/roles');
const { validate } = require('../middleware/validate');
const { createWithAudit } = require('../services/audit.service');
const { getTodayIST, runAtomic } = require('../services/ledger.service');
const { hashRequestPayload } = require('../utils/idempotency');
const {
  buildStockWarning,
  computeStockSummary,
  computeStockByChakka,
  getStockLedger,
  rebuildProductionStock,
} = require('../services/stock.service');
const { manualStockMovementSchema } = require('../validators/stock.validator');

const router = express.Router();

router.use(authenticate, scopeToKiln, requireRole('owner', 'accountant'));

function diffDaysInclusive(from, to) {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  return Math.round((b - a) / 86400000) + 1;
}

async function handleManualMovement(req, res, next, movementType) {
  try {
    const { stockType, productItemId, chakkaId = null, quantity, reason, clientRequestId } = req.body;
    const entryDate = req.body.entryDate || getTodayIST();
    if (entryDate > getTodayIST()) {
      throw new AppError('Future entryDate is not allowed', 400, 'FUTURE_DATE_NOT_ALLOWED');
    }

    if (stockType === 'kacha' && chakkaId) {
      throw new AppError('chakkaId is only allowed for pakka stock', 400, 'INVALID_CHAKKA_FOR_KACHA');
    }

    if (
      !mongoose.Types.ObjectId.isValid(productItemId) ||
      (chakkaId && !mongoose.Types.ObjectId.isValid(chakkaId))
    ) {
      throw new AppError('Invalid productItemId or chakkaId', 400, 'INVALID_ID');
    }

    const [item, chakka] = await Promise.all([
      ProductItem.findOne({ _id: productItemId, kilnId: req.kilnId, isActive: true }),
      chakkaId ? Chakka.findOne({ _id: chakkaId, kilnId: req.kilnId, isActive: true }) : null,
    ]);
    if (!item) throw new AppError('Active product item not found', 400, 'INVALID_PRODUCT_ITEM');
    if (chakkaId && !chakka) throw new AppError('Active chakka not found', 400, 'INVALID_CHAKKA');

    const hashInput = {
      movementType,
      entryDate,
      stockType,
      productItemId: String(productItemId),
      chakkaId: chakkaId ? String(chakkaId) : null,
      quantity,
      reason,
    };
    const requestHash = clientRequestId ? hashRequestPayload(hashInput) : undefined;

    if (clientRequestId) {
      const existing = await StockMovement.findOne({ kilnId: req.kilnId, clientRequestId });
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
            movement: { ...existing.toObject(), id: String(existing._id) },
            idempotentReplay: true,
          },
        });
      }
    }

    const { movement, stockWarnings } = await runAtomic(async (session) => {
      const created = await createWithAudit(
        StockMovement,
        {
          entryDate,
          stockType,
          productItemId: item._id,
          chakkaId: stockType === 'pakka' && chakka ? chakka._id : null,
          quantity,
          movementType,
          refType: null,
          refId: null,
          reason,
          clientRequestId,
          clientRequestHash: requestHash,
          createdBy: req.user._id,
        },
        { kilnId: req.kilnId, actorId: req.user._id, entity: 'StockMovement' },
        session
      );

      const warn = await buildStockWarning(
        {
          kilnId: req.kilnId,
          stockType,
          productItemId: item._id,
          chakkaId: stockType === 'pakka' && chakka ? chakka._id : null,
          role: req.role,
        },
        session
      );

      return {
        movement: created,
        stockWarnings: warn ? [warn] : [],
      };
    });

    return res.status(201).json({
      success: true,
      data: {
        movement: { ...movement.toObject(), id: String(movement._id) },
        ...(stockWarnings.length > 0 ? { stockWarnings } : {}),
      },
    });
  } catch (err) {
    return next(err);
  }
}

router.post('/opening', validate(manualStockMovementSchema), (req, res, next) =>
  handleManualMovement(req, res, next, 'opening')
);

router.post('/adjustments', validate(manualStockMovementSchema), (req, res, next) =>
  handleManualMovement(req, res, next, 'adjustment')
);

router.get('/summary', async (req, res, next) => {
  try {
    const asOf = req.query.asOf || null;
    if (asOf && !/^\d{4}-\d{2}-\d{2}$/.test(asOf)) {
      throw new AppError('Invalid asOf date', 400, 'INVALID_DATE');
    }
    const summary = await computeStockSummary({ kilnId: req.kilnId, asOf });
    return res.json({ success: true, data: summary });
  } catch (err) {
    return next(err);
  }
});

router.get('/by-chakka', async (req, res, next) => {
  try {
    const asOf = req.query.asOf || null;
    if (asOf && !/^\d{4}-\d{2}-\d{2}$/.test(asOf)) {
      throw new AppError('Invalid asOf date', 400, 'INVALID_DATE');
    }
    const data = await computeStockByChakka({ kilnId: req.kilnId, asOf });
    return res.json({ success: true, data });
  } catch (err) {
    return next(err);
  }
});

router.get('/ledger', async (req, res, next) => {
  try {
    const { stockType, productItemId, chakkaId, from, to, page, limit } = req.query;
    if (!stockType || !STOCK_TYPES.includes(stockType)) {
      throw new AppError('Valid stockType (kacha | pakka) is required', 400, 'INVALID_STOCK_TYPE');
    }
    if (!productItemId || !mongoose.Types.ObjectId.isValid(productItemId)) {
      throw new AppError('Valid productItemId is required', 400, 'INVALID_ID');
    }

    let parsedChakkaId;
    if (chakkaId === 'null' || chakkaId === '') {
      parsedChakkaId = null;
    } else if (chakkaId !== undefined) {
      if (!mongoose.Types.ObjectId.isValid(chakkaId)) {
        throw new AppError('Invalid chakkaId', 400, 'INVALID_ID');
      }
      parsedChakkaId = chakkaId;
    }

    if (from && !/^\d{4}-\d{2}-\d{2}$/.test(from)) {
      throw new AppError('Invalid from date', 400, 'INVALID_DATE');
    }
    if (to && !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
      throw new AppError('Invalid to date', 400, 'INVALID_DATE');
    }
    if (from && to) {
      if (from > to) {
        throw new AppError('from date must be <= to date', 400, 'INVALID_DATE_RANGE');
      }
      const kiln = await Kiln.findById(req.kilnId).select('settings.maxReportRangeDays').lean();
      const maxDays = kiln?.settings?.maxReportRangeDays ?? 366;
      if (diffDaysInclusive(from, to) > maxDays) {
        throw new AppError(`Date range exceeds max (${maxDays} days)`, 400, 'RANGE_TOO_LARGE');
      }
    }

    const ledger = await getStockLedger({
      kilnId: req.kilnId,
      stockType,
      productItemId,
      chakkaId: parsedChakkaId,
      from,
      to,
      page,
      limit,
    });
    return res.json({ success: true, data: ledger });
  } catch (err) {
    return next(err);
  }
});

router.post('/rebuild', requireRole('owner'), async (req, res, next) => {
  try {
    const result = await rebuildProductionStock({
      kilnId: req.kilnId,
      actorId: req.user._id,
    });
    return res.json({ success: true, data: result });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
