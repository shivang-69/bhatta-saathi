const express = require('express');
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const { LabourPayment } = require('../models/LabourPayment');
const { Labour } = require('../models/Labour');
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
  createLabourPaymentSchema,
  updateLabourPaymentSchema,
} = require('../validators/labour.validator');

const router = express.Router();

router.use(authenticate, scopeToKiln);

function buildDebitCredit(type, amountPaise) {
  if (type === 'advance_return') {
    return { debitPaise: 0, creditPaise: amountPaise };
  }
  return { debitPaise: amountPaise, creditPaise: 0 };
}

router.get('/', requireRole('owner', 'accountant'), async (req, res, next) => {
  try {
    const filter = { kilnId: req.kilnId };
    if (req.query.labourId && mongoose.Types.ObjectId.isValid(String(req.query.labourId))) {
      filter.labourId = String(req.query.labourId);
    }
    const payments = await LabourPayment.find(filter)
      .sort({ entryDate: -1, createdAt: -1 })
      .limit(100)
      .lean();

    return res.json({ success: true, data: { payments } });
  } catch (err) {
    return next(err);
  }
});

router.post('/', validate(createLabourPaymentSchema), async (req, res, next) => {
  try {
    const { labourId, type, amountPaise, mode, note, clientRequestId } = req.body;
    const entryDate = req.body.entryDate || getTodayIST();

    if (!mongoose.Types.ObjectId.isValid(labourId)) {
      throw new AppError('Invalid labourId', 400, 'INVALID_ID');
    }

    const requestHash = clientRequestId
      ? hashRequestPayload({
          labourId: String(labourId),
          type,
          amountPaise,
          entryDate,
          mode,
          note: note || '',
        })
      : undefined;

    if (clientRequestId) {
      const existing = await LabourPayment.findOne({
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
            payment: existing,
            idempotentReplay: true,
          },
        });
      }
    }

    const labour = await Labour.findOne({ _id: labourId, kilnId: req.kilnId });
    if (!labour) {
      throw new AppError('Labour not found', 404, 'NOT_FOUND');
    }

    const { debitPaise, creditPaise } = buildDebitCredit(type, amountPaise);
    let fallbackCleanup = {};

    const { createdPayment } = await runAtomic(
      async (session) => {
        if (!session) fallbackCleanup = {};
        const createOpts = session ? { session, ordered: true } : {};
        const [payment] = await LabourPayment.create(
          [
            {
              kilnId: req.kilnId,
              labourId: labour._id,
              type,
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
        if (!session) fallbackCleanup.paymentId = payment._id;

        const [tx] = await Transaction.create(
          [
            {
              kilnId: req.kilnId,
              entryDate,
              accountType: 'labour',
              accountId: labour._id,
              debitPaise,
              creditPaise,
              refType: type,
              refId: payment._id,
              narration: note || `${type} (${mode})`,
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
            entity: 'LabourPayment',
            entityId: payment._id,
            before: null,
            after: payment,
          },
          session
        );

        return { createdPayment: payment };
      },
      async () => {
        if (fallbackCleanup.txId) await Transaction.deleteOne({ _id: fallbackCleanup.txId });
        if (fallbackCleanup.paymentId) {
          await LabourPayment.deleteOne({ _id: fallbackCleanup.paymentId });
        }
      }
    );

    const newBalancePaise = await computeLabourBalance(req.kilnId, labour);

    return res.status(201).json({
      success: true,
      data: {
        payment: createdPayment,
        balancePaise: newBalancePaise,
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.patch(
  '/:id',
  requireRole('owner', 'accountant'),
  validate(updateLabourPaymentSchema),
  async (req, res, next) => {
    try {
      if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        throw new AppError('Invalid payment ID', 400, 'INVALID_ID');
      }
      const existing = await LabourPayment.findOne({ _id: req.params.id, kilnId: req.kilnId });
      if (!existing) {
        throw new AppError('Payment not found', 404, 'NOT_FOUND');
      }

      const before = existing.toObject({ depopulate: true });
      const nextType = req.body.type ?? existing.type;
      const nextAmount = req.body.amountPaise ?? existing.amountPaise;
      const nextDate = req.body.entryDate ?? existing.entryDate;
      const nextMode = req.body.mode ?? existing.mode;
      const nextNote = req.body.note ?? existing.note;

      const { debitPaise, creditPaise } = buildDebitCredit(nextType, nextAmount);
      let fallbackCleanup = {};
      const oldTx = await Transaction.findOne({
        kilnId: req.kilnId,
        refType: existing.type,
        refId: existing._id,
      }).lean();

      const { updatedPayment, newTx } = await runAtomic(
        async (session) => {
          if (!session) fallbackCleanup = {};
          const opts = session ? { session } : {};

          await Transaction.updateOne(
            { kilnId: req.kilnId, refType: existing.type, refId: existing._id },
            {
              $set: {
                isDeleted: true,
                deletedBy: req.user._id,
                deletedAt: new Date(),
              },
            },
            opts
          );

          const doc = await LabourPayment.findOne({ _id: existing._id, kilnId: req.kilnId }).session(
            session || null
          );
          doc.type = nextType;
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
                debitPaise,
                creditPaise,
                refType: nextType,
                refId: doc._id,
                narration: nextNote || `${nextType} (${nextMode})`,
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
              entity: 'LabourPayment',
              entityId: doc._id,
              before,
              after: doc,
            },
            session
          );

          return { updatedPayment: doc, newTx: tx };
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
          await LabourPayment.updateOne(
            { _id: existing._id, kilnId: req.kilnId },
            {
              $set: {
                type: before.type,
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
        data: { payment: updatedPayment, transactionId: newTx?._id },
      });
    } catch (err) {
      return next(err);
    }
  }
);

router.delete('/:id', requireRole('owner', 'accountant'), async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw new AppError('Invalid payment ID', 400, 'INVALID_ID');
    }
    const existing = await LabourPayment.findOne({ _id: req.params.id, kilnId: req.kilnId });
    if (!existing) {
      throw new AppError('Payment not found', 404, 'NOT_FOUND');
    }

    const before = existing.toObject({ depopulate: true });

    await runAtomic(async (session) => {
      const opts = session ? { session } : {};

      await Transaction.updateOne(
        { kilnId: req.kilnId, refType: existing.type, refId: existing._id },
        {
          $set: {
            isDeleted: true,
            deletedBy: req.user._id,
            deletedAt: new Date(),
          },
        },
        opts
      );

      const doc = await LabourPayment.findOne({ _id: existing._id, kilnId: req.kilnId }).session(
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
          entity: 'LabourPayment',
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
