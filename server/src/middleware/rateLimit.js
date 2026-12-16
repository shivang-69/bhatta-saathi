const rateLimit = require('express-rate-limit');
const { getEnv } = require('../config/env');
const { incrementRateLimitBucket } = require('../models/RateLimitBucket');

const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: () => getEnv().rateLimits.authMax,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test' && process.env.ENABLE_RATE_LIMIT_TEST !== 'true',
  message: {
    success: false,
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many authentication requests, please try again later.',
    },
  },
});

const pinRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: () => getEnv().rateLimits.pinMax,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test' && process.env.ENABLE_PIN_RATE_LIMIT_TEST !== 'true',
  message: {
    success: false,
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many PIN reset/change requests, please try again later.',
    },
  },
});

const exportRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: () => getEnv().rateLimits.exportMax,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => String(req.kilnId || req.ip),
  skip: () => process.env.NODE_ENV === 'test' && process.env.ENABLE_EXPORT_RATE_LIMIT_TEST !== 'true',
  message: {
    success: false,
    error: {
      code: 'RATE_LIMITED',
      message: 'बहुत अधिक एक्सपोर्ट अनुरोध, कृपया बाद में प्रयास करें / Too many export requests, please try again later.',
    },
  },
});

const healthRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: () => getEnv().rateLimits.healthMax,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test' && process.env.ENABLE_HEALTH_RATE_LIMIT_TEST !== 'true',
  message: {
    success: false,
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many health check requests.',
    },
  },
});

const inviteRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: () => getEnv().rateLimits.inviteIpMax,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () =>
    getEnv().registrationMode !== 'invite' ||
    (process.env.NODE_ENV === 'test' && process.env.ENABLE_INVITE_RATE_LIMIT_TEST !== 'true'),
  message: {
    success: false,
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many registration attempts, please try again later.',
    },
  },
});

function createInviteGlobalRateLimiter({ windowMs = 15 * 60 * 1000 } = {}) {
  return async function inviteGlobalLimiter(req, res, next) {
    try {
      const env = getEnv();
      if (env.registrationMode !== 'invite') {
        return next();
      }
      if (process.env.NODE_ENV === 'test' && process.env.ENABLE_INVITE_GLOBAL_RATE_LIMIT_TEST !== 'true') {
        return next();
      }
      const bucket = await incrementRateLimitBucket('invite_global', windowMs);
      if (bucket.count > env.rateLimits.inviteGlobalMax) {
        return res.status(429).json({
          success: false,
          error: {
            code: 'RATE_LIMITED',
            message: 'Too many registration attempts, please try again later.',
          },
        });
      }
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

const inviteGlobalRateLimiter = createInviteGlobalRateLimiter();

module.exports = {
  authRateLimiter,
  pinRateLimiter,
  exportRateLimiter,
  healthRateLimiter,
  inviteRateLimiter,
  inviteGlobalRateLimiter,
  createInviteGlobalRateLimiter,
};
