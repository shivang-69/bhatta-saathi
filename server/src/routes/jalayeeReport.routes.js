const express = require('express');
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const { Kiln } = require('../models/Kiln');
const { JalayeeEntry } = require('../models/JalayeeEntry');
const { KachiBharayeeEntry } = require('../models/KachiBharayeeEntry');
const { authenticate } = require('../middleware/auth');
const { scopeToKiln } = require('../middleware/tenantScope');
const { requireRole } = require('../middleware/roles');
const { getTodayIST } = require('../services/ledger.service');

const router = express.Router();

router.use(authenticate, scopeToKiln, requireRole('owner', 'accountant'));

async function validateReportRange(kilnId, fromDate, toDate) {
  if (fromDate > toDate) {
    throw new AppError('from date cannot be after to date', 400, 'INVALID_DATE_RANGE');
  }
  const kiln = await Kiln.findById(kilnId).select('settings.maxReportRangeDays').lean();
  const maxDays = kiln?.settings?.maxReportRangeDays ?? 366;
  const days =
    Math.round((Date.parse(`${toDate}T00:00:00Z`) - Date.parse(`${fromDate}T00:00:00Z`)) / 86400000) +
    1;
  if (days > maxDays) {
    throw new AppError(
      `Report date range cannot exceed ${maxDays} days`,
      400,
      'REPORT_RANGE_TOO_LARGE'
    );
  }
}

router.get('/daily', async (req, res, next) => {
  try {
    const date = req.query.date ? String(req.query.date) : getTodayIST();
    const kilnObjId = new mongoose.Types.ObjectId(req.kilnId);

    const [byGher, byFuel] = await Promise.all([
      JalayeeEntry.aggregate([
        { $match: { kilnId: kilnObjId, entryDate: date } },
        {
          $group: {
            _id: { gherId: '$gherId', fuelUnit: '$fuelUnit' },
            totalFuelMilli: { $sum: '$fuelQuantityMilli' },
            totalCostPaise: { $sum: { $ifNull: ['$fuelCostPaise', 0] } },
            entryCount: { $sum: 1 },
          },
        },
        { $lookup: { from: 'ghers', localField: '_id.gherId', foreignField: '_id', as: 'gher' } },
        { $unwind: { path: '$gher', preserveNullAndEmptyArrays: true } },
        {
          $project: {
            gherId: '$_id.gherId',
            gherName: '$gher.name',
            fuelUnit: '$_id.fuelUnit',
            totalFuelMilli: 1,
            totalCostPaise: 1,
            entryCount: 1,
            _id: 0,
          },
        },
        { $sort: { gherName: 1, fuelUnit: 1 } },
      ]),
      JalayeeEntry.aggregate([
        { $match: { kilnId: kilnObjId, entryDate: date } },
        {
          $group: {
            _id: { fuelTypeId: '$fuelTypeId', fuelUnit: '$fuelUnit' },
            totalFuelMilli: { $sum: '$fuelQuantityMilli' },
            totalCostPaise: { $sum: { $ifNull: ['$fuelCostPaise', 0] } },
            entryCount: { $sum: 1 },
          },
        },
        {
          $lookup: {
            from: 'fueltypes',
            localField: '_id.fuelTypeId',
            foreignField: '_id',
            as: 'fuel',
          },
        },
        { $unwind: { path: '$fuel', preserveNullAndEmptyArrays: true } },
        {
          $project: {
            fuelTypeId: '$_id.fuelTypeId',
            nameHi: '$fuel.nameHi',
            nameEn: '$fuel.nameEn',
            fuelUnit: '$_id.fuelUnit',
            totalFuelMilli: 1,
            totalCostPaise: 1,
            entryCount: 1,
            _id: 0,
          },
        },
        { $sort: { nameEn: 1, fuelUnit: 1 } },
      ]),
    ]);

    return res.json({ success: true, data: { date, byGher, byFuel } });
  } catch (err) {
    return next(err);
  }
});

router.get('/fuel-summary', async (req, res, next) => {
  try {
    const today = getTodayIST();
    const fromDate = req.query.from ? String(req.query.from) : today;
    const toDate = req.query.to ? String(req.query.to) : today;
    await validateReportRange(req.kilnId, fromDate, toDate);

    const kilnObjId = new mongoose.Types.ObjectId(req.kilnId);
    const rows = await JalayeeEntry.aggregate([
      { $match: { kilnId: kilnObjId, entryDate: { $gte: fromDate, $lte: toDate } } },
      {
        $group: {
          _id: { fuelTypeId: '$fuelTypeId', fuelUnit: '$fuelUnit' },
          totalFuelMilli: { $sum: '$fuelQuantityMilli' },
          totalCostPaise: { $sum: { $ifNull: ['$fuelCostPaise', 0] } },
          entryCount: { $sum: 1 },
        },
      },
      {
        $lookup: {
          from: 'fueltypes',
          localField: '_id.fuelTypeId',
          foreignField: '_id',
          as: 'fuel',
        },
      },
      { $unwind: { path: '$fuel', preserveNullAndEmptyArrays: true } },
      {
        $project: {
          fuelTypeId: '$_id.fuelTypeId',
          nameHi: '$fuel.nameHi',
          nameEn: '$fuel.nameEn',
          fuelUnit: '$_id.fuelUnit',
          totalFuelMilli: 1,
          totalCostPaise: 1,
          entryCount: 1,
          _id: 0,
        },
      },
      { $sort: { nameEn: 1, fuelUnit: 1 } },
    ]);

    return res.json({ success: true, data: { from: fromDate, to: toDate, rows } });
  } catch (err) {
    return next(err);
  }
});

router.get('/fuel-per-thousand', async (req, res, next) => {
  try {
    const today = getTodayIST();
    const fromDate = req.query.from ? String(req.query.from) : today;
    const toDate = req.query.to ? String(req.query.to) : today;
    await validateReportRange(req.kilnId, fromDate, toDate);

    const kilnObjId = new mongoose.Types.ObjectId(req.kilnId);
    const [fuelRows, loadedRows] = await Promise.all([
      JalayeeEntry.aggregate([
        { $match: { kilnId: kilnObjId, entryDate: { $gte: fromDate, $lte: toDate } } },
        {
          $group: {
            _id: { gherId: '$gherId', fuelUnit: '$fuelUnit' },
            totalFuelMilli: { $sum: '$fuelQuantityMilli' },
          },
        },
        { $lookup: { from: 'ghers', localField: '_id.gherId', foreignField: '_id', as: 'gher' } },
        { $unwind: { path: '$gher', preserveNullAndEmptyArrays: true } },
        {
          $project: {
            gherId: { $toString: '$_id.gherId' },
            gherName: '$gher.name',
            fuelUnit: '$_id.fuelUnit',
            totalFuelMilli: 1,
            _id: 0,
          },
        },
      ]),
      KachiBharayeeEntry.aggregate([
        { $match: { kilnId: kilnObjId, entryDate: { $gte: fromDate, $lte: toDate } } },
        { $group: { _id: '$gherId', bricksLoaded: { $sum: '$quantity' } } },
        { $project: { gherId: { $toString: '$_id' }, bricksLoaded: 1, _id: 0 } },
      ]),
    ]);

    const bricksMap = new Map(loadedRows.map((b) => [b.gherId, b.bricksLoaded]));

    const rows = fuelRows.map((f) => {
      const bricksLoaded = bricksMap.get(f.gherId) || 0;
      let fuelQuantityMilliPerThousandBricks = null;
      if (bricksLoaded > 0) {
        const result =
          (BigInt(f.totalFuelMilli) * 1000n + BigInt(bricksLoaded) / 2n) / BigInt(bricksLoaded);
        fuelQuantityMilliPerThousandBricks = Number(result);
      }
      return {
        gherId: f.gherId,
        gherName: f.gherName,
        fuelUnit: f.fuelUnit,
        totalFuelMilli: f.totalFuelMilli,
        bricksLoaded,
        fuelQuantityMilliPerThousandBricks,
      };
    });

    return res.json({
      success: true,
      data: {
        from: fromDate,
        to: toDate,
        note: 'Ranges must cover whole firing cycles to be meaningful',
        rows,
      },
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
