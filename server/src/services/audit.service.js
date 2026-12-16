const mongoose = require('mongoose');
const { AuditLog } = require('../models/AuditLog');

const SENSITIVE_KEYS = new Set([
  'pinHash',
  'passwordHash',
  'refreshTokens',
  'tokens',
  'pin',
  'password',
  'token',
  'refreshToken',
  'accessToken',
  'inviteCode',
  'codeHash',
]);

function toPlainObject(value) {
  if (value === null || value === undefined) return value;
  if (typeof value.toObject === 'function') {
    return value.toObject({ depopulate: true });
  }
  return value;
}

function redactSensitive(input) {
  const value = toPlainObject(input);
  if (value === null || value === undefined) return value;
  if (value instanceof Date || value instanceof mongoose.Types.ObjectId) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactSensitive(item));
  }
  if (typeof value === 'object') {
    const out = {};
    for (const [key, val] of Object.entries(value)) {
      if (SENSITIVE_KEYS.has(key)) {
        out[key] = '[REDACTED]';
      } else {
        out[key] = redactSensitive(val);
      }
    }
    return out;
  }
  return value;
}

async function recordAudit(
  { kilnId = null, actorId = null, actorLabel = null, action, entity, entityId = null, before = null, after = null, meta = null },
  session = null
) {
  const payload = {
    kilnId,
    actorId,
    actorLabel,
    action,
    entity,
    entityId,
    before: before ? redactSensitive(before) : null,
    after: after ? redactSensitive(after) : null,
    meta: meta ? redactSensitive(meta) : null,
  };
  if (session) {
    const [doc] = await AuditLog.create([payload], { session, ordered: true });
    return doc;
  }
  return AuditLog.create(payload);
}

async function createWithAudit(Model, data, { kilnId, actorId, entity }, session = null) {
  const docData = { ...data, kilnId };
  const doc = session
    ? (await Model.create([docData], { session, ordered: true }))[0]
    : await Model.create(docData);

  await recordAudit(
    {
      kilnId,
      actorId,
      action: 'create',
      entity: entity || Model.modelName,
      entityId: doc._id,
      before: null,
      after: doc,
    },
    session
  );
  return doc;
}

async function updateWithAudit(Model, filter, update, { kilnId, actorId, entity }, session = null) {
  const scopedFilter = { ...filter, kilnId };
  const existing = await Model.findOne(scopedFilter).session(session || null);
  if (!existing) return null;

  const before = existing.toObject({ depopulate: true });
  Object.assign(existing, update);
  await existing.save({ session: session || undefined });

  await recordAudit(
    {
      kilnId,
      actorId,
      action: 'update',
      entity: entity || Model.modelName,
      entityId: existing._id,
      before,
      after: existing,
    },
    session
  );
  return existing;
}

async function softDeleteWithAudit(Model, filter, { kilnId, actorId, entity }, session = null) {
  const scopedFilter = { ...filter, kilnId };
  const existing = await Model.findOne(scopedFilter).session(session || null);
  if (!existing) return null;

  const before = existing.toObject({ depopulate: true });
  existing.isDeleted = true;
  existing.deletedBy = actorId;
  existing.deletedAt = new Date();
  await existing.save({ session: session || undefined });

  await recordAudit(
    {
      kilnId,
      actorId,
      action: 'soft_delete',
      entity: entity || Model.modelName,
      entityId: existing._id,
      before,
      after: existing,
    },
    session
  );
  return existing;
}

module.exports = {
  redactSensitive,
  recordAudit,
  createWithAudit,
  updateWithAudit,
  softDeleteWithAudit,
};
