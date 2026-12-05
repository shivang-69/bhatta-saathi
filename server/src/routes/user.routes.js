const express = require('express');
const AppError = require('../utils/AppError');
const { User } = require('../models/User');
const { Membership } = require('../models/Membership');
const { recordAudit } = require('../services/audit.service');
const { hashPin, hashPassword } = require('../services/token.service');
const { authenticate } = require('../middleware/auth');
const { requireRole } = require('../middleware/roles');
const { scopeToKiln } = require('../middleware/tenantScope');
const { validate } = require('../middleware/validate');
const { createStaffSchema } = require('../validators/user.validator');

const router = express.Router();

router.use(authenticate, scopeToKiln, requireRole('owner'));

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

module.exports = router;
