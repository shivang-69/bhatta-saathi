const express = require('express');
const { z } = require('zod');
const AppError = require('../utils/AppError');
const { getEnv } = require('../config/env');
const { paiseToRupeesString } = require('../utils/money');
const { authenticate } = require('../middleware/auth');
const { scopeToKiln } = require('../middleware/tenantScope');
const { requireRole } = require('../middleware/roles');
const { exportRateLimiter } = require('../middleware/rateLimit');
const { recordAudit } = require('../services/audit.service');
const { streamKilnBackupZip } = require('../services/backup.service');
const { AuditLog } = require('../models/AuditLog');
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
const { RawMaterial } = require('../models/RawMaterial');
const { RawMaterialMovement } = require('../models/RawMaterialMovement');
const { Purchase } = require('../models/Purchase');
const { computePartyRoleBalancesMap } = require('../services/partyLedger.service');
const { computeRawMaterialBalanceMap } = require('../services/rawStock.service');

const router = express.Router();

router.use(authenticate, scopeToKiln);

const DATASETS = [
  'labour',
  'pather',
  'kachi',
  'nikashi',
  'kharaba',
  'sales',
  'sales-register',
  'transactions',
  'stock-ledger',
  'stock-summary',
  'party-ledger',
  'parties-outstanding',
  'jalayee',
  'mitti',
  'raw-materials',
  'raw-stock-ledger',
  'purchases',
];

const MAX_DATE_RANGE_DAYS = 366;

const exportQuerySchema = z.object({
  dataset: z.enum(DATASETS),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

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

function formatCsvRow(cells) {
  return `${cells.map(escapeCsvCell).join(',')}\r\n`;
}

function buildDateFilter(from, to) {
  if (!from && !to) return {};
  const range = {};
  if (from) range.$gte = from;
  if (to) range.$lte = to;
  return { entryDate: range };
}

function validateDateRange(from, to) {
  if (!from || !to) return;
  const fromMs = Date.parse(`${from}T00:00:00Z`);
  const toMs = Date.parse(`${to}T00:00:00Z`);
  if (toMs < fromMs) {
    throw new AppError(
      'शुरुआत की तारीख़ आख़िरी तारीख़ से बाद की नहीं हो सकती / Start date cannot be after end date',
      400,
      'VALIDATION_ERROR'
    );
  }
  const days = Math.floor((toMs - fromMs) / 86400000);
  if (days > MAX_DATE_RANGE_DAYS) {
    throw new AppError(
      'तारीख सीमा अधिकतम 366 दिन हो सकती है / Date range cannot exceed 366 days',
      400,
      'EXPORT_DATE_RANGE_EXCEEDED'
    );
  }
}

function getMaxExportRows() {
  return Number(process.env.EXPORT_MAX_ROWS || 5000);
}

function assertRowCap(count) {
  const maxRows = getMaxExportRows();
  if (count > maxRows) {
    throw new AppError(
      'फ़ाइल में अधिकतम 5,000 पंक्तियाँ ही एक्सपोर्ट हो सकती हैं / Export row limit exceeded; please narrow the date range',
      400,
      'EXPORT_ROW_LIMIT_EXCEEDED'
    );
  }
}

async function streamCursorRows(res, cursor, mapDoc) {
  let aborted = false;
  const onClose = () => {
    if (!res.writableEnded) {
      aborted = true;
      cursor.close().catch(() => {});
    }
  };
  res.on('close', onClose);
  let rowCount = 0;
  try {
    for await (const doc of cursor) {
      if (aborted) break;
      const cells = mapDoc(doc);
      res.write(formatCsvRow(cells));
      rowCount += 1;
    }
  } finally {
    res.off('close', onClose);
  }
  return { rowCount, aborted };
}

router.get('/exports/csv', requireRole('owner', 'accountant'), exportRateLimiter, async (req, res, next) => {
  try {
    const parsed = exportQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new AppError('Invalid export parameters', 400, 'VALIDATION_ERROR', parsed.error.flatten());
    }

    const { dataset, from, to } = parsed.data;
    validateDateRange(from, to);

    const dateFilter = buildDateFilter(from, to);
    const kilnId = req.kilnId;
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

    const setCsvHeaders = () => {
      res.set('Cache-Control', 'no-store');
      res.set('Content-Type', 'text/csv; charset=utf-8');
      res.set('Content-Disposition', `attachment; filename="bhatta-${dataset}-${today}.csv"`);
    };

    let rowCount = 0;

    if (dataset === 'labour') {
      const total = await Labour.countDocuments({ kilnId });
      assertRowCap(total);
      const txAgg = await Transaction.aggregate([
        { $match: { kilnId, accountType: 'labour', isDeleted: false } },
        { $group: { _id: '$accountId', debit: { $sum: '$debitPaise' }, credit: { $sum: '$creditPaise' } } },
      ]);
      const txMap = new Map(txAgg.map((t) => [String(t._id), t]));
      let totalBalPaise = 0n;

      setCsvHeaders();
      res.write('\uFEFF');
      res.write(formatCsvRow(['Name', 'Mobile', 'Village', 'Type', 'WageType', 'RateRupees', 'BalanceRupees', 'Defaulter']));

      const cursor = Labour.find({ kilnId }).sort({ name: 1 }).lean().cursor({ batchSize: 500 });
      const streamed = await streamCursorRows(res, cursor, (l) => {
        const agg = txMap.get(String(l._id)) || { debit: 0, credit: 0 };
        const bal = BigInt(l.openingBalancePaise || 0) + BigInt(agg.debit) - BigInt(agg.credit);
        totalBalPaise += bal;
        return [
          l.name,
          l.mobile || '',
          l.village || '',
          l.labourType,
          l.wageType,
          paiseToRupeesString(l.ratePaise),
          paiseToRupeesString(bal),
          l.isDefaulter ? 'Yes' : 'No',
        ];
      });
      rowCount = streamed.rowCount;
      if (!streamed.aborted) {
        res.write(formatCsvRow(['TOTAL', '', '', '', '', '', paiseToRupeesString(totalBalPaise), '']));
      }
    } else if (dataset === 'pather') {
      const filter = { kilnId, ...dateFilter };
      assertRowCap(await PatherEntry.countDocuments(filter));
      let totalQty = 0n;
      let totalWagePaise = 0n;

      setCsvHeaders();
      res.write('\uFEFF');
      res.write(formatCsvRow(['EntryDate', 'Labour', 'Location', 'Item', 'Quantity', 'RatePer1000Rupees', 'WageRupees']));

      const cursor = PatherEntry.find(filter)
        .populate({ path: 'labourId', select: 'name', match: { kilnId } })
        .populate({ path: 'patherLocationId', select: 'name', match: { kilnId } })
        .populate({ path: 'productItemId', select: 'nameEn', match: { kilnId } })
        .sort({ entryDate: -1 })
        .lean()
        .cursor({ batchSize: 500 });
      const streamed = await streamCursorRows(res, cursor, (e) => {
        totalQty += BigInt(e.quantity || 0);
        totalWagePaise += BigInt(e.wagePaise || 0);
        return [
          e.entryDate,
          e.labourId?.name || '',
          e.patherLocationId?.name || '',
          e.productItemId?.nameEn || '',
          e.quantity,
          paiseToRupeesString(e.ratePerThousandPaise || 0),
          paiseToRupeesString(e.wagePaise || 0),
        ];
      });
      rowCount = streamed.rowCount;
      if (!streamed.aborted) {
        res.write(formatCsvRow(['TOTAL', '', '', '', String(totalQty), '', paiseToRupeesString(totalWagePaise)]));
      }
    } else if (dataset === 'kachi') {
      const filter = { kilnId, ...dateFilter };
      assertRowCap(await KachiBharayeeEntry.countDocuments(filter));
      let totalQty = 0n;
      let totalWagePaise = 0n;

      setCsvHeaders();
      res.write('\uFEFF');
      res.write(formatCsvRow(['EntryDate', 'Labour', 'Gher', 'Item', 'Quantity', 'WageRupees']));

      const cursor = KachiBharayeeEntry.find(filter)
        .populate({ path: 'labourId', select: 'name', match: { kilnId } })
        .populate({ path: 'gherId', select: 'name', match: { kilnId } })
        .populate({ path: 'productItemId', select: 'nameEn', match: { kilnId } })
        .sort({ entryDate: -1 })
        .lean()
        .cursor({ batchSize: 500 });
      const streamed = await streamCursorRows(res, cursor, (e) => {
        totalQty += BigInt(e.quantity || 0);
        totalWagePaise += BigInt(e.wagePaise || 0);
        return [
          e.entryDate,
          e.labourId?.name || '',
          e.gherId?.name || '',
          e.productItemId?.nameEn || '',
          e.quantity,
          paiseToRupeesString(e.wagePaise || 0),
        ];
      });
      rowCount = streamed.rowCount;
      if (!streamed.aborted) {
        res.write(formatCsvRow(['TOTAL', '', '', '', String(totalQty), paiseToRupeesString(totalWagePaise)]));
      }
    } else if (dataset === 'nikashi') {
      const filter = { kilnId, ...dateFilter };
      assertRowCap(await NikashiEntry.countDocuments(filter));
      let totalQty = 0n;
      let totalWagePaise = 0n;

      setCsvHeaders();
      res.write('\uFEFF');
      res.write(formatCsvRow(['EntryDate', 'Labour', 'Gher', 'Chakka', 'Item', 'Quantity', 'WageRupees']));

      const cursor = NikashiEntry.find(filter)
        .populate({ path: 'labourId', select: 'name', match: { kilnId } })
        .populate({ path: 'gherId', select: 'name', match: { kilnId } })
        .populate({ path: 'chakkaId', select: 'name', match: { kilnId } })
        .populate({ path: 'productItemId', select: 'nameEn', match: { kilnId } })
        .sort({ entryDate: -1 })
        .lean()
        .cursor({ batchSize: 500 });
      const streamed = await streamCursorRows(res, cursor, (e) => {
        totalQty += BigInt(e.quantity || 0);
        totalWagePaise += BigInt(e.wagePaise || 0);
        return [
          e.entryDate,
          e.labourId?.name || '',
          e.gherId?.name || '',
          e.chakkaId?.name || '',
          e.productItemId?.nameEn || '',
          e.quantity,
          paiseToRupeesString(e.wagePaise || 0),
        ];
      });
      rowCount = streamed.rowCount;
      if (!streamed.aborted) {
        res.write(formatCsvRow(['TOTAL', '', '', '', '', String(totalQty), paiseToRupeesString(totalWagePaise)]));
      }
    } else if (dataset === 'kharaba') {
      const filter = { kilnId, ...dateFilter };
      assertRowCap(await KharabaEntry.countDocuments(filter));
      let totalQty = 0n;

      setCsvHeaders();
      res.write('\uFEFF');
      res.write(formatCsvRow(['EntryDate', 'Stage', 'Reason', 'Item', 'Quantity', 'Note']));

      const cursor = KharabaEntry.find(filter)
        .populate({ path: 'productItemId', select: 'nameEn', match: { kilnId } })
        .sort({ entryDate: -1 })
        .lean()
        .cursor({ batchSize: 500 });
      const streamed = await streamCursorRows(res, cursor, (e) => {
        totalQty += BigInt(e.quantity || 0);
        return [e.entryDate, e.stage, e.reason, e.productItemId?.nameEn || '', e.quantity, e.note || ''];
      });
      rowCount = streamed.rowCount;
      if (!streamed.aborted) {
        res.write(formatCsvRow(['TOTAL', '', '', '', String(totalQty), '']));
      }
    } else if (dataset === 'sales' || dataset === 'sales-register') {
      const filter = { kilnId, ...dateFilter };
      assertRowCap(await Sale.countDocuments(filter));
      let totalBricks = 0n;
      let totalPaise = 0n;
      let totalReceivedPaise = 0n;
      let totalDiscountPaise = 0n;

      setCsvHeaders();
      res.write('\uFEFF');
      res.write(formatCsvRow(['EntryDate', 'Party', 'VehicleNo', 'TotalBricks', 'TotalRupees', 'ReceivedNowRupees', 'DiscountRupees']));

      const cursor = Sale.find(filter)
        .populate({ path: 'partyId', select: 'name', match: { kilnId } })
        .sort({ entryDate: -1 })
        .lean()
        .cursor({ batchSize: 500 });
      const streamed = await streamCursorRows(res, cursor, (s) => {
        const bricks = (s.lines || []).reduce((sum, l) => sum + BigInt(l.quantity || 0), 0n);
        totalBricks += bricks;
        totalPaise += BigInt(s.totalPaise || 0);
        totalReceivedPaise += BigInt(s.receivedNowPaise || 0);
        totalDiscountPaise += BigInt(s.discountPaise || 0);
        return [
          s.entryDate,
          s.partyId?.name || '',
          s.vehicleNo || '',
          String(bricks),
          paiseToRupeesString(s.totalPaise || 0),
          paiseToRupeesString(s.receivedNowPaise || 0),
          paiseToRupeesString(s.discountPaise || 0),
        ];
      });
      rowCount = streamed.rowCount;
      if (!streamed.aborted) {
        res.write(
          formatCsvRow([
            'TOTAL',
            '',
            '',
            String(totalBricks),
            paiseToRupeesString(totalPaise),
            paiseToRupeesString(totalReceivedPaise),
            paiseToRupeesString(totalDiscountPaise),
          ])
        );
      }
    } else if (dataset === 'transactions' || dataset === 'party-ledger') {
      const filter = { kilnId, ...dateFilter };
      if (dataset === 'party-ledger') filter.accountType = 'party';
      assertRowCap(await Transaction.countDocuments(filter));
      let totalDebit = 0n;
      let totalCredit = 0n;

      setCsvHeaders();
      res.write('\uFEFF');
      res.write(formatCsvRow(['EntryDate', 'AccountType', 'LedgerRole', 'RefType', 'DebitRupees', 'CreditRupees', 'Mode', 'Narration']));

      const cursor = Transaction.find(filter)
        .sort({ entryDate: -1, createdAt: -1 })
        .lean()
        .cursor({ batchSize: 500 });
      const streamed = await streamCursorRows(res, cursor, (t) => {
        totalDebit += BigInt(t.debitPaise || 0);
        totalCredit += BigInt(t.creditPaise || 0);
        const roleCol = t.ledgerRole || (t.accountType === 'party' ? 'customer' : '');
        return [
          t.entryDate,
          t.accountType,
          roleCol,
          t.refType,
          paiseToRupeesString(t.debitPaise || 0),
          paiseToRupeesString(t.creditPaise || 0),
          t.mode || '',
          t.narration || '',
        ];
      });
      rowCount = streamed.rowCount;
      if (!streamed.aborted) {
        res.write(formatCsvRow(['TOTAL', '', '', '', paiseToRupeesString(totalDebit), paiseToRupeesString(totalCredit), '', '']));
      }
    } else if (dataset === 'stock-ledger') {
      const filter = { kilnId, ...dateFilter };
      assertRowCap(await StockMovement.countDocuments(filter));
      let totalQty = 0n;

      setCsvHeaders();
      res.write('\uFEFF');
      res.write(formatCsvRow(['EntryDate', 'StockType', 'Item', 'Chakka', 'MovementType', 'Quantity', 'Reason']));

      const cursor = StockMovement.find(filter)
        .populate({ path: 'productItemId', select: 'nameEn', match: { kilnId } })
        .populate({ path: 'chakkaId', select: 'name', match: { kilnId } })
        .sort({ entryDate: -1, createdAt: -1 })
        .lean()
        .cursor({ batchSize: 500 });
      const streamed = await streamCursorRows(res, cursor, (m) => {
        totalQty += BigInt(m.quantity || 0);
        return [
          m.entryDate,
          m.stockType,
          m.productItemId?.nameEn || '',
          m.chakkaId?.name || '',
          m.movementType,
          m.quantity,
          m.reason || '',
        ];
      });
      rowCount = streamed.rowCount;
      if (!streamed.aborted) {
        res.write(formatCsvRow(['TOTAL', '', '', '', '', String(totalQty), '']));
      }
    } else if (dataset === 'stock-summary') {
      const rows = await StockMovement.aggregate([
        { $match: { kilnId, isDeleted: false } },
        {
          $group: {
            _id: { stockType: '$stockType', productItemId: '$productItemId', chakkaId: '$chakkaId' },
            quantity: { $sum: '$quantity' },
          },
        },
        { $lookup: { from: 'productitems', localField: '_id.productItemId', foreignField: '_id', as: 'item' } },
        { $lookup: { from: 'chakkas', localField: '_id.chakkaId', foreignField: '_id', as: 'chakka' } },
        { $sort: { '_id.stockType': 1 } },
      ]);
      assertRowCap(rows.length);
      let totalQty = 0n;
      setCsvHeaders();
      res.write('\uFEFF');
      res.write(formatCsvRow(['StockType', 'Item', 'Chakka', 'Quantity']));
      for (const r of rows) {
        totalQty += BigInt(r.quantity || 0);
        res.write(formatCsvRow([
          r._id.stockType,
          r.item?.[0]?.nameEn || '',
          r.chakka?.[0]?.name || '',
          r.quantity,
        ]));
        rowCount += 1;
      }
      res.write(formatCsvRow(['TOTAL', '', '', String(totalQty)]));
    } else if (dataset === 'parties-outstanding') {
      const parties = await Party.find({ kilnId }).sort({ name: 1 }).lean();
      assertRowCap(parties.length);
      const roleBalances = await computePartyRoleBalancesMap(kilnId, parties);

      let totalCustOpening = 0n;
      let totalCustReceivable = 0n;
      let totalCustAdvance = 0n;
      let totalSupOpening = 0n;
      let totalSupPayable = 0n;
      let totalSupAdvance = 0n;

      setCsvHeaders();
      res.write('\uFEFF');
      res.write(
        formatCsvRow([
          'Name',
          'Mobile',
          'Village',
          'Type',
          'CustomerOpeningRupees',
          'CustomerReceivableRupees',
          'CustomerAdvanceRupees',
          'SupplierOpeningRupees',
          'SupplierPayableRupees',
          'SupplierAdvanceRupees',
        ])
      );

      for (const p of parties) {
        const { customerBalancePaise, supplierBalancePaise } = roleBalances.get(String(p._id)) || {
          customerBalancePaise: 0,
          supplierBalancePaise: 0,
        };
        const isCust = p.partyType === 'customer' || p.partyType === 'both';
        const isSup = p.partyType === 'supplier' || p.partyType === 'both';

        const custOpening = isCust ? BigInt(p.openingBalancePaise || 0) : 0n;
        const custRec = isCust && customerBalancePaise > 0 ? BigInt(customerBalancePaise) : 0n;
        const custAdv = isCust && customerBalancePaise < 0 ? BigInt(Math.abs(customerBalancePaise)) : 0n;

        const supOpening = isSup ? BigInt(p.supplierOpeningBalancePaise || 0) : 0n;
        const supPay = isSup && supplierBalancePaise < 0 ? BigInt(Math.abs(supplierBalancePaise)) : 0n;
        const supAdv = isSup && supplierBalancePaise > 0 ? BigInt(supplierBalancePaise) : 0n;

        totalCustOpening += custOpening;
        totalCustReceivable += custRec;
        totalCustAdvance += custAdv;
        totalSupOpening += supOpening;
        totalSupPayable += supPay;
        totalSupAdvance += supAdv;

        res.write(
          formatCsvRow([
            p.name,
            p.mobile || '',
            p.village || '',
            p.partyType,
            paiseToRupeesString(custOpening),
            paiseToRupeesString(custRec),
            paiseToRupeesString(custAdv),
            paiseToRupeesString(supOpening),
            paiseToRupeesString(supPay),
            paiseToRupeesString(supAdv),
          ])
        );
        rowCount += 1;
      }
      res.write(
        formatCsvRow([
          'TOTAL',
          '',
          '',
          '',
          paiseToRupeesString(totalCustOpening),
          paiseToRupeesString(totalCustReceivable),
          paiseToRupeesString(totalCustAdvance),
          paiseToRupeesString(totalSupOpening),
          paiseToRupeesString(totalSupPayable),
          paiseToRupeesString(totalSupAdvance),
        ])
      );
    } else if (dataset === 'jalayee') {
      const filter = { kilnId, ...dateFilter };
      assertRowCap(await JalayeeEntry.countDocuments(filter));
      let totalMilli = 0n;
      let totalCostPaise = 0n;

      setCsvHeaders();
      res.write('\uFEFF');
      res.write(formatCsvRow(['EntryDate', 'Gher', 'FuelType', 'Stage', 'QuantityMilli', 'Unit', 'CostRupees', 'Note']));

      const cursor = JalayeeEntry.find(filter)
        .populate({ path: 'gherId', select: 'name', match: { kilnId } })
        .populate({ path: 'fuelTypeId', select: 'nameEn', match: { kilnId } })
        .sort({ entryDate: -1 })
        .lean()
        .cursor({ batchSize: 500 });
      const streamed = await streamCursorRows(res, cursor, (e) => {
        totalMilli += BigInt(e.fuelQuantityMilli || 0);
        totalCostPaise += BigInt(e.fuelCostPaise || 0);
        return [
          e.entryDate,
          e.gherId?.name || '',
          e.fuelTypeId?.nameEn || '',
          e.stage,
          e.fuelQuantityMilli,
          e.fuelUnit,
          paiseToRupeesString(e.fuelCostPaise || 0),
          e.note || '',
        ];
      });
      rowCount = streamed.rowCount;
      if (!streamed.aborted) {
        res.write(formatCsvRow(['TOTAL', '', '', '', String(totalMilli), '', paiseToRupeesString(totalCostPaise), '']));
      }
    } else if (dataset === 'mitti') {
      const filter = { kilnId, ...dateFilter };
      assertRowCap(await MittiEntry.countDocuments(filter));
      let totalMilli = 0n;
      let totalCostPaise = 0n;

      setCsvHeaders();
      res.write('\uFEFF');
      res.write(formatCsvRow(['EntryDate', 'Source', 'Material', 'QuantityMilli', 'Unit', 'CostRupees', 'Note']));

      const cursor = MittiEntry.find(filter)
        .populate({ path: 'mittiSourceId', select: 'name', match: { kilnId } })
        .sort({ entryDate: -1 })
        .lean()
        .cursor({ batchSize: 500 });
      const streamed = await streamCursorRows(res, cursor, (e) => {
        totalMilli += BigInt(e.quantityMilli || 0);
        totalCostPaise += BigInt(e.costPaise || 0);
        return [
          e.entryDate,
          e.mittiSourceId?.name || '',
          e.materialType,
          e.quantityMilli,
          e.unit,
          paiseToRupeesString(e.costPaise || 0),
          e.note || '',
        ];
      });
      rowCount = streamed.rowCount;
      if (!streamed.aborted) {
        res.write(formatCsvRow(['TOTAL', '', '', String(totalMilli), '', paiseToRupeesString(totalCostPaise), '']));
      }
    } else if (dataset === 'raw-materials') {
      const materials = await RawMaterial.find({ kilnId }).sort({ category: 1, nameEn: 1 }).lean();
      assertRowCap(materials.length);
      const balanceMap = await computeRawMaterialBalanceMap(
        kilnId,
        materials.map((m) => m._id)
      );
      let totalBalanceMilli = 0n;

      setCsvHeaders();
      res.write('\uFEFF');
      res.write(
        formatCsvRow([
          'NameHi',
          'NameEn',
          'Category',
          'BaseUnit',
          'ReorderLevelMilli',
          'CurrentBalanceMilli',
          'IsLowStock',
          'IsActive',
        ])
      );

      for (const m of materials) {
        const bal = balanceMap.get(String(m._id)) || 0;
        totalBalanceMilli += BigInt(bal);
        const isLow =
          m.reorderLevelMilli !== null &&
          m.reorderLevelMilli !== undefined &&
          bal <= m.reorderLevelMilli;
        res.write(
          formatCsvRow([
            m.nameHi,
            m.nameEn,
            m.category,
            m.baseUnit,
            m.reorderLevelMilli ?? '',
            bal,
            isLow ? 'true' : 'false',
            m.isActive ? 'true' : 'false',
          ])
        );
        rowCount += 1;
      }
      res.write(formatCsvRow(['TOTAL', '', '', '', '', String(totalBalanceMilli), '', '']));
    } else if (dataset === 'raw-stock-ledger') {
      const filter = { kilnId, ...dateFilter };
      assertRowCap(await RawMaterialMovement.countDocuments(filter));
      let totalSignedMilli = 0n;

      setCsvHeaders();
      res.write('\uFEFF');
      res.write(
        formatCsvRow([
          'EntryDate',
          'Material',
          'MovementType',
          'SignedQuantityMilli',
          'BaseUnit',
          'OriginalQuantityMilli',
          'OriginalUnit',
          'Gher',
          'RefType',
          'Reason',
        ])
      );

      const cursor = RawMaterialMovement.find(filter)
        .populate({ path: 'rawMaterialId', select: 'nameEn baseUnit', match: { kilnId } })
        .populate({ path: 'gherId', select: 'name', match: { kilnId } })
        .sort({ entryDate: -1, createdAt: -1 })
        .lean()
        .cursor({ batchSize: 500 });
      const streamed = await streamCursorRows(res, cursor, (mv) => {
        totalSignedMilli += BigInt(mv.quantityMilli || 0);
        return [
          mv.entryDate,
          mv.rawMaterialId?.nameEn || '',
          mv.movementType,
          mv.quantityMilli,
          mv.rawMaterialId?.baseUnit || '',
          mv.originalQuantityMilli,
          mv.originalUnit,
          mv.gherId?.name || '',
          mv.refType || '',
          mv.reason || '',
        ];
      });
      rowCount = streamed.rowCount;
      if (!streamed.aborted) {
        res.write(formatCsvRow(['TOTAL', '', '', String(totalSignedMilli), '', '', '', '', '', '']));
      }
    } else if (dataset === 'purchases') {
      const filter = { kilnId, ...dateFilter };
      const purchases = await Purchase.find(filter)
        .populate({ path: 'supplierId', select: 'name', match: { kilnId } })
        .populate({ path: 'lines.rawMaterialId', select: 'nameEn', match: { kilnId } })
        .sort({ entryDate: -1, createdAt: -1 })
        .lean();
      const totalLineRows = purchases.reduce((sum, p) => sum + (p.lines?.length || 1), 0);
      assertRowCap(totalLineRows);

      let totalLinePaise = 0n;
      let totalOtherPaise = 0n;
      let totalPaidPaise = 0n;
      let totalPurchasePaise = 0n;

      setCsvHeaders();
      res.write('\uFEFF');
      res.write(
        formatCsvRow([
          'EntryDate',
          'BillNumber',
          'Supplier',
          'Status',
          'RawMaterial',
          'OriginalQuantityMilli',
          'OriginalUnit',
          'BaseQuantityMilli',
          'BaseUnit',
          'RatePerUnitRupees',
          'LineTotalRupees',
          'OtherChargesRupees',
          'PaidNowRupees',
          'PurchaseTotalRupees',
        ])
      );

      for (const p of purchases) {
        const lines = p.lines || [];
        lines.forEach((l, idx) => {
          const isFirst = idx === 0;
          totalLinePaise += BigInt(l.lineTotalPaise || 0);
          if (isFirst) {
            totalOtherPaise += BigInt(p.otherChargesPaise || 0);
            totalPaidPaise += BigInt(p.paidNowPaise || 0);
            totalPurchasePaise += BigInt(p.totalPaise || 0);
          }
          res.write(
            formatCsvRow([
              p.entryDate,
              p.billNumber || '',
              p.supplierId?.name || '',
              p.status,
              l.rawMaterialId?.nameEn || '',
              l.originalQuantityMilli,
              l.originalUnit,
              l.baseQuantityMilli,
              l.baseUnit,
              paiseToRupeesString(l.ratePerUnitPaise || 0),
              paiseToRupeesString(l.lineTotalPaise || 0),
              isFirst ? paiseToRupeesString(p.otherChargesPaise || 0) : '',
              isFirst ? paiseToRupeesString(p.paidNowPaise || 0) : '',
              isFirst ? paiseToRupeesString(p.totalPaise || 0) : '',
            ])
          );
          rowCount += 1;
        });
      }
      res.write(
        formatCsvRow([
          'TOTAL',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          paiseToRupeesString(totalLinePaise),
          paiseToRupeesString(totalOtherPaise),
          paiseToRupeesString(totalPaidPaise),
          paiseToRupeesString(totalPurchasePaise),
        ])
      );
    }

    await recordAudit({
      kilnId,
      actorId: req.user._id,
      action: 'export',
      entity: 'Export',
      entityId: kilnId,
      meta: { dataset, from: from || null, to: to || null, rowCount },
    });

    return res.end();
  } catch (err) {
    if (res.headersSent) {
      console.error('Export stream error:', err);
      return res.destroy(err);
    }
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
      rawMaterials,
      rawMaterialMovements,
      purchases,
      lastBackupAudit,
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
      RawMaterial.countDocuments({ kilnId }),
      RawMaterialMovement.countDocuments({ kilnId }),
      Purchase.countDocuments({ kilnId }),
      AuditLog.findOne({ kilnId, entity: 'Backup', action: 'export' })
        .sort({ createdAt: -1 })
        .lean(),
    ]);

    const lastBackupAt = lastBackupAudit ? lastBackupAudit.createdAt : null;
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    const needsBackupReminder =
      !lastBackupAt || Date.now() - new Date(lastBackupAt).getTime() > sevenDaysMs;

    return res.json({
      success: true,
      data: {
        kiln,
        lastBackupAt,
        lastBackupConsistency: lastBackupAudit?.meta?.consistency || null,
        needsBackupReminder,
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
          rawMaterials,
          rawMaterialMovements,
          purchases,
        },
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/backup/zip', requireRole('owner'), async (req, res, next) => {
  const kilnId = req.kilnId;
  const maxPerHour = getEnv().rateLimits.backupMax;
  const abortController = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) {
      abortController.abort();
    }
  });

  try {
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    const recentBackups = await AuditLog.countDocuments({
      kilnId,
      entity: 'Backup',
      action: 'export',
      createdAt: { $gte: oneHourAgo },
    });

    if (recentBackups >= maxPerHour) {
      return res.status(429).json({
        success: false,
        error: {
          code: 'BACKUP_RATE_LIMIT',
          message: 'एक घंटे में अधिकतम 3 बैकअप लिए जा सकते हैं / Maximum 3 backups per hour allowed',
        },
      });
    }

    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    res.set('Cache-Control', 'no-store');
    res.set('Content-Type', 'application/zip');
    res.set('Content-Disposition', `attachment; filename="bhatta-backup-${today}.zip"`);

    const manifest = await streamKilnBackupZip({
      kilnId,
      outputStream: res,
      signal: abortController.signal,
    });

    if (!abortController.signal.aborted) {
      await recordAudit({
        kilnId,
        actorId: req.user._id,
        action: 'export',
        entity: 'Backup',
        entityId: kilnId,
        meta: {
          schemaVersion: manifest.schemaVersion,
          consistency: manifest.consistency,
          counts: manifest.counts,
        },
      });
    }
    return undefined;
  } catch (err) {
    if (abortController.signal.aborted) {
      return undefined;
    }
    if (res.headersSent) {
      console.error('Backup stream error:', err);
      return res.destroy(err);
    }
    return next(err);
  }
});

module.exports = router;
