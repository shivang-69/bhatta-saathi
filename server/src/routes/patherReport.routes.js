const express = require('express');
const mongoose = require('mongoose');
const { PatherEntry } = require('../models/PatherEntry');
const { Labour } = require('../models/Labour');
const { authenticate } = require('../middleware/auth');
const { scopeToKiln } = require('../middleware/tenantScope');
const { requireRole } = require('../middleware/roles');
const { getTodayIST } = require('../services/ledger.service');

const router = express.Router();

router.use(authenticate, scopeToKiln, requireRole('owner', 'accountant'));

router.get('/daily', async (req, res, next) => {
  try {
    const date = req.query.date ? String(req.query.date) : getTodayIST();
    const kilnObjId = new mongoose.Types.ObjectId(req.kilnId);

    const [totals, byLabour, byAgent, byLocation, byItem] = await Promise.all([
      PatherEntry.aggregate([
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
      PatherEntry.aggregate([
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
      PatherEntry.aggregate([
        { $match: { kilnId: kilnObjId, entryDate: date, agentId: { $ne: null } } },
        {
          $group: {
            _id: '$agentId',
            totalBricks: { $sum: '$quantity' },
            totalWagePaise: { $sum: '$wagePaise' },
          },
        },
        {
          $lookup: {
            from: Labour.collection.name,
            localField: '_id',
            foreignField: '_id',
            as: 'agent',
          },
        },
        { $unwind: { path: '$agent', preserveNullAndEmptyArrays: true } },
        {
          $project: {
            agentId: '$_id',
            name: '$agent.name',
            totalBricks: 1,
            totalWagePaise: 1,
          },
        },
        { $sort: { totalBricks: -1 } },
      ]),
      PatherEntry.aggregate([
        { $match: { kilnId: kilnObjId, entryDate: date } },
        {
          $group: {
            _id: '$patherLocationId',
            totalBricks: { $sum: '$quantity' },
            totalWagePaise: { $sum: '$wagePaise' },
          },
        },
        {
          $lookup: {
            from: 'patherlocations',
            localField: '_id',
            foreignField: '_id',
            as: 'location',
          },
        },
        { $unwind: { path: '$location', preserveNullAndEmptyArrays: true } },
        {
          $project: {
            patherLocationId: '$_id',
            name: '$location.name',
            totalBricks: 1,
            totalWagePaise: 1,
          },
        },
        { $sort: { totalBricks: -1 } },
      ]),
      PatherEntry.aggregate([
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
        byAgent,
        byLocation,
        byItem,
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/by-labour', async (req, res, next) => {
  try {
    const today = getTodayIST();
    const fromDate = req.query.from ? String(req.query.from) : today;
    const toDate = req.query.to ? String(req.query.to) : today;
    const kilnObjId = new mongoose.Types.ObjectId(req.kilnId);

    const rows = await PatherEntry.aggregate([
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
      data: {
        from: fromDate,
        to: toDate,
        rows,
      },
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
