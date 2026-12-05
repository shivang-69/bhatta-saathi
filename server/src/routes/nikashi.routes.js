const express = require('express');
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const { Kiln } = require('../models/Kiln');
const { Labour } = require('../models/Labour');
const { Gher } = require('../models/Gher');
const { Chakka } = require('../models/Chakka');
const { ProductItem } = require('../models/ProductItem');
const { NikashiEntry } = require('../models/NikashiEntry');
const { Transaction } = require('../models/Transaction');
const { authenticate } = require('../middleware/auth');
const { scopeToKiln } = require('../middleware/tenantScope');
const { requireRole } = require('../middleware/roles');
const { validate } = require('../middleware/validate');
const { recordAudit } = require('../services/audit.service');
const { getTodayIST, runAtomic, validateEntryDateForRole } = require('../services/ledger.service');
const {
  createProductionMovement,
  replaceProductionMovement,
  softDeleteProductionMovement,
  buildStockWarning,
} = require('../services/stock.service');
const { StockMovement } = require('../models/StockMovement');
const { computePerThousandWagePaise } = require('../utils/wage');
const { hashRequestPayload } = require('../utils/idempotency');
const {
  bulkNikashiSchema,
  updateNikashiSchema,
} = require('../validators/nikashiKharaba.validator');

const router = express.Router();

router.use(authenticate, scopeToKiln);

function diffDays(later, earlier) {
  return Math.round((Date.parse(`${later}T00:00:00Z`) - Date.parse(`${earlier}T00:00:00Z`)) / 86400000);
}

function validateEntryDate(entryDate, staleEntryDays = 30) {
  const today = getTodayIST();
  if (entryDate > today) {
    throw new AppError('Future entryDate is not allowed', 400, 'FUTURE_DATE_NOT_ALLOWED');
  }
  const ageDays = diffDays(today, entryDate);
  if (ageDays > staleEntryDays) {
    return { code: 'STALE_ENTRY_DATE', entryDate, ageDays, staleEntryDays };
  }
  return null;
}

function isLabourAllowedForNikashi(labour, kilnSettings) {
  if (labour.labourType === 'nikashi') return true;
  if (labour.labourType === 'jamadar' && kilnSettings?.allowJamadarNikashi) return true;
  return false;
}

function formatEntryForRole(entry, role) {
  const obj = typeof entry.toObject === 'function' ? entry.toObject() : { ...entry };
  obj.id = String(obj._id);
  if (role === 'munshi') {
    delete obj.wagePaise;
    delete obj.ratePerThousandPaise;
  }
  return obj;
}

router.get('/today-summary', async (req, res, next) => {
  try {
    const today = getTodayIST();
    const kilnObjId = new mongoose.Types.ObjectId(req.kilnId);
    const byGrade = await NikashiEntry.aggregate([
      { $match: { kilnId: kilnObjId, entryDate: today } },
      { $group: { _id: '$productItemId', totalBricks: { $sum: '$quantity' } } },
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
          _id: 0,
        },
      },
    ]);
    const totalBricks = byGrade.reduce((sum, g) => sum + g.totalBricks, 0);
    return res.json({
      success: true,
      data: {
        entryDate: today,
        totalBricks,
        byGrade,
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/', async (req, res, next) => {
  try {
    const {
      fromDate,
      toDate,
      date,
      labourId,
      gherId,
      chakkaId,
      productItemId,
      page = '1',
      limit = '50',
    } = req.query;

    const filter = { kilnId: req.kilnId };

    if (req.role === 'munshi') {
      filter.entryDate = getTodayIST();
      filter.createdBy = req.user._id;
    } else {
      if (date) {
        filter.entryDate = String(date);
      } else if (fromDate || toDate) {
        filter.entryDate = {};
        if (fromDate) filter.entryDate.$gte = String(fromDate);
        if (toDate) filter.entryDate.$lte = String(toDate);
      }
      if (labourId && mongoose.Types.ObjectId.isValid(String(labourId))) {
        filter.labourId = String(labourId);
      }
      if (gherId && mongoose.Types.ObjectId.isValid(String(gherId))) {
        filter.gherId = String(gherId);
      }
      if (chakkaId && mongoose.Types.ObjectId.isValid(String(chakkaId))) {
        filter.chakkaId = String(chakkaId);
      }
      if (productItemId && mongoose.Types.ObjectId.isValid(String(productItemId))) {
        filter.productItemId = String(productItemId);
      }
    }

    const pageNum = Math.max(1, parseInt(String(page), 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(String(limit), 10) || 50));
    const skip = (pageNum - 1) * limitNum;
    const selectFields = req.role === 'munshi' ? '-wagePaise -ratePerThousandPaise' : '';

    const [total, docs] = await Promise.all([
      NikashiEntry.countDocuments(filter),
      NikashiEntry.find(filter)
        .select(selectFields)
        .populate({ path: 'labourId', select: 'name labourType', match: { kilnId: req.kilnId } })
        .populate({ path: 'gherId', select: 'name', match: { kilnId: req.kilnId } })
        .populate({ path: 'chakkaId', select: 'name', match: { kilnId: req.kilnId } })
        .populate({ path: 'productItemId', select: 'nameHi nameEn', match: { kilnId: req.kilnId } })
        .sort({ entryDate: -1, createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),
    ]);

    return res.json({
      success: true,
      data: {
        entries: docs.map((d) => formatEntryForRole(d, req.role)),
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

router.post('/bulk', validate(bulkNikashiSchema), async (req, res, next) => {
  try {
    const { gherId, chakkaId = null, productItemId, entries: rawRows } = req.body;
    const entryDate = req.body.entryDate || getTodayIST();

    const nonEmptyRows = rawRows.filter(
      (r) => r.quantity !== undefined && r.quantity !== null && r.quantity !== '' && r.quantity > 0
    );
    if (nonEmptyRows.length === 0) {
      throw new AppError('At least one row with quantity > 0 is required', 400, 'NO_ENTRIES');
    }

    if (
      !mongoose.Types.ObjectId.isValid(gherId) ||
      !mongoose.Types.ObjectId.isValid(productItemId) ||
      (chakkaId && !mongoose.Types.ObjectId.isValid(chakkaId))
    ) {
      throw new AppError('Invalid gher, chakka, or product item ID', 400, 'INVALID_ID');
    }

    const kiln = await Kiln.findById(req.kilnId).select('settings').lean();
    const kilnSettings = kiln?.settings || {};
    const maxQty = kilnSettings.maxNikashiQuantityPerEntry ?? 100000;
    const staleDays = kilnSettings.staleEntryDays ?? 30;

    const warnings = [];
    const staleWarning = validateEntryDateForRole(entryDate, req.role, staleDays);
    if (staleWarning) warnings.push(staleWarning);

    const [gher, item, chakka] = await Promise.all([
      Gher.findOne({ _id: gherId, kilnId: req.kilnId, isActive: true }),
      ProductItem.findOne({ _id: productItemId, kilnId: req.kilnId, isActive: true }),
      chakkaId ? Chakka.findOne({ _id: chakkaId, kilnId: req.kilnId, isActive: true }) : null,
    ]);
    if (!gher) throw new AppError('Active gher not found', 400, 'INVALID_GHER');
    if (!item) throw new AppError('Active product item not found', 400, 'INVALID_PRODUCT_ITEM');
    if (chakkaId && !chakka) throw new AppError('Active chakka not found', 400, 'INVALID_CHAKKA');

    if (
      req.role === 'munshi' &&
      nonEmptyRows.some((r) => r.ratePerThousandPaise !== undefined)
    ) {
      throw new AppError('Munshi cannot override nikashi rate', 403, 'FORBIDDEN_RATE_OVERRIDE');
    }

    // Hash only client-supplied fields (server-derived default rate is NOT part of hash)
    const rowHashes = nonEmptyRows.map((row) => {
      const hashInput = {
        labourId: String(row.labourId),
        entryDate,
        gherId: String(gherId),
        chakkaId: chakkaId ? String(chakkaId) : null,
        productItemId: String(productItemId),
        quantity: row.quantity,
      };
      if (row.ratePerThousandPaise !== undefined) {
        hashInput.ratePerThousandPaise = row.ratePerThousandPaise;
      }
      return hashRequestPayload(hashInput);
    });

    const reqIds = nonEmptyRows.map((r) => r.clientRequestId).filter(Boolean);
    const existingByReqId = new Map();
    if (reqIds.length > 0) {
      const existingDocs = await NikashiEntry.find({
        kilnId: req.kilnId,
        clientRequestId: { $in: reqIds },
      });
      for (const doc of existingDocs) {
        existingByReqId.set(doc.clientRequestId, doc);
      }

      for (let idx = 0; idx < nonEmptyRows.length; idx += 1) {
        const row = nonEmptyRows[idx];
        if (!row.clientRequestId) continue;
        const existing = existingByReqId.get(row.clientRequestId);
        if (existing && existing.clientRequestHash && existing.clientRequestHash !== rowHashes[idx]) {
          throw new AppError(
            'Idempotency key reused with a different payload',
            409,
            'IDEMPOTENCY_KEY_REUSED'
          );
        }
      }

      if (existingDocs.length === nonEmptyRows.length && reqIds.length === nonEmptyRows.length) {
        return res.status(200).json({
          success: true,
          data: {
            entries: existingDocs.map((d) => formatEntryForRole(d, req.role)),
            idempotentReplay: true,
          },
        });
      }
    }

    let fallbackCleanup = { entryIds: [], txIds: [], movementIds: [] };

    const { createdEntries, txWarnings, stockWarnings } = await runAtomic(
      async (session) => {
        if (!session) fallbackCleanup = { entryIds: [], txIds: [], movementIds: [] };
        const localEntries = [];
        const localWarnings = [];
        const localStockWarnings = [];
        const opts = session ? { session } : {};
        const seenLaboursInRequest = new Set();

        for (let idx = 0; idx < nonEmptyRows.length; idx += 1) {
          const row = nonEmptyRows[idx];
          if (row.clientRequestId && existingByReqId.has(row.clientRequestId)) {
            localEntries.push(existingByReqId.get(row.clientRequestId));
            continue;
          }

          if (!mongoose.Types.ObjectId.isValid(row.labourId)) {
            throw new AppError(`Row ${idx + 1}: invalid labourId`, 400, 'INVALID_ID');
          }
          if (row.quantity > maxQty) {
            throw new AppError(
              `Row ${idx + 1}: quantity exceeds max (${maxQty})`,
              400,
              'MAX_QUANTITY_EXCEEDED'
            );
          }

          const labour = await Labour.findOne({
            _id: row.labourId,
            kilnId: req.kilnId,
            isActive: true,
          }).session(session || null);

          if (!labour) {
            throw new AppError(`Row ${idx + 1}: active labour not found`, 400, 'INVALID_LABOUR');
          }
          if (!isLabourAllowedForNikashi(labour, kilnSettings)) {
            throw new AppError(
              `Row ${idx + 1}: labour must be nikashi`,
              400,
              'INVALID_LABOUR_TYPE'
            );
          }

          if (seenLaboursInRequest.has(String(labour._id))) {
            localWarnings.push({
              code: 'DUPLICATE_NIKASHI_ENTRY',
              reason: 'same_request',
              labourId: String(labour._id),
              labourName: labour.name,
            });
          } else {
            seenLaboursInRequest.add(String(labour._id));
            const existingSameDay = await NikashiEntry.findOne({
              kilnId: req.kilnId,
              entryDate,
              labourId: labour._id,
              gherId: gher._id,
              chakkaId: chakka ? chakka._id : null,
              productItemId: item._id,
            }).session(session || null);
            if (existingSameDay) {
              localWarnings.push({
                code: 'DUPLICATE_NIKASHI_ENTRY',
                reason: 'already_exists',
                labourId: String(labour._id),
                labourName: labour.name,
              });
            }
          }

          let ratePerThousandPaise = 0;
          let wagePaise = 0;

          if (labour.wageType === 'per_thousand') {
            ratePerThousandPaise =
              row.ratePerThousandPaise !== undefined
                ? row.ratePerThousandPaise
                : labour.defaultRatePaise || 0;

            if (ratePerThousandPaise <= 0) {
              throw new AppError(
                `Row ${idx + 1}: rate per thousand is missing or zero for ${labour.name}`,
                400,
                'MISSING_NIKASHI_RATE'
              );
            }
            wagePaise = computePerThousandWagePaise(row.quantity, ratePerThousandPaise);
          } else {
            localWarnings.push({
              code: 'NON_PER_THOUSAND_LABOUR',
              labourId: String(labour._id),
              labourName: labour.name,
              wageType: labour.wageType,
            });
          }

          const createOpts = session ? { session, ordered: true } : {};
          const [entry] = await NikashiEntry.create(
            [
              {
                kilnId: req.kilnId,
                entryDate,
                labourId: labour._id,
                agentId: labour.agentId || null,
                gherId: gher._id,
                chakkaId: chakka ? chakka._id : null,
                productItemId: item._id,
                quantity: row.quantity,
                ratePerThousandPaise,
                wagePaise,
                note: row.note || '',
                clientRequestId: row.clientRequestId,
                clientRequestHash: row.clientRequestId ? rowHashes[idx] : undefined,
                createdBy: req.user._id,
              },
            ],
            createOpts
          );
          localEntries.push(entry);
          if (!session) fallbackCleanup.entryIds.push(entry._id);

          if (labour.wageType === 'per_thousand' && wagePaise > 0) {
            const [tx] = await Transaction.create(
              [
                {
                  kilnId: req.kilnId,
                  entryDate,
                  accountType: 'labour',
                  accountId: labour._id,
                  debitPaise: 0,
                  creditPaise: wagePaise,
                  refType: 'nikashi_entry',
                  refId: entry._id,
                  narration: `Nikashi: ${row.quantity} bricks (${item.nameEn})`,
                  createdBy: req.user._id,
                },
              ],
              createOpts
            );
            if (!session) fallbackCleanup.txIds.push(tx._id);
          }

          const movement = await createProductionMovement(
            {
              kilnId: req.kilnId,
              entryDate,
              stockType: 'pakka',
              productItemId: item._id,
              chakkaId: chakka ? chakka._id : null,
              quantity: row.quantity,
              refType: 'nikashi_entry',
              refId: entry._id,
              createdBy: req.user._id,
            },
            session
          );
          if (!session) fallbackCleanup.movementIds.push(movement._id);

          const stockWarn = await buildStockWarning(
            {
              kilnId: req.kilnId,
              stockType: 'pakka',
              productItemId: item._id,
              chakkaId: chakka ? chakka._id : null,
              role: req.role,
            },
            session
          );
          if (stockWarn) localStockWarnings.push(stockWarn);

          await recordAudit(
            {
              kilnId: req.kilnId,
              actorId: req.user._id,
              action: 'create',
              entity: 'NikashiEntry',
              entityId: entry._id,
              before: null,
              after: entry,
            },
            session
          );
        }
        return {
          createdEntries: localEntries,
          txWarnings: localWarnings,
          stockWarnings: localStockWarnings,
        };
      },
      async () => {
        for (const mId of fallbackCleanup.movementIds) {
          await StockMovement.deleteOne({ _id: mId });
        }
        for (const txId of fallbackCleanup.txIds) {
          await Transaction.deleteOne({ _id: txId });
        }
        for (const entryId of fallbackCleanup.entryIds) {
          await NikashiEntry.deleteOne({ _id: entryId });
        }
      }
    );

    return res.status(201).json({
      success: true,
      data: {
        entries: createdEntries.map((d) => formatEntryForRole(d, req.role)),
        warnings: [...warnings, ...txWarnings],
        ...(stockWarnings.length > 0 ? { stockWarnings } : {}),
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.patch(
  '/:id',
  requireRole('owner', 'accountant'),
  validate(updateNikashiSchema),
  async (req, res, next) => {
    try {
      if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        throw new AppError('Invalid entry ID', 400, 'INVALID_ID');
      }
      const existing = await NikashiEntry.findOne({ _id: req.params.id, kilnId: req.kilnId });
      if (!existing) throw new AppError('Nikashi entry not found', 404, 'NOT_FOUND');

      const kiln = await Kiln.findById(req.kilnId).select('settings').lean();
      const kilnSettings = kiln?.settings || {};
      const maxQty = kilnSettings.maxNikashiQuantityPerEntry ?? 100000;
      const staleDays = kilnSettings.staleEntryDays ?? 30;

      const nextDate = req.body.entryDate ?? existing.entryDate;
      const warnings = [];
      const staleWarning = validateEntryDate(nextDate, staleDays);
      if (staleWarning) warnings.push(staleWarning);

      const nextQty = req.body.quantity ?? existing.quantity;
      if (nextQty > maxQty) {
        throw new AppError(`Quantity exceeds max (${maxQty})`, 400, 'MAX_QUANTITY_EXCEEDED');
      }

      const nextLabourId = req.body.labourId ?? existing.labourId;
      if (!mongoose.Types.ObjectId.isValid(nextLabourId)) {
        throw new AppError('Invalid labourId', 400, 'INVALID_ID');
      }
      const labour = await Labour.findOne({
        _id: nextLabourId,
        kilnId: req.kilnId,
        isActive: true,
      });
      if (!labour || !isLabourAllowedForNikashi(labour, kilnSettings)) {
        throw new AppError('Valid active nikashi labour not found', 400, 'INVALID_LABOUR');
      }

      const nextGherId = req.body.gherId ?? existing.gherId;
      const nextChakkaId =
        req.body.chakkaId !== undefined ? req.body.chakkaId : existing.chakkaId;
      const nextItemId = req.body.productItemId ?? existing.productItemId;

      const [gher, item, chakka] = await Promise.all([
        Gher.findOne({ _id: nextGherId, kilnId: req.kilnId, isActive: true }),
        ProductItem.findOne({ _id: nextItemId, kilnId: req.kilnId, isActive: true }),
        nextChakkaId
          ? Chakka.findOne({ _id: nextChakkaId, kilnId: req.kilnId, isActive: true })
          : null,
      ]);
      if (!gher) throw new AppError('Active gher not found', 400, 'INVALID_GHER');
      if (!item) throw new AppError('Active product item not found', 400, 'INVALID_PRODUCT_ITEM');
      if (nextChakkaId && !chakka) throw new AppError('Active chakka not found', 400, 'INVALID_CHAKKA');

      let nextRate = existing.ratePerThousandPaise;
      if (req.body.ratePerThousandPaise !== undefined) {
        nextRate = req.body.ratePerThousandPaise;
      }

      let nextWage = 0;
      if (labour.wageType === 'per_thousand') {
        if (nextRate <= 0) {
          throw new AppError('Rate per thousand must be positive', 400, 'MISSING_NIKASHI_RATE');
        }
        nextWage = computePerThousandWagePaise(nextQty, nextRate);
      } else {
        nextRate = 0;
        nextWage = 0;
        warnings.push({
          code: 'NON_PER_THOUSAND_LABOUR',
          labourId: String(labour._id),
          wageType: labour.wageType,
        });
      }

      const before = existing.toObject({ depopulate: true });
      const oldTx = await Transaction.findOne({
        kilnId: req.kilnId,
        refType: 'nikashi_entry',
        refId: existing._id,
      }).lean();

      let fallbackCleanup = {};
      const { updatedEntry, stockWarnings } = await runAtomic(
        async (session) => {
          if (!session) fallbackCleanup = {};
          const localStockWarnings = [];
          const opts = session ? { session } : {};
          if (oldTx) {
            await Transaction.updateOne(
              { _id: oldTx._id, kilnId: req.kilnId },
              { $set: { isDeleted: true, deletedBy: req.user._id, deletedAt: new Date() } },
              opts
            );
          }

          const doc = await NikashiEntry.findOne({ _id: existing._id, kilnId: req.kilnId }).session(
            session || null
          );
          doc.entryDate = nextDate;
          doc.labourId = labour._id;
          doc.agentId = labour.agentId || null;
          doc.gherId = gher._id;
          doc.chakkaId = chakka ? chakka._id : null;
          doc.productItemId = item._id;
          doc.quantity = nextQty;
          doc.ratePerThousandPaise = nextRate;
          doc.wagePaise = nextWage;
          if (req.body.note !== undefined) doc.note = req.body.note;
          await doc.save(opts);

          if (labour.wageType === 'per_thousand' && nextWage > 0) {
            const [tx] = await Transaction.create(
              [
                {
                  kilnId: req.kilnId,
                  entryDate: nextDate,
                  accountType: 'labour',
                  accountId: labour._id,
                  debitPaise: 0,
                  creditPaise: nextWage,
                  refType: 'nikashi_entry',
                  refId: doc._id,
                  narration: `Nikashi: ${nextQty} bricks (${item.nameEn})`,
                  createdBy: req.user._id,
                },
              ],
              session ? { session, ordered: true } : {}
            );
            if (!session) fallbackCleanup.newTxId = tx._id;
          }

          await replaceProductionMovement(
            {
              kilnId: req.kilnId,
              entryDate: nextDate,
              stockType: 'pakka',
              productItemId: item._id,
              chakkaId: chakka ? chakka._id : null,
              quantity: nextQty,
              refType: 'nikashi_entry',
              refId: doc._id,
              actorId: req.user._id,
            },
            session
          );

          const stockWarn = await buildStockWarning(
            {
              kilnId: req.kilnId,
              stockType: 'pakka',
              productItemId: item._id,
              chakkaId: chakka ? chakka._id : null,
              role: req.role,
            },
            session
          );
          if (stockWarn) localStockWarnings.push(stockWarn);
          if (
            String(before.productItemId) !== String(item._id) ||
            String(before.chakkaId || '') !== String(chakka ? chakka._id : '')
          ) {
            const oldBucketWarn = await buildStockWarning(
              {
                kilnId: req.kilnId,
                stockType: 'pakka',
                productItemId: before.productItemId,
                chakkaId: before.chakkaId || null,
                role: req.role,
              },
              session
            );
            if (oldBucketWarn) localStockWarnings.push(oldBucketWarn);
          }

          await recordAudit(
            {
              kilnId: req.kilnId,
              actorId: req.user._id,
              action: 'update',
              entity: 'NikashiEntry',
              entityId: doc._id,
              before,
              after: doc,
            },
            session
          );

          return { updatedEntry: doc, stockWarnings: localStockWarnings };
        },
        async () => {
          if (fallbackCleanup.newTxId) await Transaction.deleteOne({ _id: fallbackCleanup.newTxId });
          if (oldTx?._id) {
            await Transaction.updateOne(
              { _id: oldTx._id, kilnId: req.kilnId },
              { $set: { isDeleted: false, deletedBy: null, deletedAt: null } },
              { includeDeleted: true }
            );
          }
          await NikashiEntry.updateOne(
            { _id: existing._id, kilnId: req.kilnId },
            {
              $set: {
                entryDate: before.entryDate,
                labourId: before.labourId,
                agentId: before.agentId,
                gherId: before.gherId,
                chakkaId: before.chakkaId,
                productItemId: before.productItemId,
                quantity: before.quantity,
                ratePerThousandPaise: before.ratePerThousandPaise,
                wagePaise: before.wagePaise,
                note: before.note,
              },
            }
          );
        }
      );

      return res.json({
        success: true,
        data: {
          entry: formatEntryForRole(updatedEntry, req.role),
          warnings,
          ...(stockWarnings.length > 0 ? { stockWarnings } : {}),
        },
      });
    } catch (err) {
      return next(err);
    }
  }
);

router.delete('/:id', requireRole('owner', 'accountant'), async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw new AppError('Invalid entry ID', 400, 'INVALID_ID');
    }
    const existing = await NikashiEntry.findOne({ _id: req.params.id, kilnId: req.kilnId });
    if (!existing) throw new AppError('Nikashi entry not found', 404, 'NOT_FOUND');
    const before = existing.toObject({ depopulate: true });

    await runAtomic(async (session) => {
      const opts = session ? { session } : {};
      await Transaction.updateOne(
        { kilnId: req.kilnId, refType: 'nikashi_entry', refId: existing._id },
        { $set: { isDeleted: true, deletedBy: req.user._id, deletedAt: new Date() } },
        opts
      );

      const doc = await NikashiEntry.findOne({ _id: existing._id, kilnId: req.kilnId }).session(
        session || null
      );
      doc.isDeleted = true;
      doc.deletedBy = req.user._id;
      doc.deletedAt = new Date();
      await doc.save(opts);

      await softDeleteProductionMovement(
        {
          kilnId: req.kilnId,
          refType: 'nikashi_entry',
          refId: doc._id,
          actorId: req.user._id,
        },
        session
      );

      await recordAudit(
        {
          kilnId: req.kilnId,
          actorId: req.user._id,
          action: 'soft_delete',
          entity: 'NikashiEntry',
          entityId: doc._id,
          before,
          after: doc,
        },
        session
      );
    });

    return res.json({ success: true, data: { deleted: true } });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
