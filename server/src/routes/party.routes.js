const express = require('express');
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const { Kiln } = require('../models/Kiln');
const { Party, seedDefaultParty } = require('../models/Party');
const { Sale } = require('../models/Sale');
const { PartyPayment } = require('../models/PartyPayment');
const { Transaction } = require('../models/Transaction');
const { authenticate } = require('../middleware/auth');
const { scopeToKiln } = require('../middleware/tenantScope');
const { requireRole } = require('../middleware/roles');
const { validate } = require('../middleware/validate');
const { createWithAudit, updateWithAudit, softDeleteWithAudit } = require('../services/audit.service');
const { runAtomic } = require('../services/ledger.service');
const {
  computePartyBalance,
  computePartyBalanceMap,
  getPartyLedger,
} = require('../services/partyLedger.service');
const { createPartySchema, updatePartySchema } = require('../validators/partySales.validator');

const router = express.Router();

router.use(authenticate, scopeToKiln, requireRole('owner', 'accountant'));

function diffDaysInclusive(from, to) {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  return Math.round((b - a) / 86400000) + 1;
}

function formatParty(partyDoc, balancePaise = 0) {
  const obj = typeof partyDoc.toObject === 'function' ? partyDoc.toObject() : { ...partyDoc };
  return {
    ...obj,
    id: String(obj._id),
    balancePaise,
  };
}

router.post('/seed-default', requireRole('owner'), async (req, res, next) => {
  try {
    const result = await runAtomic((session) => seedDefaultParty(req.kilnId, session));
    return res.json({
      success: true,
      data: {
        party: formatParty(result.party, 0),
        created: result.created,
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/summary', async (req, res, next) => {
  try {
    const parties = await Party.find({ kilnId: req.kilnId }).lean();
    const balanceMap = await computePartyBalanceMap(req.kilnId, parties);
    let totalReceivablePaise = 0;
    let totalAdvanceHeldPaise = 0;
    let partiesWithDuesCount = 0;

    for (const p of parties) {
      const bal = balanceMap.get(String(p._id)) || 0;
      if (bal > 0) {
        totalReceivablePaise += bal;
        partiesWithDuesCount += 1;
      } else if (bal < 0) {
        totalAdvanceHeldPaise += Math.abs(bal);
      }
    }

    return res.json({
      success: true,
      data: {
        totalReceivablePaise,
        totalAdvanceHeldPaise,
        partiesWithDuesCount,
        totalParties: parties.length,
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/', async (req, res, next) => {
  try {
    const { search, partyType, isActive } = req.query;
    const filter = { kilnId: req.kilnId };
    if (partyType) filter.partyType = partyType;
    if (isActive !== undefined) filter.isActive = isActive === 'true';
    if (search && search.trim()) {
      const re = new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ name: re }, { mobile: re }, { village: re }];
    }

    const parties = await Party.find(filter).sort({ isCashCustomer: -1, name: 1 }).lean();
    const balanceMap = await computePartyBalanceMap(req.kilnId, parties);

    return res.json({
      success: true,
      data: {
        parties: parties.map((p) => formatParty(p, balanceMap.get(String(p._id)) || 0)),
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/', validate(createPartySchema), async (req, res, next) => {
  try {
    const party = await runAtomic((session) =>
      createWithAudit(
        Party,
        req.body,
        { kilnId: req.kilnId, actorId: req.user._id, entity: 'Party' },
        session
      )
    );
    return res.status(201).json({
      success: true,
      data: { party: formatParty(party, party.openingBalancePaise || 0) },
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw new AppError('Invalid party ID', 400, 'INVALID_ID');
    }
    const party = await Party.findOne({ _id: req.params.id, kilnId: req.kilnId });
    if (!party) throw new AppError('Party not found', 404, 'NOT_FOUND');
    const balancePaise = await computePartyBalance(req.kilnId, party);
    return res.json({ success: true, data: { party: formatParty(party, balancePaise) } });
  } catch (err) {
    return next(err);
  }
});

router.patch('/:id', validate(updatePartySchema), async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw new AppError('Invalid party ID', 400, 'INVALID_ID');
    }
    const updated = await runAtomic((session) =>
      updateWithAudit(
        Party,
        { _id: req.params.id },
        req.body,
        { kilnId: req.kilnId, actorId: req.user._id, entity: 'Party' },
        session
      )
    );
    if (!updated) throw new AppError('Party not found', 404, 'NOT_FOUND');
    const balancePaise = await computePartyBalance(req.kilnId, updated);
    return res.json({ success: true, data: { party: formatParty(updated, balancePaise) } });
  } catch (err) {
    return next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw new AppError('Invalid party ID', 400, 'INVALID_ID');
    }
    const existing = await Party.findOne({ _id: req.params.id, kilnId: req.kilnId });
    if (!existing) throw new AppError('Party not found', 404, 'NOT_FOUND');

    const [hasTx, hasSale, hasPay] = await Promise.all([
      Transaction.exists({ kilnId: req.kilnId, accountType: 'party', accountId: existing._id }),
      Sale.exists({ kilnId: req.kilnId, partyId: existing._id }),
      PartyPayment.exists({ kilnId: req.kilnId, partyId: existing._id }),
    ]);
    if (hasTx || hasSale || hasPay) {
      throw new AppError(
        'Cannot delete party with existing transactions; deactivate instead',
        409,
        'PARTY_HAS_TRANSACTIONS'
      );
    }

    await runAtomic((session) =>
      softDeleteWithAudit(
        Party,
        { _id: req.params.id },
        { kilnId: req.kilnId, actorId: req.user._id, entity: 'Party' },
        session
      )
    );
    return res.json({ success: true, data: { deleted: true } });
  } catch (err) {
    return next(err);
  }
});

router.get('/:id/ledger', async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw new AppError('Invalid party ID', 400, 'INVALID_ID');
    }
    const party = await Party.findOne({ _id: req.params.id, kilnId: req.kilnId });
    if (!party) throw new AppError('Party not found', 404, 'NOT_FOUND');

    const { from, to, page, limit } = req.query;
    if (from && !/^\d{4}-\d{2}-\d{2}$/.test(from)) {
      throw new AppError('Invalid from date', 400, 'INVALID_DATE');
    }
    if (to && !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
      throw new AppError('Invalid to date', 400, 'INVALID_DATE');
    }
    if (from && to) {
      if (from > to) {
        throw new AppError('from date must be <= to date', 400, 'INVALID_DATE_RANGE');
      }
      const kiln = await Kiln.findById(req.kilnId).select('settings.maxReportRangeDays').lean();
      const maxDays = kiln?.settings?.maxReportRangeDays ?? 366;
      if (diffDaysInclusive(from, to) > maxDays) {
        throw new AppError(`Date range exceeds max (${maxDays} days)`, 400, 'RANGE_TOO_LARGE');
      }
    }

    const ledger = await getPartyLedger({
      kilnId: req.kilnId,
      party,
      from,
      to,
      page,
      limit,
    });
    return res.json({
      success: true,
      data: {
        party: formatParty(party, ledger.closingBalancePaise),
        ...ledger,
      },
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
