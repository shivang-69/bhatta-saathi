const express = require('express');
const { z } = require('zod');
const AppError = require('../utils/AppError');
const { authenticate } = require('../middleware/auth');
const { scopeToKiln } = require('../middleware/tenantScope');
const { requireRole } = require('../middleware/roles');
const { recordAudit } = require('../services/audit.service');
const { Kiln } = require('../models/Kiln');
const { Labour } = require('../models/Labour');
const { Advance } = require('../models/Advance');
const { LabourPayment } = require('../models/LabourPayment');
const { PatherEntry } = require('../models/PatherEntry');
const { PatherLocation } = require('../models/PatherLocation');
const { ProductItem } = require('../models/ProductItem');
const { KachiBharayeeEntry } = require('../models/KachiBharayeeEntry');
const { Gher } = require('../models/Gher');
const { MittiEntry } = require('../models/MittiEntry');
const { MittiSource } = require('../models/MittiSource');
const { JalayeeEntry } = require('../models/JalayeeEntry');
const { FuelType } = require('../models/FuelType');
const { NikashiEntry } = require('../models/NikashiEntry');
const { Chakka } = require('../models/Chakka');
const { KharabaEntry } = require('../models/KharabaEntry');
const { StockMovement } = require('../models/StockMovement');
const { Party } = require('../models/Party');
const { Sale } = require('../models/Sale');
const { PartyPayment } = require('../models/PartyPayment');
const { Transaction } = require('../models/Transaction');

const router = express.Router();

router.use(authenticate, scopeToKiln);

const DATASETS = ['labour', 'pather', 'kachi', 'nikashi', 'kharaba', 'sales', 'transactions'];

const exportQuerySchema = z.object({
  dataset: z.enum(DATASETS),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

function formatPaiseToRupees(paise) {
  const num = Number(paise || 0) / 100;
  return num.toFixed(2);
}

function escapeCsvCell(val) {
  let str = val === null || val === undefined ? '' : String(val);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function toCsv(headers, rows) {
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}`;
}

function buildDateFilter(from, to) {
  if (!from && !to) return {};
  const range = {};
  if (from) range.$gte = from;
  if (to) range.$lte = to;
  return { entryDate: range };
}

router.get('/exports/csv', requireRole('owner', 'accountant'), async (req, res, next) => {
  try {
    const parsed = exportQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new AppError('Invalid export parameters', 400, 'VALIDATION_ERROR', parsed.error.flatten());
    }

    const { dataset, from, to } = parsed.data;
    const dateFilter = buildDateFilter(from, to);
    const kilnId = req.kilnId;
    let headers = [];
    let rows = [];

    if (dataset === 'labour') {
      const labours = await Labour.find({ kilnId }).sort({ name: 1 }).lean();
      const txAgg = await Transaction.aggregate([
        { $match: { kilnId, accountType: 'labour', isDeleted: false } },
        {
          $group: {
            _id: '$accountId',
            debit: { $sum: '$debitPaise' },
            credit: { $sum: '$creditPaise' },
          },
        },
      ]);
      const txMap = new Map(txAgg.map((t) => [String(t._id), t]));
      headers = ['Name', 'Mobile', 'Village', 'Type', 'WageType', 'RateRupees', 'BalanceRupees', 'Defaulter'];
      rows = labours.map((l) => {
        const agg = txMap.get(String(l._id)) || { debit: 0, credit: 0 };
        const bal = (l.openingBalancePaise || 0) + agg.debit - agg.credit;
        return [
          l.name,
          l.mobile || '',
          l.village || '',
          l.labourType,
          l.wageType,
          formatPaiseToRupees(l.ratePaise),
          formatPaiseToRupees(bal),
          l.isDefaulter ? 'Yes' : 'No',
        ];
      });
    } else if (dataset === 'pather') {
      const entries = await PatherEntry.find({ kilnId, ...dateFilter })
        .populate('labourId', 'name')
        .populate('locationId', 'name')
        .populate('productItemId', 'nameEn')
        .sort({ entryDate: -1 })
        .lean();
      headers = ['EntryDate', 'Labour', 'Location', 'Item', 'Quantity', 'RatePer1000Rupees', 'WageRupees'];
      rows = entries.map((e) => [
        e.entryDate,
        e.labourId?.name || '',
        e.locationId?.name || '',
        e.productItemId?.nameEn || '',
        e.quantity,
        formatPaiseToRupees(e.ratePerThousandPaise),
        formatPaiseToRupees(e.wagePaise),
      ]);
    } else if (dataset === 'kachi') {
      const entries = await KachiBharayeeEntry.find({ kilnId, ...dateFilter })
        .populate('labourId', 'name')
        .populate('gherId', 'name')
        .populate('productItemId', 'nameEn')
        .sort({ entryDate: -1 })
        .lean();
      headers = ['EntryDate', 'Labour', 'Gher', 'Item', 'Quantity', 'WageRupees'];
      rows = entries.map((e) => [
        e.entryDate,
        e.labourId?.name || '',
        e.gherId?.name || '',
        e.productItemId?.nameEn || '',
        e.quantity,
        formatPaiseToRupees(e.wagePaise),
      ]);
    } else if (dataset === 'nikashi') {
      const entries = await NikashiEntry.find({ kilnId, ...dateFilter })
        .populate('labourId', 'name')
        .populate('gherId', 'name')
        .populate('chakkaId', 'name')
        .populate('productItemId', 'nameEn')
        .sort({ entryDate: -1 })
        .lean();
      headers = ['EntryDate', 'Labour', 'Gher', 'Chakka', 'Item', 'Quantity', 'WageRupees'];
      rows = entries.map((e) => [
        e.entryDate,
        e.labourId?.name || '',
        e.gherId?.name || '',
        e.chakkaId?.name || '',
        e.productItemId?.nameEn || '',
        e.quantity,
        formatPaiseToRupees(e.wagePaise),
      ]);
    } else if (dataset === 'kharaba') {
      const entries = await KharabaEntry.find({ kilnId, ...dateFilter })
        .populate('productItemId', 'nameEn')
        .sort({ entryDate: -1 })
        .lean();
      headers = ['EntryDate', 'Stage', 'Reason', 'Item', 'Quantity', 'Note'];
      rows = entries.map((e) => [
        e.entryDate,
        e.stage,
        e.reason,
        e.productItemId?.nameEn || '',
        e.quantity,
        e.note || '',
      ]);
    } else if (dataset === 'sales') {
      const sales = await Sale.find({ kilnId, ...dateFilter })
        .populate('partyId', 'name')
        .sort({ entryDate: -1 })
        .lean();
      headers = ['EntryDate', 'Party', 'VehicleNo', 'TotalRupees', 'PaidRupees', 'DiscountRupees'];
      rows = sales.map((s) => [
        s.entryDate,
        s.partyId?.name || '',
        s.vehicleNo || '',
        formatPaiseToRupees(s.totalPaise),
        formatPaiseToRupees(s.paidPaise),
        formatPaiseToRupees(s.discountPaise),
      ]);
    } else if (dataset === 'transactions') {
      const txns = await Transaction.find({ kilnId, ...dateFilter })
        .sort({ entryDate: -1, createdAt: -1 })
        .lean();
      headers = ['EntryDate', 'AccountType', 'RefType', 'DebitRupees', 'CreditRupees', 'Mode', 'Narration'];
      rows = txns.map((t) => [
        t.entryDate,
        t.accountType,
        t.refType,
        formatPaiseToRupees(t.debitPaise),
        formatPaiseToRupees(t.creditPaise),
        t.mode || '',
        t.narration || '',
      ]);
    }

    const csv = toCsv(headers, rows);
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

    await recordAudit({
      kilnId,
      actorId: req.user._id,
      action: 'export',
      entity: 'Export',
      entityId: kilnId,
      meta: { dataset, from: from || null, to: to || null, rowCount: rows.length },
    });

    res.set('Cache-Control', 'no-store');
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', `attachment; filename="bhatta-${dataset}-${today}.csv"`);
    return res.send(csv);
  } catch (err) {
    return next(err);
  }
});

router.get('/backup/summary', requireRole('owner'), async (req, res, next) => {
  try {
    const kilnId = req.kilnId;
    const [
      kiln,
      labours,
      patherEntries,
      kachiEntries,
      mittiEntries,
      jalayeeEntries,
      nikashiEntries,
      kharabaEntries,
      stockMovements,
      parties,
      sales,
      transactions,
    ] = await Promise.all([
      Kiln.findById(kilnId).select('name kilnType location settings createdAt').lean(),
      Labour.countDocuments({ kilnId }),
      PatherEntry.countDocuments({ kilnId }),
      KachiBharayeeEntry.countDocuments({ kilnId }),
      MittiEntry.countDocuments({ kilnId }),
      JalayeeEntry.countDocuments({ kilnId }),
      NikashiEntry.countDocuments({ kilnId }),
      KharabaEntry.countDocuments({ kilnId }),
      StockMovement.countDocuments({ kilnId }),
      Party.countDocuments({ kilnId }),
      Sale.countDocuments({ kilnId }),
      Transaction.countDocuments({ kilnId }),
    ]);

    return res.json({
      success: true,
      data: {
        kiln,
        counts: {
          labours,
          patherEntries,
          kachiEntries,
          mittiEntries,
          jalayeeEntries,
          nikashiEntries,
          kharabaEntries,
          stockMovements,
          parties,
          sales,
          transactions,
        },
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/backup/json', requireRole('owner'), async (req, res, next) => {
  try {
    const kilnId = req.kilnId;
    const [
      kiln,
      labours,
      advances,
      labourPayments,
      productItems,
      patherLocations,
      patherEntries,
      ghers,
      kachiEntries,
      mittiSources,
      mittiEntries,
      fuelTypes,
      jalayeeEntries,
      chakkas,
      nikashiEntries,
      kharabaEntries,
      stockMovements,
      parties,
      sales,
      partyPayments,
      transactions,
    ] = await Promise.all([
      Kiln.findById(kilnId).select('name kilnType location settings createdAt').lean(),
      Labour.find({ kilnId }).lean(),
      Advance.find({ kilnId }).lean(),
      LabourPayment.find({ kilnId }).lean(),
      ProductItem.find({ kilnId }).lean(),
      PatherLocation.find({ kilnId }).lean(),
      PatherEntry.find({ kilnId }).lean(),
      Gher.find({ kilnId }).lean(),
      KachiBharayeeEntry.find({ kilnId }).lean(),
      MittiSource.find({ kilnId }).lean(),
      MittiEntry.find({ kilnId }).lean(),
      FuelType.find({ kilnId }).lean(),
      JalayeeEntry.find({ kilnId }).lean(),
      Chakka.find({ kilnId }).lean(),
      NikashiEntry.find({ kilnId }).lean(),
      KharabaEntry.find({ kilnId }).lean(),
      StockMovement.find({ kilnId }).lean(),
      Party.find({ kilnId }).lean(),
      Sale.find({ kilnId }).lean(),
      PartyPayment.find({ kilnId }).lean(),
      Transaction.find({ kilnId }).lean(),
    ]);

    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const payload = {
      exportedAt: new Date().toISOString(),
      version: 1,
      kiln,
      data: {
        labours,
        advances,
        labourPayments,
        productItems,
        patherLocations,
        patherEntries,
        ghers,
        kachiEntries,
        mittiSources,
        mittiEntries,
        fuelTypes,
        jalayeeEntries,
        chakkas,
        nikashiEntries,
        kharabaEntries,
        stockMovements,
        parties,
        sales,
        partyPayments,
        transactions,
      },
    };

    await recordAudit({
      kilnId,
      actorId: req.user._id,
      action: 'export',
      entity: 'Backup',
      entityId: kilnId,
      meta: { version: 1 },
    });

    res.set('Cache-Control', 'no-store');
    res.set('Content-Type', 'application/json; charset=utf-8');
    res.set('Content-Disposition', `attachment; filename="bhatta-backup-${today}.json"`);
    return res.send(JSON.stringify(payload, null, 2));
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
