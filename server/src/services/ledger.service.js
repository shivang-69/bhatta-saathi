const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const { Transaction } = require('../models/Transaction');

function getTodayIST() {
  const now = new Date();
  const istString = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  return istString; // YYYY-MM-DD
}

function getYesterdayIST() {
  const now = new Date(Date.now() - 86400000);
  return now.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function validateEntryDateForRole(entryDate, role, staleEntryDays = 30) {
  const today = getTodayIST();
  if (entryDate > today) {
    throw new AppError('Future entryDate is not allowed', 400, 'FUTURE_DATE_NOT_ALLOWED');
  }
  const ageDays = Math.round(
    (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${entryDate}T00:00:00Z`)) / 86400000
  );
  if (role === 'munshi' && ageDays > 1) {
    throw new AppError(
      'मुंशी केवल आज या कल की एंट्री कर सकते हैं / Munshi can only create entries for today or yesterday',
      403,
      'DATE_NOT_ALLOWED_FOR_ROLE'
    );
  }
  if (ageDays > staleEntryDays) {
    return { code: 'STALE_ENTRY_DATE', entryDate, ageDays, staleEntryDays };
  }
  return null;
}

function isTransactionUnsupportedError(err) {
  const msg = String(err && err.message ? err.message : '');
  return (
    err?.code === 20 ||
    err?.codeName === 'IllegalOperation' ||
    msg.includes('Transaction numbers are only allowed on a replica set')
  );
}

async function runAtomic(fn, compensateFn = null) {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } catch (err) {
    if (!isTransactionUnsupportedError(err)) {
      throw err;
    }
    try {
      return await fn(null);
    } catch (fallbackErr) {
      if (compensateFn) {
        await compensateFn().catch(() => {});
      }
      throw fallbackErr;
    }
  } finally {
    await session.endSession();
  }
}

async function computeLabourBalance(kilnId, labour, session = null) {
  const agg = Transaction.aggregate([
    {
      $match: {
        kilnId: new mongoose.Types.ObjectId(kilnId),
        accountType: 'labour',
        accountId: new mongoose.Types.ObjectId(labour._id),
      },
    },
    {
      $group: {
        _id: null,
        totalDebit: { $sum: '$debitPaise' },
        totalCredit: { $sum: '$creditPaise' },
      },
    },
  ]);
  if (session) agg.session(session);
  const rows = await agg;
  const totals = rows[0] || { totalDebit: 0, totalCredit: 0 };
  return (labour.openingBalancePaise || 0) + totals.totalDebit - totals.totalCredit;
}

async function computeBalancesForLabours(kilnId, labours) {
  if (!labours.length) return new Map();
  const ids = labours.map((l) => new mongoose.Types.ObjectId(l._id));
  const rows = await Transaction.aggregate([
    {
      $match: {
        kilnId: new mongoose.Types.ObjectId(kilnId),
        accountType: 'labour',
        accountId: { $in: ids },
      },
    },
    {
      $group: {
        _id: '$accountId',
        totalDebit: { $sum: '$debitPaise' },
        totalCredit: { $sum: '$creditPaise' },
      },
    },
  ]);

  const txMap = new Map(rows.map((r) => [String(r._id), r]));
  const balanceMap = new Map();
  for (const labour of labours) {
    const totals = txMap.get(String(labour._id)) || { totalDebit: 0, totalCredit: 0 };
    balanceMap.set(
      String(labour._id),
      (labour.openingBalancePaise || 0) + totals.totalDebit - totals.totalCredit
    );
  }
  return balanceMap;
}

async function getLabourLedgerPaginated({
  kilnId,
  labour,
  fromDate,
  toDate,
  page = 1,
  limit = 20,
}) {
  const baseFilter = {
    kilnId,
    accountType: 'labour',
    accountId: labour._id,
  };

  // Balance before fromDate
  let startingBalance = labour.openingBalancePaise || 0;
  if (fromDate) {
    const priorAgg = await Transaction.aggregate([
      {
        $match: {
          kilnId: new mongoose.Types.ObjectId(kilnId),
          accountType: 'labour',
          accountId: new mongoose.Types.ObjectId(labour._id),
          entryDate: { $lt: fromDate },
        },
      },
      {
        $group: {
          _id: null,
          totalDebit: { $sum: '$debitPaise' },
          totalCredit: { $sum: '$creditPaise' },
        },
      },
    ]);
    if (priorAgg[0]) {
      startingBalance += priorAgg[0].totalDebit - priorAgg[0].totalCredit;
    }
  }

  const rangeFilter = { ...baseFilter };
  if (fromDate || toDate) {
    rangeFilter.entryDate = {};
    if (fromDate) rangeFilter.entryDate.$gte = fromDate;
    if (toDate) rangeFilter.entryDate.$lte = toDate;
  }

  const total = await Transaction.countDocuments(rangeFilter);
  const skip = (page - 1) * limit;

  // If page > 1, add net of skipped entries in range to startingBalance
  let running = startingBalance;
  if (skip > 0) {
    const skippedEntries = await Transaction.find(rangeFilter)
      .sort({ entryDate: 1, createdAt: 1, _id: 1 })
      .limit(skip)
      .select('debitPaise creditPaise')
      .lean();
    for (const item of skippedEntries) {
      running += (item.debitPaise || 0) - (item.creditPaise || 0);
    }
  }

  const items = await Transaction.find(rangeFilter)
    .sort({ entryDate: 1, createdAt: 1, _id: 1 })
    .skip(skip)
    .limit(limit)
    .lean();

  const entries = items.map((item) => {
    running += (item.debitPaise || 0) - (item.creditPaise || 0);
    return {
      ...item,
      id: String(item._id),
      runningBalancePaise: running,
    };
  });

  const currentBalancePaise = await computeLabourBalance(kilnId, labour);

  return {
    openingBalancePaise: labour.openingBalancePaise || 0,
    startingBalancePaise: startingBalance,
    currentBalancePaise,
    entries,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

module.exports = {
  getTodayIST,
  getYesterdayIST,
  validateEntryDateForRole,
  runAtomic,
  computeLabourBalance,
  computeBalancesForLabours,
  getLabourLedgerPaginated,
};
