const crypto = require('crypto');

function canonicalize(value) {
  if (value === null || value === undefined) return null;
  if (Array.isArray(value)) return value.map(canonicalize);
  if (typeof value === 'object' && typeof value.toHexString === 'function') {
    return value.toHexString();
  }
  if (typeof value === 'object' && !(value instanceof Date)) {
    const sorted = {};
    for (const key of Object.keys(value).sort()) {
      sorted[key] = canonicalize(value[key]);
    }
    return sorted;
  }
  return value;
}

function hashRequestPayload(payload) {
  const json = JSON.stringify(canonicalize(payload));
  return crypto.createHash('sha256').update(json).digest('hex');
}

module.exports = { hashRequestPayload };
