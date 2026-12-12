const express = require('express');
const crypto = require('crypto');
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const { getEnv } = require('../config/env');
const { Kiln } = require('../models/Kiln');
const { seedDefaultProductItems } = require('../models/ProductItem');
const { seedDefaultFuelTypes } = require('../models/FuelType');
const { seedDefaultParty } = require('../models/Party');
const { User, MAX_REFRESH_TOKENS } = require('../models/User');
const { Membership } = require('../models/Membership');
const { recordAudit } = require('../services/audit.service');
const {
  DUMMY_PIN_HASH,
  hashPin,
  verifyPin,
  hashPassword,
  verifyPassword,
  hashToken,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  parseExpiryToDate,
} = require('../services/token.service');
const { validate } = require('../middleware/validate');
const { authRateLimiter, pinRateLimiter } = require('../middleware/rateLimit');
const { authenticate } = require('../middleware/auth');
const {
  REFRESH_COOKIE_NAME,
  CSRF_COOKIE_NAME,
  setAuthCookies,
  clearAuthCookies,
  requireCsrf,
} = require('../middleware/csrf');
const { runAtomic } = require('../services/ledger.service');
const { isTrivialPin } = require('../utils/pin');
const {
  registerSchema,
  loginSchema,
  refreshSchema,
  logoutSchema,
  preferencesSchema,
  changePinSchema,
} = require('../validators/auth.validator');

const router = express.Router();

const LOCKOUT_MINUTES = [5, 15, 60];
const MAX_FAILED_ATTEMPTS = 5;

function pushCappedRefreshToken(user, rawRefreshToken, familyId) {
  const { jwtRefreshExpiresIn } = getEnv();
  const now = new Date();
  const validExisting = (user.refreshTokens || []).filter((t) => t.expiresAt > now);
  const trimmed = validExisting.slice(-(MAX_REFRESH_TOKENS - 1));
  trimmed.push({
    tokenHash: hashToken(rawRefreshToken),
    familyId,
    expiresAt: parseExpiryToDate(jwtRefreshExpiresIn),
    createdAt: now,
  });
  user.refreshTokens = trimmed;
}

function sanitizeUser(user) {
  return {
    id: String(user._id),
    name: user.name,
    mobile: user.mobile,
    displayMode: user.displayMode,
    mustChangePin: Boolean(user.mustChangePin),
  };
}

function formatMembership(membership) {
  const kiln = membership.kilnId;
  const kilnObj =
    kiln && typeof kiln === 'object' && kiln._id
      ? {
          id: String(kiln._id),
          name: kiln.name,
          kilnType: kiln.kilnType,
          location: kiln.location || '',
        }
      : { id: String(membership.kilnId) };

  return {
    id: String(membership._id),
    kilnId: kilnObj.id,
    kiln: kilnObj,
    role: membership.role,
  };
}

function pickActiveMembership(memberships, requestedKilnId) {
  if (!memberships.length) return null;
  if (requestedKilnId) {
    const found = memberships.find((m) => String(m.kilnId._id || m.kilnId) === String(requestedKilnId));
    if (found) return found;
  }
  return memberships[0];
}

function isTransactionUnsupportedError(err) {
  const msg = String(err && err.message ? err.message : '');
  return (
    err?.code === 20 ||
    err?.codeName === 'IllegalOperation' ||
    msg.includes('Transaction numbers are only allowed on a replica set')
  );
}

router.post('/register', authRateLimiter, validate(registerSchema), async (req, res, next) => {
  try {
    const { kilnName, kilnType, location, ownerName, mobile, pin, password, displayMode } = req.body;

    if (isTrivialPin(pin)) {
      throw new AppError('PIN is too weak; choose a less predictable 4-digit PIN', 400, 'PIN_TOO_WEAK');
    }

    const existingUser = await User.findOne({ mobile });
    if (existingUser) {
      throw new AppError('Mobile number is already registered', 409, 'MOBILE_EXISTS');
    }

    const pinHash = await hashPin(pin);
    const passwordHash = password ? await hashPassword(password) : null;
    const familyId = crypto.randomUUID();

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

      const refreshToken = signRefreshToken({ userId: user._id, familyId });
      pushCappedRefreshToken(user, refreshToken, familyId);
      await user.save(opts);

      await recordAudit(
        {
          kilnId: kiln._id,
          actorId: user._id,
          action: 'create',
          entity: 'Kiln',
          entityId: kiln._id,
          before: null,
          after: kiln,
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
        },
        session
      );

      await seedDefaultProductItems(kiln._id, session);
      await seedDefaultFuelTypes(kiln._id, session);
      await seedDefaultParty(kiln._id, session);

      return {
        createdKiln: kiln,
        createdUser: user,
        createdMembership: membership,
        refreshToken,
        familyId,
      };
    };

    let result;
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        result = await performCreation(session);
      });
    } catch (txErr) {
      if (!isTransactionUnsupportedError(txErr)) {
        throw txErr;
      }
      // Fallback for standalone MongoDB (e.g. local dev / test) with compensating cleanup
      try {
        fallbackCleanup = {};
        result = await performCreation(null);
      } catch (fallbackErr) {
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

    const { createdKiln, createdUser, createdMembership, refreshToken } = result;

    const accessToken = signAccessToken({
      userId: createdUser._id,
      kilnId: createdKiln._id,
      role: 'owner',
    });

    const formattedMembership = formatMembership({
      ...createdMembership.toObject(),
      kilnId: createdKiln,
    });

    const csrfToken = setAuthCookies(res, refreshToken, result.familyId);

    return res.status(201).json({
      success: true,
      data: {
        accessToken,
        csrfToken,
        user: sanitizeUser(createdUser),
        activeKiln: formattedMembership.kiln,
        activeRole: 'owner',
        memberships: [formattedMembership],
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/login', authRateLimiter, validate(loginSchema), async (req, res, next) => {
  try {
    const { mobile, pin, password, kilnId } = req.body;

    const user = await User.findOne({ mobile }).select('+pinHash +passwordHash +refreshTokens');
    if (!user) {
      await verifyPin(pin || '0000', DUMMY_PIN_HASH);
      throw new AppError('Invalid mobile number or PIN', 401, 'INVALID_CREDENTIALS');
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      await verifyPin(pin || '0000', DUMMY_PIN_HASH);
      throw new AppError('Invalid mobile number or PIN', 401, 'INVALID_CREDENTIALS');
    }

    let isValid = false;
    if (pin) {
      isValid = await verifyPin(pin, user.pinHash);
    } else if (password && user.passwordHash) {
      isValid = await verifyPassword(password, user.passwordHash);
    }

    if (!isValid) {
      user.failedLoginAttempts = (user.failedLoginAttempts || 0) + 1;
      if (user.failedLoginAttempts >= MAX_FAILED_ATTEMPTS) {
        user.lockoutLevel = (user.lockoutLevel || 0) + 1;
        const idx = Math.min(user.lockoutLevel - 1, LOCKOUT_MINUTES.length - 1);
        const cooldownMs = LOCKOUT_MINUTES[idx] * 60 * 1000;
        user.lockedUntil = new Date(Date.now() + cooldownMs);
        user.failedLoginAttempts = 0;
        await user.save();

        throw new AppError('Invalid mobile number or PIN', 401, 'INVALID_CREDENTIALS');
      }
      await user.save();
      throw new AppError('Invalid mobile number or PIN', 401, 'INVALID_CREDENTIALS');
    }

    // Reset lockout counters on successful auth
    user.failedLoginAttempts = 0;
    user.lockoutLevel = 0;
    user.lockedUntil = null;

    const memberships = await Membership.find({ userId: user._id, isActive: true }).populate('kilnId');
    const activeMemberships = memberships.filter((m) => m.kilnId && !m.kilnId.isDeleted);

    if (activeMemberships.length === 0) {
      throw new AppError('No active kiln membership found for this user', 403, 'NO_ACTIVE_KILN');
    }

    const active = pickActiveMembership(activeMemberships, kilnId);
    if (kilnId && String(active.kilnId._id) !== String(kilnId)) {
      throw new AppError('Requested kiln not found in user memberships', 403, 'FORBIDDEN_KILN');
    }

    const familyId = crypto.randomUUID();
    const refreshToken = signRefreshToken({ userId: user._id, familyId });
    pushCappedRefreshToken(user, refreshToken, familyId);
    await user.save();

    const accessToken = signAccessToken({
      userId: user._id,
      kilnId: active.kilnId._id,
      role: active.role,
    });

    const formattedMemberships = activeMemberships.map(formatMembership);
    const activeFormatted = formatMembership(active);

    const csrfToken = setAuthCookies(res, refreshToken, familyId);

    return res.json({
      success: true,
      data: {
        accessToken,
        csrfToken,
        user: sanitizeUser(user),
        activeKiln: activeFormatted.kiln,
        activeRole: active.role,
        memberships: formattedMemberships,
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/csrf', (req, res, next) => {
  const csrfToken = req.cookies?.[CSRF_COOKIE_NAME];
  if (!csrfToken) {
    return next(new AppError('No active session', 401, 'UNAUTHORIZED'));
  }
  res.set('Cache-Control', 'no-store');
  return res.json({ success: true, data: { csrfToken } });
});

router.post('/refresh', authRateLimiter, requireCsrf, validate(refreshSchema), async (req, res, next) => {
  try {
    const refreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
    const { kilnId } = req.body || {};
    if (!refreshToken) {
      throw new AppError('Invalid or missing refresh token', 401, 'INVALID_REFRESH_TOKEN');
    }

    let payload;
    try {
      payload = verifyRefreshToken(refreshToken);
    } catch {
      throw new AppError('Invalid or expired refresh token', 401, 'INVALID_REFRESH_TOKEN');
    }

    if (payload.type !== 'refresh' || !payload.sub || !payload.familyId) {
      throw new AppError('Invalid refresh token', 401, 'INVALID_REFRESH_TOKEN');
    }

    const user = await User.findById(payload.sub).select('+refreshTokens');
    if (!user) {
      throw new AppError('User not found', 401, 'UNAUTHORIZED');
    }

    const incomingHash = hashToken(refreshToken);
    const tokenIndex = (user.refreshTokens || []).findIndex((t) => t.tokenHash === incomingHash);

    if (tokenIndex === -1) {
      // Token reuse detected: revoke entire token family
      user.refreshTokens = (user.refreshTokens || []).filter(
        (t) => t.familyId !== payload.familyId
      );
      await user.save();
      throw new AppError(
        'Refresh token reuse detected; token family revoked',
        401,
        'TOKEN_REUSE_DETECTED'
      );
    }

    const storedToken = user.refreshTokens[tokenIndex];
    if (storedToken.expiresAt <= new Date()) {
      user.refreshTokens.splice(tokenIndex, 1);
      await user.save();
      throw new AppError('Refresh token expired', 401, 'REFRESH_TOKEN_EXPIRED');
    }

    // Rotate token within same family
    user.refreshTokens.splice(tokenIndex, 1);
    const newRefreshToken = signRefreshToken({ userId: user._id, familyId: payload.familyId });
    pushCappedRefreshToken(user, newRefreshToken, payload.familyId);
    await user.save();

    const memberships = await Membership.find({ userId: user._id, isActive: true }).populate('kilnId');
    const activeMemberships = memberships.filter((m) => m.kilnId && !m.kilnId.isDeleted);
    const active = pickActiveMembership(activeMemberships, kilnId);
    if (!active) {
      throw new AppError('No active kiln membership found', 403, 'NO_ACTIVE_KILN');
    }

    const accessToken = signAccessToken({
      userId: user._id,
      kilnId: active.kilnId._id,
      role: active.role,
    });

    const csrfToken = setAuthCookies(res, newRefreshToken, payload.familyId);

    return res.json({
      success: true,
      data: {
        accessToken,
        csrfToken,
        user: sanitizeUser(user),
        activeKiln: formatMembership(active).kiln,
        activeRole: active.role,
        memberships: activeMemberships.map(formatMembership),
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/logout', requireCsrf, validate(logoutSchema), async (req, res, next) => {
  try {
    const refreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
    if (refreshToken) {
      try {
        const payload = verifyRefreshToken(refreshToken);
        const user = await User.findById(payload.sub).select('+refreshTokens');
        if (user) {
          user.refreshTokens = (user.refreshTokens || []).filter(
            (t) => t.familyId !== payload.familyId
          );
          await user.save();
        }
      } catch {
        // Ignore invalid/expired token on logout
      }
    }
    clearAuthCookies(res);
    return res.json({ success: true, data: { loggedOut: true } });
  } catch (err) {
    return next(err);
  }
});

router.get('/me', authenticate, async (req, res, next) => {
  try {
    const memberships = await Membership.find({
      userId: req.user._id,
      isActive: true,
    }).populate('kilnId');
    const activeMemberships = memberships.filter((m) => m.kilnId && !m.kilnId.isDeleted);
    const active = pickActiveMembership(activeMemberships, req.kilnId);
    const formattedMemberships = activeMemberships.map(formatMembership);

    return res.json({
      success: true,
      data: {
        user: sanitizeUser(req.user),
        activeKiln: active ? formatMembership(active).kiln : null,
        activeRole: req.role,
        memberships: formattedMemberships,
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.patch('/me/preferences', authenticate, validate(preferencesSchema), async (req, res, next) => {
  try {
    const before = { displayMode: req.user.displayMode };
    req.user.displayMode = req.body.displayMode;
    await req.user.save();

    await recordAudit({
      kilnId: req.kilnId,
      actorId: req.user._id,
      action: 'update',
      entity: 'User',
      entityId: req.user._id,
      before,
      after: { displayMode: req.user.displayMode },
    });

    return res.json({
      success: true,
      data: {
        user: sanitizeUser(req.user),
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/change-pin', authenticate, pinRateLimiter, validate(changePinSchema), async (req, res, next) => {
  try {
    const { currentPin, newPin } = req.body;
    const refreshToken = req.cookies?.[REFRESH_COOKIE_NAME] || req.body.refreshToken;
    const user = await User.findById(req.user._id).select('+pinHash +refreshTokens');
    if (!user) {
      throw new AppError('User not found', 404, 'NOT_FOUND');
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new AppError('Account temporarily locked due to too many failed attempts', 429, 'ACCOUNT_LOCKED', {
        lockedUntil: user.lockedUntil.toISOString(),
      });
    }

    const isValid = await verifyPin(currentPin, user.pinHash);
    if (!isValid) {
      user.failedLoginAttempts = (user.failedLoginAttempts || 0) + 1;
      if (user.failedLoginAttempts >= MAX_FAILED_ATTEMPTS) {
        user.lockoutLevel = (user.lockoutLevel || 0) + 1;
        const idx = Math.min(user.lockoutLevel - 1, LOCKOUT_MINUTES.length - 1);
        const cooldownMs = LOCKOUT_MINUTES[idx] * 60 * 1000;
        user.lockedUntil = new Date(Date.now() + cooldownMs);
        user.failedLoginAttempts = 0;
        await user.save();

        await recordAudit({
          kilnId: req.kilnId,
          actorId: user._id,
          action: 'lockout',
          entity: 'User',
          entityId: user._id,
          meta: { reason: 'failed_change_pin_attempts', lockoutLevel: user.lockoutLevel },
        });
        throw new AppError('Too many failed PIN attempts. Account locked.', 429, 'ACCOUNT_LOCKED', {
          lockedUntil: user.lockedUntil.toISOString(),
        });
      }
      await user.save();
      throw new AppError('Invalid current PIN', 401, 'INVALID_CREDENTIALS');
    }

    if (newPin === currentPin) {
      throw new AppError('New PIN must differ from current PIN', 400, 'PIN_SAME_AS_OLD');
    }

    if (isTrivialPin(newPin)) {
      throw new AppError('PIN is too weak; choose a less predictable 4-digit PIN', 400, 'PIN_TOO_WEAK');
    }

    const newPinHash = await hashPin(newPin);
    const keepTokenHash = refreshToken ? hashToken(refreshToken) : null;

    await runAtomic(async (session) => {
      const opts = session ? { session } : {};
      const freshUser = await User.findById(user._id).select('+pinHash +refreshTokens').session(session || null);
      freshUser.pinHash = newPinHash;
      freshUser.mustChangePin = false;
      freshUser.failedLoginAttempts = 0;
      freshUser.lockoutLevel = 0;
      freshUser.lockedUntil = null;
      freshUser.refreshTokens = keepTokenHash
        ? freshUser.refreshTokens.filter((rt) => rt.tokenHash === keepTokenHash)
        : [];
      await freshUser.save(opts);

      await recordAudit(
        {
          kilnId: req.kilnId,
          actorId: freshUser._id,
          action: 'update',
          entity: 'User',
          entityId: freshUser._id,
          before: null,
          after: null,
          meta: { pinChanged: true },
        },
        session
      );
    });

    res.set('Cache-Control', 'no-store');
    return res.json({ success: true, data: { changed: true } });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
