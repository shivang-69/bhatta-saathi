const express = require('express');
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const { Kiln } = require('../models/Kiln');
const { Party, seedDefaultParty } = require('../models/Party');
const { Sale } = require('../models/Sale');
const { Purchase } = require('../models/Purchase');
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
  computePartyRoleBalancesMap,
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

function formatParty(partyDoc, customerBalancePaise = 0, supplierBalancePaise = 0) {
  const obj = typeof partyDoc.toObject === 'function' ? partyDoc.toObject() : { ...partyDoc };
  return {
    ...obj,
    id: String(obj._id),
    balancePaise: customerBalancePaise,
    customerBalancePaise,
    supplierBalancePaise,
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
    const balanceMap = await computePartyRoleBalancesMap(req.kilnId, parties);
    let totalReceivablePaise = 0;
    let totalAdvanceHeldPaise = 0;
    let partiesWithDuesCount = 0;
    let totalSupplierPayablePaise = 0;
    let totalSupplierAdvancePaise = 0;
    let suppliersWithPayableCount = 0;

    for (const p of parties) {
      const { customerBalancePaise, supplierBalancePaise } = balanceMap.get(String(p._id)) || {
        customerBalancePaise: 0,
        supplierBalancePaise: 0,
      };
      if (p.partyType === 'customer' || p.partyType === 'both') {
        if (customerBalancePaise > 0) {
          totalReceivablePaise += customerBalancePaise;
          partiesWithDuesCount += 1;
        } else if (customerBalancePaise < 0) {
          totalAdvanceHeldPaise += Math.abs(customerBalancePaise);
        }
      }
      if (p.partyType === 'supplier' || p.partyType === 'both') {
        if (supplierBalancePaise < 0) {
          totalSupplierPayablePaise += Math.abs(supplierBalancePaise);
          suppliersWithPayableCount += 1;
        } else if (supplierBalancePaise > 0) {
          totalSupplierAdvancePaise += supplierBalancePaise;
        }
      }
    }

    return res.json({
      success: true,
      data: {
        totalReceivablePaise,
        totalAdvanceHeldPaise,
        partiesWithDuesCount,
        totalSupplierPayablePaise,
        totalSupplierAdvancePaise,
        suppliersWithPayableCount,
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
    const balanceMap = await computePartyRoleBalancesMap(req.kilnId, parties);

    return res.json({
      success: true,
      data: {
        parties: parties.map((p) => {
          const b = balanceMap.get(String(p._id)) || {
            customerBalancePaise: 0,
            supplierBalancePaise: 0,
          };
          return formatParty(p, b.customerBalancePaise, b.supplierBalancePaise);
        }),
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
      data: {
        party: formatParty(
          party,
          party.openingBalancePaise || 0,
          party.supplierOpeningBalancePaise || 0
        ),
      },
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
    const [customerBalancePaise, supplierBalancePaise] = await Promise.all([
      computePartyBalance(req.kilnId, party, null, 'customer'),
      computePartyBalance(req.kilnId, party, null, 'supplier'),
    ]);
    return res.json({
      success: true,
      data: { party: formatParty(party, customerBalancePaise, supplierBalancePaise) },
    });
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
    const [customerBalancePaise, supplierBalancePaise] = await Promise.all([
      computePartyBalance(req.kilnId, updated, null, 'customer'),
      computePartyBalance(req.kilnId, updated, null, 'supplier'),
    ]);
    return res.json({
      success: true,
      data: { party: formatParty(updated, customerBalancePaise, supplierBalancePaise) },
    });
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

    const [hasTx, hasSale, hasPurchase, hasPay] = await Promise.all([
      Transaction.exists({ kilnId: req.kilnId, accountType: 'party', accountId: existing._id }),
      Sale.exists({ kilnId: req.kilnId, partyId: existing._id }),
      Purchase.exists({ kilnId: req.kilnId, supplierId: existing._id }),
      PartyPayment.exists({ kilnId: req.kilnId, partyId: existing._id }),
    ]);
    if (hasTx || hasSale || hasPurchase || hasPay) {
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

    const { from, to, page, limit, ledgerRole: requestedRole } = req.query;
    const ledgerRole =
      requestedRole === 'supplier' || requestedRole === 'customer'
        ? requestedRole
        : party.partyType === 'supplier'
          ? 'supplier'
          : 'customer';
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
      ledgerRole,
    });
    const [customerBalancePaise, supplierBalancePaise] = await Promise.all([
      ledgerRole === 'customer'
        ? ledger.closingBalancePaise
        : computePartyBalance(req.kilnId, party, null, 'customer'),
      ledgerRole === 'supplier'
        ? ledger.closingBalancePaise
        : computePartyBalance(req.kilnId, party, null, 'supplier'),
    ]);
    return res.json({
      success: true,
      data: {
        party: formatParty(party, customerBalancePaise, supplierBalancePaise),
        ledgerRole,
        ...ledger,
      },
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
