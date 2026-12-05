const express = require('express');
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const { Kiln } = require('../models/Kiln');
const { Party } = require('../models/Party');
const { Sale } = require('../models/Sale');
const { ProductItem } = require('../models/ProductItem');
const { authenticate } = require('../middleware/auth');
const { scopeToKiln } = require('../middleware/tenantScope');
const { requireRole } = require('../middleware/roles');
const { getTodayIST } = require('../services/ledger.service');
const { computePartyBalanceMap } = require('../services/partyLedger.service');

const router = express.Router();

router.use(authenticate, scopeToKiln, requireRole('owner', 'accountant'));

function diffDaysInclusive(from, to) {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  return Math.round((b - a) / 86400000) + 1;
}

async function validateRange(kilnId, from, to) {
  if (!from || !to) {
    throw new AppError('from and to dates are required', 400, 'INVALID_DATE_RANGE');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
    throw new AppError('Invalid date format', 400, 'INVALID_DATE');
  }
  if (from > to) {
    throw new AppError('from date must be <= to date', 400, 'INVALID_DATE_RANGE');
  }
  const kiln = await Kiln.findById(kilnId).select('settings.maxReportRangeDays').lean();
  const maxDays = kiln?.settings?.maxReportRangeDays ?? 366;
  if (diffDaysInclusive(from, to) > maxDays) {
    throw new AppError(`Date range exceeds max (${maxDays} days)`, 400, 'RANGE_TOO_LARGE');
  }
}

router.get('/sales/daily', async (req, res, next) => {
  try {
    const date = req.query.date || getTodayIST();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new AppError('Invalid date', 400, 'INVALID_DATE');
    }

    const sales = await Sale.find({ kilnId: req.kilnId, entryDate: date }).lean();
    const partyIds = [...new Set(sales.map((s) => String(s.partyId)))];
    const [parties, items] = await Promise.all([
      Party.find({ _id: { $in: partyIds }, kilnId: req.kilnId }).setOptions({ includeDeleted: true }).lean(),
      ProductItem.find({ kilnId: req.kilnId }).setOptions({ includeDeleted: true }).lean(),
    ]);
    const partyMap = new Map(parties.map((p) => [String(p._id), p]));
    const itemMap = new Map(items.map((it) => [String(it._id), it]));

    const byPartyMap = new Map();
    const byItemMap = new Map();
    const byVehicleMap = new Map();
    let totalPaise = 0;
    let totalReceivedNowPaise = 0;
    let totalQuantity = 0;

    for (const s of sales) {
      totalPaise += s.totalPaise || 0;
      totalReceivedNowPaise += s.receivedNowPaise || 0;

      const pId = String(s.partyId);
      const pEntry = byPartyMap.get(pId) || {
        partyId: pId,
        partyName: partyMap.get(pId)?.name || '',
        saleCount: 0,
        totalPaise: 0,
        receivedNowPaise: 0,
      };
      pEntry.saleCount += 1;
      pEntry.totalPaise += s.totalPaise || 0;
      pEntry.receivedNowPaise += s.receivedNowPaise || 0;
      byPartyMap.set(pId, pEntry);

      const vKey = s.vehicleNo || '—';
      const vEntry = byVehicleMap.get(vKey) || {
        vehicleNo: vKey,
        saleCount: 0,
        totalPaise: 0,
      };
      vEntry.saleCount += 1;
      vEntry.totalPaise += s.totalPaise || 0;
      byVehicleMap.set(vKey, vEntry);

      for (const l of s.lines || []) {
        totalQuantity += l.quantity || 0;
        const iId = String(l.productItemId);
        const item = itemMap.get(iId);
        const iEntry = byItemMap.get(iId) || {
          productItemId: iId,
          nameHi: item?.nameHi || '',
          nameEn: item?.nameEn || '',
          totalQuantity: 0,
          totalLineAmountPaise: 0,
        };
        iEntry.totalQuantity += l.quantity || 0;
        iEntry.totalLineAmountPaise += l.lineAmountPaise || 0;
        byItemMap.set(iId, iEntry);
      }
    }

    return res.json({
      success: true,
      data: {
        date,
        totals: {
          saleCount: sales.length,
          totalQuantity,
          totalPaise,
          totalReceivedNowPaise,
        },
        byParty: Array.from(byPartyMap.values()),
        byItem: Array.from(byItemMap.values()),
        byVehicle: Array.from(byVehicleMap.values()),
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/sales/register', async (req, res, next) => {
  try {
    const { from, to } = req.query;
    await validateRange(req.kilnId, from, to);

    const rows = await Sale.aggregate([
      {
        $match: {
          kilnId: new mongoose.Types.ObjectId(req.kilnId),
          entryDate: { $gte: from, $lte: to },
        },
      },
      {
        $group: {
          _id: '$entryDate',
          saleCount: { $sum: 1 },
          totalPaise: { $sum: '$totalPaise' },
          totalDiscountPaise: { $sum: '$discountPaise' },
          totalReceivedNowPaise: { $sum: '$receivedNowPaise' },
          totalQuantity: { $sum: { $sum: '$lines.quantity' } },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    return res.json({
      success: true,
      data: {
        from,
        to,
        rows: rows.map((r) => ({
          entryDate: r._id,
          saleCount: r.saleCount,
          totalQuantity: r.totalQuantity,
          totalPaise: r.totalPaise,
          totalDiscountPaise: r.totalDiscountPaise,
          totalReceivedNowPaise: r.totalReceivedNowPaise,
        })),
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/parties/outstanding', async (req, res, next) => {
  try {
    const asOf = req.query.asOf || null;
    if (asOf && !/^\d{4}-\d{2}-\d{2}$/.test(asOf)) {
      throw new AppError('Invalid asOf date', 400, 'INVALID_DATE');
    }

    const parties = await Party.find({ kilnId: req.kilnId }).lean();
    const balanceMap = await computePartyBalanceMap(req.kilnId, parties, asOf);

    const outstanding = [];
    let totalOutstandingPaise = 0;

    for (const p of parties) {
      const bal = balanceMap.get(String(p._id)) || 0;
      if (bal > 0) {
        totalOutstandingPaise += bal;
        outstanding.push({
          partyId: String(p._id),
          name: p.name,
          mobile: p.mobile || '',
          village: p.village || '',
          balancePaise: bal,
        });
      }
    }

    outstanding.sort((a, b) => b.balancePaise - a.balancePaise);

    return res.json({
      success: true,
      data: {
        asOf: asOf || null,
        totalOutstandingPaise,
        parties: outstanding,
      },
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
