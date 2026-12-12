const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { getEnv } = require('../config/env');

const BCRYPT_ROUNDS = 10;
const DUMMY_PIN_HASH = bcrypt.hashSync('0000', BCRYPT_ROUNDS);

function hmacPin(pin) {
  const { pinPepper } = getEnv();
  return crypto.createHmac('sha256', pinPepper).update(String(pin)).digest('hex');
}

async function hashPin(pin) {
  const peppered = hmacPin(pin);
  return bcrypt.hash(peppered, BCRYPT_ROUNDS);
}

async function verifyPin(pin, pinHash) {
  const peppered = hmacPin(pin);
  return bcrypt.compare(peppered, pinHash);
}

async function hashPassword(password) {
  return bcrypt.hash(String(password), BCRYPT_ROUNDS);
}

async function verifyPassword(password, passwordHash) {
  if (!passwordHash) return false;
  return bcrypt.compare(String(password), passwordHash);
}

function hashToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
}

function signAccessToken({ userId, kilnId, role }) {
  const { jwtAccessSecret, jwtAccessExpiresIn } = getEnv();
  return jwt.sign(
    {
      sub: String(userId),
      kilnId: kilnId ? String(kilnId) : null,
      role: role || null,
      type: 'access',
    },
    jwtAccessSecret,
    { expiresIn: jwtAccessExpiresIn }
  );
}

function signRefreshToken({ userId, familyId }) {
  const { jwtRefreshSecret, jwtRefreshExpiresIn } = getEnv();
  const jti = crypto.randomUUID();
  return jwt.sign(
    {
      sub: String(userId),
      familyId,
      jti,
      type: 'refresh',
    },
    jwtRefreshSecret,
    { expiresIn: jwtRefreshExpiresIn }
  );
}

function verifyAccessToken(token) {
  const { jwtAccessSecret } = getEnv();
  return jwt.verify(token, jwtAccessSecret);
}

function verifyRefreshToken(token) {
  const { jwtRefreshSecret } = getEnv();
  return jwt.verify(token, jwtRefreshSecret);
}

function parseExpiryToDate(expiresInStr) {
  const match = /^(\d+)([smhd])$/.exec(String(expiresInStr || '30d'));
  const msMap = { s: 1000, m: 60000, h: 3600000, d: 86400000 };
  if (!match) return new Date(Date.now() + 30 * 86400000);
  return new Date(Date.now() + parseInt(match[1], 10) * msMap[match[2]]);
}

module.exports = {
  hmacPin,
  DUMMY_PIN_HASH,
  hashPin,
  verifyPin,
  hashPassword,
  verifyPassword,
  hashToken,
  signAccessToken,
  signRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
  parseExpiryToDate,
};
