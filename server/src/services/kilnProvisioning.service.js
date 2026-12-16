const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const { Kiln } = require('../models/Kiln');
const { seedDefaultProductItems, ProductItem } = require('../models/ProductItem');
const { seedDefaultFuelTypes, FuelType } = require('../models/FuelType');
const { seedDefaultParty, Party } = require('../models/Party');
const { User } = require('../models/User');
const { Membership } = require('../models/Membership');
const { AuditLog } = require('../models/AuditLog');
const { recordAudit } = require('./audit.service');
const { hashPin, hashPassword } = require('./token.service');
const { isTrivialPin } = require('../utils/pin');

function isTransactionUnsupportedError(err) {
  const msg = String(err && err.message ? err.message : '');
  return (
    err?.code === 20 ||
    err?.codeName === 'IllegalOperation' ||
    msg.includes('Transaction numbers are only allowed on a replica set')
  );
}

/**
 * Provisions a new Kiln, owner User, Membership, default seeds, and AuditLog atomically.
 * Token generation and cookie handling remain the responsibility of the caller (HTTP route or CLI).
 */
async function provisionKilnWithOwner({
  kilnName,
  kilnType = 'BTK',
  location = '',
  ownerName,
  mobile,
  pin,
  password,
  displayMode = 'bilingual',
  mustChangePin = false,
  actorMarker = null,
  onBeforeCommit = null,
  requireTransaction = false,
}) {
  if (isTrivialPin(pin)) {
    throw new AppError('PIN is too weak; choose a less predictable 4-digit PIN', 400, 'PIN_TOO_WEAK');
  }

  const existingUser = await User.findOne({ mobile });
  if (existingUser) {
    throw new AppError('Mobile number is already registered', 409, 'MOBILE_EXISTS');
  }

  const pinHash = await hashPin(pin);
  const passwordHash = password ? await hashPassword(password) : null;

  let fallbackCleanup = {};

  const performCreation = async (session = null) => {
    const opts = session ? { session } : {};
    const createOpts = session ? { session, ordered: true } : {};

    const [kiln] = await Kiln.create(
      [
        {
          name: kilnName,
          kilnType,
          location,
        },
      ],
      createOpts
    );
    if (!session) fallbackCleanup.kilnId = kiln._id;

    const [user] = await User.create(
      [
        {
          name: ownerName,
          mobile,
          pinHash,
          passwordHash,
          displayMode,
          mustChangePin: Boolean(mustChangePin),
        },
      ],
      createOpts
    );
    if (!session) fallbackCleanup.userId = user._id;

    kiln.ownerUserId = user._id;
    await kiln.save(opts);

    const [membership] = await Membership.create(
      [
        {
          userId: user._id,
          kilnId: kiln._id,
          role: 'owner',
          isActive: true,
        },
      ],
      createOpts
    );
    if (!session) fallbackCleanup.membershipId = membership._id;

    await seedDefaultProductItems(kiln._id, session);
    await seedDefaultFuelTypes(kiln._id, session);
    await seedDefaultParty(kiln._id, session);

    const auditMeta = actorMarker ? { actor: actorMarker } : undefined;

    await recordAudit(
      {
        kilnId: kiln._id,
        actorId: user._id,
        action: 'create',
        entity: 'Kiln',
        entityId: kiln._id,
        before: null,
        after: kiln,
        ...(auditMeta ? { meta: auditMeta } : {}),
      },
      session
    );

    await recordAudit(
      {
        kilnId: kiln._id,
        actorId: user._id,
        action: 'create',
        entity: 'Membership',
        entityId: membership._id,
        before: null,
        after: membership,
        ...(auditMeta ? { meta: auditMeta } : {}),
      },
      session
    );

    if (typeof onBeforeCommit === 'function') {
      await onBeforeCommit({ kiln, user, membership, session });
    }

    return {
      createdKiln: kiln,
      createdUser: user,
      createdMembership: membership,
    };
  };

  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await performCreation(session);
    });
    return result;
  } catch (txErr) {
    if (!isTransactionUnsupportedError(txErr) || requireTransaction || typeof onBeforeCommit === 'function') {
      if (isTransactionUnsupportedError(txErr) && (requireTransaction || typeof onBeforeCommit === 'function')) {
        throw new AppError('Database transactions are required for this operation', 503, 'TRANSACTION_REQUIRED');
      }
      throw txErr;
    }
    try {
      fallbackCleanup = {};
      return await performCreation(null);
    } catch (fallbackErr) {
      if (fallbackCleanup.kilnId) {
        await AuditLog.deleteMany({ kilnId: fallbackCleanup.kilnId }).catch(() => {});
        await ProductItem.deleteMany({ kilnId: fallbackCleanup.kilnId }).catch(() => {});
        await FuelType.deleteMany({ kilnId: fallbackCleanup.kilnId }).catch(() => {});
        await Party.deleteMany({ kilnId: fallbackCleanup.kilnId }).catch(() => {});
      }
      if (fallbackCleanup.membershipId) {
        await Membership.deleteOne({ _id: fallbackCleanup.membershipId }).catch(() => {});
      }
      if (fallbackCleanup.userId) {
        await User.deleteOne({ _id: fallbackCleanup.userId }).catch(() => {});
      }
      if (fallbackCleanup.kilnId) {
        await Kiln.deleteOne({ _id: fallbackCleanup.kilnId }).catch(() => {});
      }
      throw fallbackErr;
    }
  } finally {
    await session.endSession();
  }
}

module.exports = {
  provisionKilnWithOwner,
};
