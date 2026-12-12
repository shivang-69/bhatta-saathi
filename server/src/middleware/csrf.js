const crypto = require('crypto');
const AppError = require('../utils/AppError');
const { getEnv } = require('../config/env');
const { parseExpiryToDate } = require('../services/token.service');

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

function setAuthCookies(res, rawRefreshToken) {
  const env = getEnv();
  const base = getCookieBaseOptions();
  const maxAge = Math.max(1000, parseExpiryToDate(env.jwtRefreshExpiresIn).getTime() - Date.now());

  res.cookie(REFRESH_COOKIE_NAME, rawRefreshToken, {
    ...base,
    httpOnly: true,
    path: '/api/v1/auth',
    maxAge,
  });

  const csrfToken = crypto.randomBytes(24).toString('hex');
  res.cookie(CSRF_COOKIE_NAME, csrfToken, {
    ...base,
    httpOnly: false,
    path: '/',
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

  return next();
}

module.exports = {
  REFRESH_COOKIE_NAME,
  CSRF_COOKIE_NAME,
  setAuthCookies,
  clearAuthCookies,
  requireCsrf,
};
