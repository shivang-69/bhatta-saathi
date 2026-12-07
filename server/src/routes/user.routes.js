const express = require('express');
const crypto = require('crypto');
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const { User } = require('../models/User');
const { Membership } = require('../models/Membership');
const { recordAudit } = require('../services/audit.service');
const { runAtomic } = require('../services/ledger.service');
const { hashPin, hashPassword } = require('../services/token.service');
const { authenticate } = require('../middleware/auth');
const { requireRole } = require('../middleware/roles');
const { scopeToKiln } = require('../middleware/tenantScope');
const { validate } = require('../middleware/validate');
const { pinRateLimiter } = require('../middleware/rateLimit');
const { createStaffSchema } = require('../validators/user.validator');

const router = express.Router();

router.use(authenticate, scopeToKiln, requireRole('owner'));

function isTrivialPin(pin) {
  if (/^(\d)\1{3}$/.test(pin)) return true; // 0000, 1111, etc.
  if (/^(\d{2})\1$/.test(pin)) return true; // 1212, 0101, etc.
  const digits = pin.split('').map(Number);
  const inc = digits.every((d, i) => i === 0 || d === digits[i - 1] + 1);
  const dec = digits.every((d, i) => i === 0 || d === digits[i - 1] - 1);
  return inc || dec;
}

function generateSecurePin() {
  let pin;
  do {
    pin = String(crypto.randomInt(0, 10000)).padStart(4, '0');
  } while (isTrivialPin(pin));
  return pin;
}

router.get('/', async (req, res, next) => {
  try {
    const memberships = await Membership.find({
      kilnId: req.kilnId,
      isActive: true,
    })
      .populate('userId', 'name mobile displayMode')
      .sort({ createdAt: 1 });

    const staff = memberships
      .filter((m) => m.userId)
      .map((m) => ({
        membershipId: String(m._id),
        userId: String(m.userId._id),
        name: m.userId.name,
        mobile: m.userId.mobile,
        displayMode: m.userId.displayMode,
        role: m.role,
        createdAt: m.createdAt,
      }));

    return res.json({ success: true, data: { users: staff } });
  } catch (err) {
    return next(err);
  }
});

router.post('/', validate(createStaffSchema), async (req, res, next) => {
  try {
    const { name, mobile, pin, password, role } = req.body;

    let user = await User.findOne({ mobile });
    let createdNewUser = false;

    if (!user) {
      const pinHash = await hashPin(pin);
      const passwordHash = password ? await hashPassword(password) : null;
      user = await User.create({
        name,
        mobile,
        pinHash,
        passwordHash,
      });
      createdNewUser = true;
    } else {
      const existingMembership = await Membership.findOne({
        userId: user._id,
        kilnId: req.kilnId,
      });
      if (existingMembership) {
        throw new AppError('User is already a member of this kiln', 409, 'MEMBERSHIP_EXISTS');
      }
    }

    let membership;
    try {
      membership = await Membership.create({
        userId: user._id,
        kilnId: req.kilnId,
        role,
        isActive: true,
      });
    } catch (err) {
      if (createdNewUser && user?._id) {
        await User.deleteOne({ _id: user._id }).catch(() => {});
      }
      throw err;
    }

    await recordAudit({
      kilnId: req.kilnId,
      actorId: req.user._id,
      action: 'create',
      entity: 'Membership',
      entityId: membership._id,
      before: null,
      after: membership,
    });

    return res.status(201).json({
      success: true,
      data: {
        user: {
          membershipId: String(membership._id),
          userId: String(user._id),
          name: user.name,
          mobile: user.mobile,
          displayMode: user.displayMode,
          role: membership.role,
        },
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/:id/reset-pin', pinRateLimiter, async (req, res, next) => {
  try {
    const targetUserId = req.params.id;
    if (!mongoose.Types.ObjectId.isValid(targetUserId)) {
      throw new AppError('Invalid user ID', 400, 'INVALID_ID');
    }
    if (String(targetUserId) === String(req.user._id)) {
      throw new AppError('Cannot reset your own PIN via this route', 403, 'CANNOT_RESET_OWN_PIN');
    }

    const membership = await Membership.findOne({
      kilnId: req.kilnId,
      userId: targetUserId,
      isActive: true,
    });
    if (!membership) {
      throw new AppError('Staff member not found in this kiln', 404, 'NOT_FOUND');
    }
    if (membership.role === 'owner') {
      throw new AppError('Cannot reset another owner PIN', 403, 'CANNOT_RESET_OWNER_PIN');
    }

    const otherMembershipCount = await Membership.countDocuments({
      userId: targetUserId,
      isActive: true,
      kilnId: { $ne: req.kilnId },
    });
    if (otherMembershipCount > 0) {
      throw new AppError(
        'यह व्यक्ति दूसरे भट्ठे में भी काम करता है, उनसे खुद PIN बदलने को कहें / This user also works at another bhatta, ask them to change their own PIN',
        409,
        'USER_HAS_OTHER_KILN'
      );
    }

    const newPin = generateSecurePin();
    const newPinHash = await hashPin(newPin);

    await runAtomic(async (session) => {
      const opts = session ? { session } : {};
      const targetUser = await User.findById(targetUserId).session(session || null);
      if (!targetUser) {
        throw new AppError('User not found', 404, 'NOT_FOUND');
      }

      targetUser.pinHash = newPinHash;
      targetUser.failedLoginAttempts = 0;
      targetUser.lockoutLevel = 0;
      targetUser.lockedUntil = null;
      targetUser.refreshTokens = [];
      await targetUser.save(opts);

      await recordAudit(
        {
          kilnId: req.kilnId,
          actorId: req.user._id,
          action: 'update',
          entity: 'User',
          entityId: targetUser._id,
          before: null,
          after: null,
          meta: { pinReset: true },
        },
        session
      );
    });

    res.set('Cache-Control', 'no-store');
    return res.json({
      success: true,
      data: {
        userId: String(targetUserId),
        pin: newPin,
      },
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
