const express = require('express');
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const { Kiln } = require('../models/Kiln');
const { NikashiEntry } = require('../models/NikashiEntry');
const { KharabaEntry } = require('../models/KharabaEntry');
const { Labour } = require('../models/Labour');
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

router.get('/nikashi/daily', async (req, res, next) => {
  try {
    const date = req.query.date ? String(req.query.date) : getTodayIST();
    const kilnObjId = new mongoose.Types.ObjectId(req.kilnId);

    const [totals, byLabour, byGher, byChakka, byGrade] = await Promise.all([
      NikashiEntry.aggregate([
        { $match: { kilnId: kilnObjId, entryDate: date } },
        {
          $group: {
            _id: null,
            totalBricks: { $sum: '$quantity' },
            totalWagePaise: { $sum: '$wagePaise' },
            entryCount: { $sum: 1 },
          },
        },
      ]),
      NikashiEntry.aggregate([
        { $match: { kilnId: kilnObjId, entryDate: date } },
        {
          $group: {
            _id: '$labourId',
            totalBricks: { $sum: '$quantity' },
            totalWagePaise: { $sum: '$wagePaise' },
          },
        },
        { $lookup: { from: Labour.collection.name, localField: '_id', foreignField: '_id', as: 'labour' } },
        { $unwind: { path: '$labour', preserveNullAndEmptyArrays: true } },
        { $project: { labourId: '$_id', name: '$labour.name', totalBricks: 1, totalWagePaise: 1 } },
        { $sort: { totalBricks: -1 } },
      ]),
      NikashiEntry.aggregate([
        { $match: { kilnId: kilnObjId, entryDate: date } },
        {
          $group: {
            _id: '$gherId',
            totalBricks: { $sum: '$quantity' },
            totalWagePaise: { $sum: '$wagePaise' },
          },
        },
        { $lookup: { from: 'ghers', localField: '_id', foreignField: '_id', as: 'gher' } },
        { $unwind: { path: '$gher', preserveNullAndEmptyArrays: true } },
        { $project: { gherId: '$_id', name: '$gher.name', totalBricks: 1, totalWagePaise: 1 } },
        { $sort: { totalBricks: -1 } },
      ]),
      NikashiEntry.aggregate([
        { $match: { kilnId: kilnObjId, entryDate: date, chakkaId: { $ne: null } } },
        {
          $group: {
            _id: '$chakkaId',
            totalBricks: { $sum: '$quantity' },
            totalWagePaise: { $sum: '$wagePaise' },
          },
        },
        { $lookup: { from: 'chakkas', localField: '_id', foreignField: '_id', as: 'chakka' } },
        { $unwind: { path: '$chakka', preserveNullAndEmptyArrays: true } },
        { $project: { chakkaId: '$_id', name: '$chakka.name', totalBricks: 1, totalWagePaise: 1 } },
        { $sort: { totalBricks: -1 } },
      ]),
      NikashiEntry.aggregate([
        { $match: { kilnId: kilnObjId, entryDate: date } },
        {
          $group: {
            _id: '$productItemId',
            totalBricks: { $sum: '$quantity' },
            totalWagePaise: { $sum: '$wagePaise' },
          },
        },
        { $lookup: { from: 'productitems', localField: '_id', foreignField: '_id', as: 'item' } },
        { $unwind: { path: '$item', preserveNullAndEmptyArrays: true } },
        {
          $project: {
            productItemId: '$_id',
            nameHi: '$item.nameHi',
            nameEn: '$item.nameEn',
            totalBricks: 1,
            totalWagePaise: 1,
          },
        },
        { $sort: { totalBricks: -1 } },
      ]),
    ]);

    return res.json({
      success: true,
      data: {
        date,
        summary: totals[0] || { totalBricks: 0, totalWagePaise: 0, entryCount: 0 },
        byLabour,
        byGher,
        byChakka,
        byGrade,
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/nikashi/by-labour', async (req, res, next) => {
  try {
    const today = getTodayIST();
    const fromDate = req.query.from ? String(req.query.from) : today;
    const toDate = req.query.to ? String(req.query.to) : today;
    await validateReportRange(req.kilnId, fromDate, toDate);

    const kilnObjId = new mongoose.Types.ObjectId(req.kilnId);
    const rows = await NikashiEntry.aggregate([
      { $match: { kilnId: kilnObjId, entryDate: { $gte: fromDate, $lte: toDate } } },
      {
        $group: {
          _id: '$labourId',
          totalBricks: { $sum: '$quantity' },
          totalWagePaise: { $sum: '$wagePaise' },
          entryCount: { $sum: 1 },
        },
      },
      { $lookup: { from: Labour.collection.name, localField: '_id', foreignField: '_id', as: 'labour' } },
      { $unwind: { path: '$labour', preserveNullAndEmptyArrays: true } },
      {
        $project: {
          labourId: '$_id',
          name: '$labour.name',
          totalBricks: 1,
          totalWagePaise: 1,
          entryCount: 1,
        },
      },
      { $sort: { totalBricks: -1 } },
    ]);

    return res.json({ success: true, data: { from: fromDate, to: toDate, rows } });
  } catch (err) {
    return next(err);
  }
});

router.get('/nikashi/grade-percentage', async (req, res, next) => {
  try {
    const today = getTodayIST();
    const fromDate = req.query.from ? String(req.query.from) : today;
    const toDate = req.query.to ? String(req.query.to) : today;
    await validateReportRange(req.kilnId, fromDate, toDate);

    const kilnObjId = new mongoose.Types.ObjectId(req.kilnId);
    const rawGrades = await NikashiEntry.aggregate([
      { $match: { kilnId: kilnObjId, entryDate: { $gte: fromDate, $lte: toDate } } },
      { $group: { _id: '$productItemId', totalBricks: { $sum: '$quantity' } } },
      { $lookup: { from: 'productitems', localField: '_id', foreignField: '_id', as: 'item' } },
      { $unwind: { path: '$item', preserveNullAndEmptyArrays: true } },
      {
        $project: {
          productItemId: { $toString: '$_id' },
          nameHi: '$item.nameHi',
          nameEn: '$item.nameEn',
          totalBricks: 1,
          _id: 0,
        },
      },
      { $sort: { productItemId: 1 } },
    ]);

    const totalBig = rawGrades.reduce((sum, g) => sum + BigInt(g.totalBricks), 0n);
    if (totalBig === 0n) {
      return res.json({
        success: true,
        data: { from: fromDate, to: toDate, totalBricks: 0, grades: [] },
      });
    }

    // Largest-remainder (Hamilton) integer basis points so sum === 10000
    const computed = rawGrades.map((g) => {
      const qtyBig = BigInt(g.totalBricks) * 10000n;
      return {
        ...g,
        basisPoints: Number(qtyBig / totalBig),
        remainder: qtyBig % totalBig,
      };
    });

    const currentSum = computed.reduce((s, g) => s + g.basisPoints, 0);
    let remaining = 10000 - currentSum;

    const order = computed
      .map((g, idx) => ({ idx, remainder: g.remainder, id: g.productItemId }))
      .sort((a, b) => (b.remainder > a.remainder ? 1 : b.remainder < a.remainder ? -1 : a.id.localeCompare(b.id)));

    for (let i = 0; i < remaining; i += 1) {
      computed[order[i].idx].basisPoints += 1;
    }

    const grades = computed
      .map(({ remainder, ...rest }) => rest)
      .sort((a, b) => b.totalBricks - a.totalBricks);

    return res.json({
      success: true,
      data: {
        from: fromDate,
        to: toDate,
        totalBricks: Number(totalBig),
        grades,
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/kharaba/summary', async (req, res, next) => {
  try {
    const today = getTodayIST();
    const fromDate = req.query.from ? String(req.query.from) : today;
    const toDate = req.query.to ? String(req.query.to) : today;
    await validateReportRange(req.kilnId, fromDate, toDate);

    const kilnObjId = new mongoose.Types.ObjectId(req.kilnId);
    // Group strictly by productItemId x stage x reason (never mixing different products)
    const rows = await KharabaEntry.aggregate([
      { $match: { kilnId: kilnObjId, entryDate: { $gte: fromDate, $lte: toDate } } },
      {
        $group: {
          _id: { productItemId: '$productItemId', stage: '$stage', reason: '$reason' },
          totalBricks: { $sum: '$quantity' },
          entryCount: { $sum: 1 },
        },
      },
      { $lookup: { from: 'productitems', localField: '_id.productItemId', foreignField: '_id', as: 'item' } },
      { $unwind: { path: '$item', preserveNullAndEmptyArrays: true } },
      {
        $project: {
          productItemId: '$_id.productItemId',
          nameHi: '$item.nameHi',
          nameEn: '$item.nameEn',
          stage: '$_id.stage',
          reason: '$_id.reason',
          totalBricks: 1,
          entryCount: 1,
          _id: 0,
        },
      },
      { $sort: { totalBricks: -1 } },
    ]);

    return res.json({ success: true, data: { from: fromDate, to: toDate, rows } });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
