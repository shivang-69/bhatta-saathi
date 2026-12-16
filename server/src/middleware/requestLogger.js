const crypto = require('crypto');
const { getEnv } = require('../config/env');

const REDACT_KEYS = new Set([
  'pin',
  'newpin',
  'currentpin',
  'pinhash',
  'password',
  'passwordhash',
  'token',
  'accesstoken',
  'refreshtoken',
  'refreshtokens',
  'cookie',
  'set-cookie',
  'authorization',
  'x-csrf-token',
  'invitecode',
  'codehash',
  'secret',
  'mongouri',
  'mongodb_uri',
]);

function getConfiguredSecrets() {
  const env = getEnv();
  return [env.jwtAccessSecret, env.jwtRefreshSecret, env.pinPepper, env.mongoUri].filter(
    (s) => typeof s === 'string' && s.length >= 8
  );
}

function redactString(value, secrets = getConfiguredSecrets()) {
  let out = String(value ?? '');
  out = out.replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]');
  out = out.replace(/mongodb(?:\+srv)?:\/\/[^\s'"]+/gi, '[REDACTED_URI]');
  for (const secret of secrets) {
    if (secret && out.includes(secret)) {
      out = out.split(secret).join('[REDACTED]');
    }
  }
  return out;
}

function redactObject(value, secrets = getConfiguredSecrets()) {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return redactString(value, secrets);
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((item) => redactObject(item, secrets));

  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (REDACT_KEYS.has(k.toLowerCase())) {
      out[k] = '[REDACTED]';
    } else {
      out[k] = redactObject(v, secrets);
    }
  }
  return out;
}

function logJson(level, payload) {
  const env = getEnv();
  if (env.logLevel === 'silent') return;
  const secrets = getConfiguredSecrets();
  const entry = redactObject(
    {
      timestamp: new Date().toISOString(),
      level,
      ...payload,
    },
    secrets
  );
  const line = JSON.stringify(entry);
  if (level === 'error' || level === 'fatal') {
    console.error(line);
  } else {
    console.log(line);
  }
}

function requestLogger(req, res, next) {
  const start = Date.now();
  const reqId =
    typeof req.headers['x-request-id'] === 'string' && req.headers['x-request-id'].trim()
      ? req.headers['x-request-id'].trim().slice(0, 128)
      : crypto.randomUUID();
  req.id = reqId;
  res.setHeader('X-Request-Id', reqId);

  res.on('finish', () => {
    logJson('info', {
      requestId: reqId,
      method: req.method,
      path: req.originalUrl ? req.originalUrl.split('?')[0] : req.path,
      statusCode: res.statusCode,
      durationMs: Date.now() - start,
      ip: req.ip,
      headers: {
        authorization: req.headers.authorization,
        cookie: req.headers.cookie,
      },
    });
  });

  next();
}

module.exports = {
  requestLogger,
  logJson,
  redactObject,
  redactString,
};
