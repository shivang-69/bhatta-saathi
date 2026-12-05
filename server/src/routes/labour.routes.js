const express = require('express');
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const { Labour } = require('../models/Labour');
const { LabourPayment } = require('../models/LabourPayment');
const { Transaction } = require('../models/Transaction');
const { authenticate } = require('../middleware/auth');
const { scopeToKiln } = require('../middleware/tenantScope');
const { requireRole } = require('../middleware/roles');
const { validate } = require('../middleware/validate');
const {
  createWithAudit,
  updateWithAudit,
  softDeleteWithAudit,
  recordAudit,
} = require('../services/audit.service');
const {
  getTodayIST,
  runAtomic,
  computeLabourBalance,
  computeBalancesForLabours,
  getLabourLedgerPaginated,
} = require('../services/ledger.service');
const {
  createLabourSchema,
  updateLabourSchema,
  defaulterSchema,
  settleSchema,
} = require('../validators/labour.validator');

const router = express.Router();

router.use(authenticate, scopeToKiln);

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function sanitizeLabourForRole(doc, role) {
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  obj.id = String(obj._id);
  if (role === 'munshi') {
    delete obj.defaulterNote;
    delete obj.openingBalancePaise;
    delete obj.balancePaise;
  }
  return obj;
}

async function validateAgentId(kilnId, agentId, selfId = null) {
  if (!agentId) return null;
  if (!mongoose.Types.ObjectId.isValid(agentId)) {
    throw new AppError('Invalid agentId', 400, 'INVALID_AGENT');
  }
  if (selfId && String(agentId) === String(selfId)) {
    throw new AppError('Labour cannot be their own agent', 400, 'SELF_AGENT');
  }
  const agent = await Labour.findOne({ _id: agentId, kilnId });
  if (!agent) {
    throw new AppError('Agent not found in this kiln', 400, 'AGENT_NOT_FOUND');
  }
  if (agent.labourType !== 'jamadar') {
    throw new AppError('Agent must have labourType jamadar', 400, 'INVALID_AGENT_TYPE');
  }
  return agent._id;
}

router.get('/summary', async (req, res, next) => {
  try {
    const activeLabours = await Labour.find({
      kilnId: req.kilnId,
      isActive: true,
    })
      .select('_id openingBalancePaise')
      .lean();

    if (req.role === 'munshi') {
      return res.json({
        success: true,
        data: {
          totalActiveLabour: activeLabours.length,
        },
      });
    }

    const balanceMap = await computeBalancesForLabours(req.kilnId, activeLabours);

    let totalAdvancesOutstandingPaise = 0;
    let labourWithDuesCount = 0;

    for (const balance of balanceMap.values()) {
      if (balance > 0) {
        totalAdvancesOutstandingPaise += balance;
        labourWithDuesCount += 1;
      }
    }

    return res.json({
      success: true,
      data: {
        totalAdvancesOutstandingPaise,
        labourWithDuesCount,
        totalActiveLabour: activeLabours.length,
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/', async (req, res, next) => {
  try {
    const {
      search = '',
      labourType,
      agentId,
      isDefaulter,
      isActive,
      page = '1',
      limit = '25',
    } = req.query;

    const filter = { kilnId: req.kilnId };

    if (search && String(search).trim()) {
      const rx = new RegExp(escapeRegex(String(search).trim()), 'i');
      filter.$or = [{ name: rx }, { mobile: rx }, { village: rx }];
    }
    if (labourType) filter.labourType = String(labourType);
    if (agentId && mongoose.Types.ObjectId.isValid(String(agentId))) {
      filter.agentId = String(agentId);
    }
    if (isDefaulter === 'true') filter.isDefaulter = true;
    if (isDefaulter === 'false') filter.isDefaulter = false;
    if (isActive === 'true') filter.isActive = true;
    if (isActive === 'false') filter.isActive = false;

    const pageNum = Math.max(1, parseInt(String(page), 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(String(limit), 10) || 25));
    const skip = (pageNum - 1) * limitNum;

    const [total, docs] = await Promise.all([
      Labour.countDocuments(filter),
      Labour.find(filter).sort({ name: 1, _id: 1 }).skip(skip).limit(limitNum).lean(),
    ]);

    const balanceMap =
      req.role === 'munshi' ? null : await computeBalancesForLabours(req.kilnId, docs);
    const labours = docs.map((doc) => {
      const sanitized = sanitizeLabourForRole(doc, req.role);
      if (balanceMap) {
        sanitized.balancePaise = balanceMap.get(String(doc._id)) ?? (doc.openingBalancePaise || 0);
      }
      return sanitized;
    });

    return res.json({
      success: true,
      data: {
        labours,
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

router.post('/', requireRole('owner', 'accountant'), validate(createLabourSchema), async (req, res, next) => {
  try {
    const validAgentId = await validateAgentId(req.kilnId, req.body.agentId);
    const labour = await createWithAudit(
      Labour,
      {
        ...req.body,
        agentId: validAgentId,
      },
      { kilnId: req.kilnId, actorId: req.user._id, entity: 'Labour' }
    );

    return res.status(201).json({
      success: true,
      data: {
        labour: {
          ...sanitizeLabourForRole(labour, req.role),
          balancePaise: labour.openingBalancePaise || 0,
        },
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw new AppError('Invalid labour ID', 400, 'INVALID_ID');
    }
    const labour = await Labour.findOne({ _id: req.params.id, kilnId: req.kilnId });
    if (!labour) {
      throw new AppError('Labour not found', 404, 'NOT_FOUND');
    }
    const sanitized = sanitizeLabourForRole(labour, req.role);
    if (req.role !== 'munshi') {
      sanitized.balancePaise = await computeLabourBalance(req.kilnId, labour);
    }

    return res.json({
      success: true,
      data: {
        labour: sanitized,
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.patch(
  '/:id',
  requireRole('owner', 'accountant'),
  validate(updateLabourSchema),
  async (req, res, next) => {
    try {
      if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        throw new AppError('Invalid labour ID', 400, 'INVALID_ID');
      }
      const updates = { ...req.body };
      if (updates.agentId !== undefined) {
        updates.agentId = await validateAgentId(req.kilnId, updates.agentId, req.params.id);
      }

      const updated = await updateWithAudit(
        Labour,
        { _id: req.params.id },
        updates,
        { kilnId: req.kilnId, actorId: req.user._id, entity: 'Labour' }
      );
      if (!updated) {
        throw new AppError('Labour not found', 404, 'NOT_FOUND');
      }
      const balancePaise = await computeLabourBalance(req.kilnId, updated);

      return res.json({
        success: true,
        data: {
          labour: {
            ...sanitizeLabourForRole(updated, req.role),
            balancePaise,
          },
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
      throw new AppError('Invalid labour ID', 400, 'INVALID_ID');
    }
    const deleted = await softDeleteWithAudit(
      Labour,
      { _id: req.params.id },
      { kilnId: req.kilnId, actorId: req.user._id, entity: 'Labour' }
    );
    if (!deleted) {
      throw new AppError('Labour not found', 404, 'NOT_FOUND');
    }
    return res.json({ success: true, data: { deleted: true } });
  } catch (err) {
    return next(err);
  }
});

router.patch(
  '/:id/defaulter',
  requireRole('owner', 'accountant'),
  validate(defaulterSchema),
  async (req, res, next) => {
    try {
      if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        throw new AppError('Invalid labour ID', 400, 'INVALID_ID');
      }
      const updated = await updateWithAudit(
        Labour,
        { _id: req.params.id },
        {
          isDefaulter: req.body.isDefaulter,
          defaulterNote: req.body.isDefaulter ? req.body.defaulterNote : '',
        },
        { kilnId: req.kilnId, actorId: req.user._id, entity: 'Labour' }
      );
      if (!updated) {
        throw new AppError('Labour not found', 404, 'NOT_FOUND');
      }
      const balancePaise = await computeLabourBalance(req.kilnId, updated);

      return res.json({
        success: true,
        data: {
          labour: {
            ...sanitizeLabourForRole(updated, req.role),
            balancePaise,
          },
        },
      });
    } catch (err) {
      return next(err);
    }
  }
);

router.get('/:id/ledger', requireRole('owner', 'accountant'), async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw new AppError('Invalid labour ID', 400, 'INVALID_ID');
    }
    const labour = await Labour.findOne({ _id: req.params.id, kilnId: req.kilnId });
    if (!labour) {
      throw new AppError('Labour not found', 404, 'NOT_FOUND');
    }

    const { fromDate, toDate, page = '1', limit = '20' } = req.query;
    const pageNum = Math.max(1, parseInt(String(page), 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(String(limit), 10) || 20));

    const ledger = await getLabourLedgerPaginated({
      kilnId: req.kilnId,
      labour,
      fromDate: fromDate ? String(fromDate) : undefined,
      toDate: toDate ? String(toDate) : undefined,
      page: pageNum,
      limit: limitNum,
    });

    return res.json({
      success: true,
      data: {
        labour: sanitizeLabourForRole(labour, req.role),
        ...ledger,
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.post(
  '/:id/settle',
  requireRole('owner', 'accountant'),
  validate(settleSchema),
  async (req, res, next) => {
    try {
      if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        throw new AppError('Invalid labour ID', 400, 'INVALID_ID');
      }
      const labour = await Labour.findOne({ _id: req.params.id, kilnId: req.kilnId });
      if (!labour) {
        throw new AppError('Labour not found', 404, 'NOT_FOUND');
      }

      if (req.body.clientRequestId) {
        const existing = await LabourPayment.findOne({
          kilnId: req.kilnId,
          clientRequestId: req.body.clientRequestId,
        });
        if (existing) {
          return res.status(200).json({
            success: true,
            data: { settlement: existing, idempotentReplay: true },
          });
        }
      }

      const balancePaise = await computeLabourBalance(req.kilnId, labour);
      if (balancePaise === 0) {
        throw new AppError('Labour account is already settled (zero balance)', 400, 'ALREADY_SETTLED');
      }

      const entryDate = req.body.entryDate || getTodayIST();
      const absAmount = Math.abs(balancePaise);
      let fallbackCleanup = {};

      const { createdPayment } = await runAtomic(
        async (session) => {
          if (!session) fallbackCleanup = {};
          const opts = session ? { session } : {};
          const createOpts = session ? { session, ordered: true } : {};
          const [payment] = await LabourPayment.create(
            [
              {
                kilnId: req.kilnId,
                labourId: labour._id,
                type: 'settlement',
                amountPaise: absAmount,
                entryDate,
                mode: req.body.mode,
                note: req.body.note || 'Settlement (हिसाब)',
                clientRequestId: req.body.clientRequestId,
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
                debitPaise: balancePaise < 0 ? absAmount : 0,
                creditPaise: balancePaise > 0 ? absAmount : 0,
                refType: 'settlement',
                refId: payment._id,
                narration: req.body.note || 'Settlement (हिसाब)',
                createdBy: req.user._id,
              },
            ],
            createOpts
          );
          if (!session) fallbackCleanup.txId = tx._id;

          const freshLabour = await Labour.findOne({ _id: labour._id, kilnId: req.kilnId }).session(
            session || null
          );
          const beforeLabour = freshLabour.toObject({ depopulate: true });
          freshLabour.lastSettledAt = new Date();
          await freshLabour.save(opts);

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

          await recordAudit(
            {
              kilnId: req.kilnId,
              actorId: req.user._id,
              action: 'update',
              entity: 'Labour',
              entityId: freshLabour._id,
              before: beforeLabour,
              after: freshLabour,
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

      return res.status(201).json({
        success: true,
        data: {
          settlement: createdPayment,
          newBalancePaise: 0,
        },
      });
    } catch (err) {
      return next(err);
    }
  }
);

module.exports = router;
