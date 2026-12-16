const dotenv = require('dotenv');
const path = require('path');
const { z } = require('zod');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const PLACEHOLDER_RE = /(replace-with|changeme|placeholder|example|your-secret|default-secret)/i;

function parseTrustProxy(raw, nodeEnv) {
  if (raw === undefined || raw === '') {
    return nodeEnv === 'production' ? 1 : false;
  }
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  if (/^\d+$/.test(raw)) return parseInt(raw, 10);
  return raw;
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  MONGODB_URI: z.string().optional(),
  JWT_ACCESS_SECRET: z.string().optional(),
  JWT_REFRESH_SECRET: z.string().optional(),
  JWT_ACCESS_EXPIRES_IN: z.string().min(1).default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().min(1).default('30d'),
  PIN_PEPPER: z.string().optional(),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173'),
  COOKIE_DOMAIN: z.string().optional(),
  COOKIE_SAMESITE: z.enum(['lax', 'strict', 'none']).default('lax'),
  TRUST_PROXY: z.string().optional(),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'silent']).optional(),
  REGISTRATION_MODE: z.enum(['open', 'closed', 'invite']).default('closed'),
  SERVE_CLIENT: z.enum(['true', 'false']).optional().default('false'),
  MAX_BODY_SIZE: z.string().min(1).default('1mb'),
  RATE_LIMIT_AUTH_MAX: z.coerce.number().int().min(1).default(30),
  RATE_LIMIT_PIN_MAX: z.coerce.number().int().min(1).default(5),
  RATE_LIMIT_EXPORT_MAX: z.coerce.number().int().min(1).default(30),
  RATE_LIMIT_BACKUP_MAX: z.coerce.number().int().min(1).default(3),
  RATE_LIMIT_HEALTH_MAX: z.coerce.number().int().min(1).default(120),
  RATE_LIMIT_INVITE_IP_MAX: z.coerce.number().int().min(1).default(5),
  RATE_LIMIT_INVITE_GLOBAL_MAX: z.coerce.number().int().min(1).default(30),
});

function getEnv(rawEnv = process.env) {
  const parsed = envSchema.safeParse(rawEnv);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `${i.path.join('.') || 'env'}: ${i.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${issues}`);
  }

  const data = parsed.data;
  const nodeEnv = data.NODE_ENV;

  if (nodeEnv !== 'test') {
    const requiredKeys = ['MONGODB_URI', 'JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET', 'PIN_PEPPER'];
    const missing = requiredKeys.filter((k) => !data[k] || !data[k].trim());
    if (missing.length > 0) {
      throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
    }
  }

  const clientOrigins = data.CLIENT_ORIGIN.split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  if (clientOrigins.length === 0) {
    throw new Error('CLIENT_ORIGIN must contain at least one origin');
  }

  if (nodeEnv === 'production') {
    const secretFields = ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET', 'PIN_PEPPER'];
    for (const field of secretFields) {
      const val = data[field] || '';
      if (val.length < 32) {
        throw new Error(`${field} must be at least 32 characters in production`);
      }
      if (PLACEHOLDER_RE.test(val)) {
        throw new Error(`${field} cannot use a placeholder value in production`);
      }
    }
    if (data.JWT_ACCESS_SECRET === data.JWT_REFRESH_SECRET) {
      throw new Error('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be distinct in production');
    }
    for (const origin of clientOrigins) {
      if (origin === '*' || origin.includes('*')) {
        throw new Error('CLIENT_ORIGIN cannot contain wildcard "*" in production');
      }
      let parsedUrl;
      try {
        parsedUrl = new URL(origin);
      } catch (_) {
        throw new Error(`CLIENT_ORIGIN contains invalid URL: ${origin}`);
      }
      if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
        throw new Error(`CLIENT_ORIGIN must use http or https protocol: ${origin}`);
      }
    }
  }

  const cookieDomain = data.COOKIE_DOMAIN && data.COOKIE_DOMAIN.trim() ? data.COOKIE_DOMAIN.trim() : undefined;

  return {
    nodeEnv,
    port: data.PORT,
    mongoUri: data.MONGODB_URI,
    jwtAccessSecret: data.JWT_ACCESS_SECRET,
    jwtRefreshSecret: data.JWT_REFRESH_SECRET,
    jwtAccessExpiresIn: data.JWT_ACCESS_EXPIRES_IN,
    jwtRefreshExpiresIn: data.JWT_REFRESH_EXPIRES_IN,
    pinPepper: data.PIN_PEPPER,
    clientOrigin: clientOrigins[0],
    clientOrigins,
    cookieDomain,
    cookieSameSite: data.COOKIE_SAMESITE,
    trustProxy: parseTrustProxy(data.TRUST_PROXY, nodeEnv),
    logLevel: data.LOG_LEVEL || (nodeEnv === 'test' ? 'silent' : 'info'),
    registrationMode: data.REGISTRATION_MODE,
    serveClient: data.SERVE_CLIENT === 'true',
    maxBodySize: data.MAX_BODY_SIZE,
    rateLimits: {
      authMax: data.RATE_LIMIT_AUTH_MAX,
      pinMax: data.RATE_LIMIT_PIN_MAX,
      exportMax: data.RATE_LIMIT_EXPORT_MAX,
      backupMax: data.RATE_LIMIT_BACKUP_MAX,
      healthMax: data.RATE_LIMIT_HEALTH_MAX,
      inviteIpMax: data.RATE_LIMIT_INVITE_IP_MAX,
      inviteGlobalMax: data.RATE_LIMIT_INVITE_GLOBAL_MAX,
    },
  };
}

module.exports = { getEnv };
