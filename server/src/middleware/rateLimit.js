const rateLimit = require('express-rate-limit');

const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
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
  max: 5,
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
  max: 30,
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

module.exports = { authRateLimiter, pinRateLimiter, exportRateLimiter };
