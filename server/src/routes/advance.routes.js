const express = require('express');
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const { Advance } = require('../models/Advance');
const { Labour } = require('../models/Labour');
const { Kiln } = require('../models/Kiln');
const { Transaction } = require('../models/Transaction');
const { authenticate } = require('../middleware/auth');
const { scopeToKiln } = require('../middleware/tenantScope');
const { requireRole } = require('../middleware/roles');
const { validate } = require('../middleware/validate');
const { recordAudit } = require('../services/audit.service');
const { hashRequestPayload } = require('../utils/idempotency');
const {
  getTodayIST,
  runAtomic,
  computeLabourBalance,
} = require('../services/ledger.service');
const {
  createAdvanceSchema,
  updateAdvanceSchema,
} = require('../validators/labour.validator');

const router = express.Router();

router.use(authenticate, scopeToKiln);

router.get('/', requireRole('owner', 'accountant'), async (req, res, next) => {
  try {
    const filter = { kilnId: req.kilnId };
    if (req.query.labourId && mongoose.Types.ObjectId.isValid(String(req.query.labourId))) {
      filter.labourId = String(req.query.labourId);
    }
    const advances = await Advance.find(filter)
      .sort({ entryDate: -1, createdAt: -1 })
      .limit(100)
      .lean();

    return res.json({ success: true, data: { advances } });
  } catch (err) {
    return next(err);
  }
});

router.post('/', validate(createAdvanceSchema), async (req, res, next) => {
  try {
    const { labourId, amountPaise, mode, note, clientRequestId } = req.body;
    const entryDate = req.body.entryDate || getTodayIST();

    if (!mongoose.Types.ObjectId.isValid(labourId)) {
      throw new AppError('Invalid labourId', 400, 'INVALID_ID');
    }

    const requestHash = clientRequestId
      ? hashRequestPayload({
          labourId: String(labourId),
          amountPaise,
          entryDate,
          mode,
          note: note || '',
        })
      : undefined;

    if (clientRequestId) {
      const existing = await Advance.findOne({
        kilnId: req.kilnId,
        clientRequestId,
      });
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
            advance: existing,
            idempotentReplay: true,
          },
        });
      }
    }

    const labour = await Labour.findOne({ _id: labourId, kilnId: req.kilnId });
    if (!labour) {
      throw new AppError('Labour not found', 404, 'NOT_FOUND');
    }

    let fallbackCleanup = {};

    const { createdAdvance } = await runAtomic(
      async (session) => {
        if (!session) fallbackCleanup = {};
        const createOpts = session ? { session, ordered: true } : {};
        const [adv] = await Advance.create(
          [
            {
              kilnId: req.kilnId,
              labourId: labour._id,
              amountPaise,
              entryDate,
              mode,
              note,
              clientRequestId,
              clientRequestHash: requestHash,
              createdBy: req.user._id,
            },
          ],
          createOpts
        );
        if (!session) fallbackCleanup.advanceId = adv._id;

        const [tx] = await Transaction.create(
          [
            {
              kilnId: req.kilnId,
              entryDate,
              accountType: 'labour',
              accountId: labour._id,
              debitPaise: amountPaise,
              creditPaise: 0,
              refType: 'advance',
              refId: adv._id,
              narration: note || `Advance (${mode})`,
              createdBy: req.user._id,
            },
          ],
          createOpts
        );
        if (!session) fallbackCleanup.txId = tx._id;

        await recordAudit(
          {
            kilnId: req.kilnId,
            actorId: req.user._id,
            action: 'create',
            entity: 'Advance',
            entityId: adv._id,
            before: null,
            after: adv,
          },
          session
        );

        return { createdAdvance: adv };
      },
      async () => {
        if (fallbackCleanup.txId) await Transaction.deleteOne({ _id: fallbackCleanup.txId });
        if (fallbackCleanup.advanceId) await Advance.deleteOne({ _id: fallbackCleanup.advanceId });
      }
    );

    const [newBalancePaise, kiln] = await Promise.all([
      computeLabourBalance(req.kilnId, labour),
      Kiln.findById(req.kilnId).select('settings.advanceLimitPaise').lean(),
    ]);

    const limitPaise = kiln?.settings?.advanceLimitPaise ?? null;
    const warning =
      limitPaise !== null && newBalancePaise > limitPaise
        ? {
            code: 'ADVANCE_LIMIT_EXCEEDED',
            limitPaise,
            balancePaise: newBalancePaise,
          }
        : null;

    return res.status(201).json({
      success: true,
      data: {
        advance: createdAdvance,
        balancePaise: newBalancePaise,
        ...(warning ? { warning } : {}),
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.patch(
  '/:id',
  requireRole('owner', 'accountant'),
  validate(updateAdvanceSchema),
  async (req, res, next) => {
    try {
      if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        throw new AppError('Invalid advance ID', 400, 'INVALID_ID');
      }
      const existing = await Advance.findOne({ _id: req.params.id, kilnId: req.kilnId });
      if (!existing) {
        throw new AppError('Advance not found', 404, 'NOT_FOUND');
      }

      const before = existing.toObject({ depopulate: true });
      const nextAmount = req.body.amountPaise ?? existing.amountPaise;
      const nextDate = req.body.entryDate ?? existing.entryDate;
      const nextMode = req.body.mode ?? existing.mode;
      const nextNote = req.body.note ?? existing.note;

      let fallbackCleanup = {};
      const oldTx = await Transaction.findOne({
        kilnId: req.kilnId,
        refType: 'advance',
        refId: existing._id,
      }).lean();

      const { updatedAdvance, newTx } = await runAtomic(
        async (session) => {
          if (!session) fallbackCleanup = {};
          const opts = session ? { session } : {};

          await Transaction.updateOne(
            { kilnId: req.kilnId, refType: 'advance', refId: existing._id },
            {
              $set: {
                isDeleted: true,
                deletedBy: req.user._id,
                deletedAt: new Date(),
              },
            },
            opts
          );

          const doc = await Advance.findOne({ _id: existing._id, kilnId: req.kilnId }).session(
            session || null
          );
          doc.amountPaise = nextAmount;
          doc.entryDate = nextDate;
          doc.mode = nextMode;
          doc.note = nextNote;
          await doc.save(opts);

          const [tx] = await Transaction.create(
            [
              {
                kilnId: req.kilnId,
                entryDate: nextDate,
                accountType: 'labour',
                accountId: doc.labourId,
                debitPaise: nextAmount,
                creditPaise: 0,
                refType: 'advance',
                refId: doc._id,
                narration: nextNote || `Advance (${nextMode})`,
                createdBy: req.user._id,
              },
            ],
            session ? { session, ordered: true } : {}
          );
          if (!session) fallbackCleanup.newTxId = tx._id;

          await recordAudit(
            {
              kilnId: req.kilnId,
              actorId: req.user._id,
              action: 'update',
              entity: 'Advance',
              entityId: doc._id,
              before,
              after: doc,
            },
            session
          );

          return { updatedAdvance: doc, newTx: tx };
        },
        async () => {
          if (fallbackCleanup.newTxId) {
            await Transaction.deleteOne({ _id: fallbackCleanup.newTxId });
          }
          if (oldTx?._id) {
            await Transaction.updateOne(
              { _id: oldTx._id, kilnId: req.kilnId },
              { $set: { isDeleted: false, deletedBy: null, deletedAt: null } },
              { includeDeleted: true }
            );
          }
          await Advance.updateOne(
            { _id: existing._id, kilnId: req.kilnId },
            {
              $set: {
                amountPaise: before.amountPaise,
                entryDate: before.entryDate,
                mode: before.mode,
                note: before.note,
              },
            }
          );
        }
      );

      return res.json({
        success: true,
        data: { advance: updatedAdvance, transactionId: newTx?._id },
      });
    } catch (err) {
      return next(err);
    }
  }
);

router.delete('/:id', requireRole('owner', 'accountant'), async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw new AppError('Invalid advance ID', 400, 'INVALID_ID');
    }
    const existing = await Advance.findOne({ _id: req.params.id, kilnId: req.kilnId });
    if (!existing) {
      throw new AppError('Advance not found', 404, 'NOT_FOUND');
    }

    const before = existing.toObject({ depopulate: true });

    await runAtomic(async (session) => {
      const opts = session ? { session } : {};

      await Transaction.updateOne(
        { kilnId: req.kilnId, refType: 'advance', refId: existing._id },
        {
          $set: {
            isDeleted: true,
            deletedBy: req.user._id,
            deletedAt: new Date(),
          },
        },
        opts
      );

      const doc = await Advance.findOne({ _id: existing._id, kilnId: req.kilnId }).session(
        session || null
      );
      doc.isDeleted = true;
      doc.deletedBy = req.user._id;
      doc.deletedAt = new Date();
      await doc.save(opts);

      await recordAudit(
        {
          kilnId: req.kilnId,
          actorId: req.user._id,
          action: 'soft_delete',
          entity: 'Advance',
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
