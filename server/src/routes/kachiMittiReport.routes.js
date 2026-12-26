const express = require('express');
const mongoose = require('mongoose');
const { KachiBharayeeEntry } = require('../models/KachiBharayeeEntry');
const { MittiEntry } = require('../models/MittiEntry');
const { Labour } = require('../models/Labour');
const { authenticate } = require('../middleware/auth');
const { scopeToKiln } = require('../middleware/tenantScope');
const { requireRole } = require('../middleware/roles');
const { getTodayIST } = require('../services/ledger.service');

const router = express.Router();

router.use(authenticate, scopeToKiln, requireRole('owner', 'accountant'));

router.get('/kachi-bharayee/daily', async (req, res, next) => {
  try {
    const date = req.query.date ? String(req.query.date) : getTodayIST();
    const kilnObjId = new mongoose.Types.ObjectId(req.kilnId);

    const [totals, byLabour, byGher, byItem] = await Promise.all([
      KachiBharayeeEntry.aggregate([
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
      KachiBharayeeEntry.aggregate([
        { $match: { kilnId: kilnObjId, entryDate: date } },
        {
          $group: {
            _id: '$labourId',
            totalBricks: { $sum: '$quantity' },
            totalWagePaise: { $sum: '$wagePaise' },
          },
        },
        {
          $lookup: {
            from: Labour.collection.name,
            localField: '_id',
            foreignField: '_id',
            as: 'labour',
          },
        },
        { $unwind: { path: '$labour', preserveNullAndEmptyArrays: true } },
        {
          $project: {
            labourId: '$_id',
            name: '$labour.name',
            totalBricks: 1,
            totalWagePaise: 1,
          },
        },
        { $sort: { totalBricks: -1 } },
      ]),
      KachiBharayeeEntry.aggregate([
        { $match: { kilnId: kilnObjId, entryDate: date } },
        {
          $group: {
            _id: '$gherId',
            totalBricks: { $sum: '$quantity' },
            totalWagePaise: { $sum: '$wagePaise' },
          },
        },
        {
          $lookup: {
            from: 'ghers',
            localField: '_id',
            foreignField: '_id',
            as: 'gher',
          },
        },
        { $unwind: { path: '$gher', preserveNullAndEmptyArrays: true } },
        {
          $project: {
            gherId: '$_id',
            name: '$gher.name',
            totalBricks: 1,
            totalWagePaise: 1,
          },
        },
        { $sort: { totalBricks: -1 } },
      ]),
      KachiBharayeeEntry.aggregate([
        { $match: { kilnId: kilnObjId, entryDate: date } },
        {
          $group: {
            _id: '$productItemId',
            totalBricks: { $sum: '$quantity' },
            totalWagePaise: { $sum: '$wagePaise' },
          },
        },
        {
          $lookup: {
            from: 'productitems',
            localField: '_id',
            foreignField: '_id',
            as: 'item',
          },
        },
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
        byItem,
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/kachi-bharayee/by-labour', async (req, res, next) => {
  try {
    const today = getTodayIST();
    const fromDate = req.query.from ? String(req.query.from) : today;
    const toDate = req.query.to ? String(req.query.to) : today;
    const kilnObjId = new mongoose.Types.ObjectId(req.kilnId);

    const rows = await KachiBharayeeEntry.aggregate([
      {
        $match: {
          kilnId: kilnObjId,
          entryDate: { $gte: fromDate, $lte: toDate },
        },
      },
      {
        $group: {
          _id: '$labourId',
          totalBricks: { $sum: '$quantity' },
          totalWagePaise: { $sum: '$wagePaise' },
          entryCount: { $sum: 1 },
        },
      },
      {
        $lookup: {
          from: Labour.collection.name,
          localField: '_id',
          foreignField: '_id',
          as: 'labour',
        },
      },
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

    return res.json({
      success: true,
      data: { from: fromDate, to: toDate, rows },
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/mitti/summary', async (req, res, next) => {
  try {
    const today = getTodayIST();
    const fromDate = req.query.from ? String(req.query.from) : today;
    const toDate = req.query.to ? String(req.query.to) : today;
    const kilnObjId = new mongoose.Types.ObjectId(req.kilnId);

    // Group strictly by source x materialType x unit (never adding different units together)
    const rows = await MittiEntry.aggregate([
      {
        $match: {
          kilnId: kilnObjId,
          entryDate: { $gte: fromDate, $lte: toDate },
        },
      },
      {
        $group: {
          _id: {
            mittiSourceId: '$mittiSourceId',
            materialType: '$materialType',
            unit: '$unit',
          },
          totalQuantityMilli: { $sum: '$quantityMilli' },
          totalCostPaise: { $sum: { $ifNull: ['$costPaise', 0] } },
          entryCount: { $sum: 1 },
        },
      },
      {
        $lookup: {
          from: 'mittisources',
          localField: '_id.mittiSourceId',
          foreignField: '_id',
          as: 'source',
        },
      },
      { $unwind: { path: '$source', preserveNullAndEmptyArrays: true } },
      {
        $project: {
          mittiSourceId: '$_id.mittiSourceId',
          sourceName: '$source.name',
          materialType: '$_id.materialType',
          unit: '$_id.unit',
          totalQuantityMilli: 1,
          totalCostPaise: 1,
          entryCount: 1,
          _id: 0,
        },
      },
      { $sort: { sourceName: 1, materialType: 1, unit: 1 } },
    ]);

    return res.json({
      success: true,
      data: { from: fromDate, to: toDate, rows },
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
