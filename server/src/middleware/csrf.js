const crypto = require('crypto');
const AppError = require('../utils/AppError');
const { getEnv } = require('../config/env');
const { parseExpiryToDate, verifyRefreshToken } = require('../services/token.service');

const REFRESH_COOKIE_NAME = 'bs_refresh_token';
const CSRF_COOKIE_NAME = 'bs_csrf_token';

function getCookieBaseOptions() {
  const env = getEnv();
  const isProd = env.nodeEnv === 'production';
  const opts = {
    secure: isProd,
    sameSite: env.cookieSameSite,
  };
  if (env.cookieDomain) {
    opts.domain = env.cookieDomain;
  }
  return opts;
}

function setAuthCookies(res, rawRefreshToken, familyId) {
  const env = getEnv();
  const base = getCookieBaseOptions();
  const maxAge = Math.max(1000, parseExpiryToDate(env.jwtRefreshExpiresIn).getTime() - Date.now());

  res.cookie(REFRESH_COOKIE_NAME, rawRefreshToken, {
    ...base,
    httpOnly: true,
    path: '/api/v1/auth',
    maxAge,
  });

  const nonce = crypto.randomBytes(24).toString('hex');
  const csrfToken = familyId ? `${familyId}.${nonce}` : nonce;
  res.cookie(CSRF_COOKIE_NAME, csrfToken, {
    ...base,
    httpOnly: true,
    path: '/api/v1/auth',
    maxAge,
  });

  return csrfToken;
}

function clearAuthCookies(res) {
  const base = getCookieBaseOptions();
  res.clearCookie(REFRESH_COOKIE_NAME, {
    ...base,
    httpOnly: true,
    path: '/api/v1/auth',
  });
  res.clearCookie(CSRF_COOKIE_NAME, {
    ...base,
    httpOnly: true,
    path: '/api/v1/auth',
  });
  // Also clear any legacy JS-readable CSRF cookie at path '/' from earlier builds
  res.clearCookie(CSRF_COOKIE_NAME, {
    ...base,
    httpOnly: false,
    path: '/',
  });
}

function extractRequestOrigin(req) {
  if (req.headers.origin) {
    return String(req.headers.origin).trim();
  }
  if (req.headers.referer) {
    try {
      return new URL(String(req.headers.referer)).origin;
    } catch {
      return '__INVALID_REFERER__';
    }
  }
  return null;
}

function requireCsrf(req, res, next) {
  const env = getEnv();
  const requestOrigin = extractRequestOrigin(req);

  if (env.nodeEnv === 'production' && !requestOrigin) {
    return next(new AppError('Missing Origin or Referer header', 403, 'CSRF_ORIGIN_REJECTED'));
  }

  if (requestOrigin && !env.clientOrigins.includes(requestOrigin)) {
    return next(new AppError('Origin not allowed for CSRF check', 403, 'CSRF_ORIGIN_REJECTED'));
  }

  const cookieToken = req.cookies?.[CSRF_COOKIE_NAME];
  const headerToken = req.headers['x-csrf-token'];

  if (
    typeof cookieToken !== 'string' ||
    typeof headerToken !== 'string' ||
    cookieToken.length === 0 ||
    cookieToken.length !== headerToken.length
  ) {
    return next(new AppError('Invalid or missing CSRF token', 403, 'CSRF_TOKEN_INVALID'));
  }

  const a = Buffer.from(cookieToken, 'utf8');
  const b = Buffer.from(headerToken, 'utf8');
  if (!crypto.timingSafeEqual(a, b)) {
    return next(new AppError('Invalid or missing CSRF token', 403, 'CSRF_TOKEN_INVALID'));
  }

  // Bind CSRF token to the refresh token's familyId if a refresh cookie is present
  const rawRefresh = req.cookies?.[REFRESH_COOKIE_NAME];
  if (rawRefresh) {
    try {
      const payload = verifyRefreshToken(rawRefresh);
      const tokenFamily = cookieToken.includes('.') ? cookieToken.split('.')[0] : null;
      if (!payload?.familyId || tokenFamily !== payload.familyId) {
        return next(new AppError('CSRF token does not match session', 403, 'CSRF_TOKEN_INVALID'));
      }
    } catch {
      // Let the route handler return 401 for invalid/expired refresh tokens
    }
  }

  return next();
}

module.exports = {
  REFRESH_COOKIE_NAME,
  CSRF_COOKIE_NAME,
  setAuthCookies,
  clearAuthCookies,
  requireCsrf,
};
