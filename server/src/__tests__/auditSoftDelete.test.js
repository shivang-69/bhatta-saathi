const mongoose = require('mongoose');
const softDeletePlugin = require('../db/softDeletePlugin');
const { tenantPlugin } = require('../db/tenantPlugin');
const { AuditLog } = require('../models/AuditLog');
const {
  createWithAudit,
  updateWithAudit,
  softDeleteWithAudit,
  redactSensitive,
} = require('../services/audit.service');

const sampleSchema = new mongoose.Schema({
  title: { type: String, required: true },
  pinHash: { type: String },
  amountPaise: { type: Number, default: 0 },
});
sampleSchema.plugin(softDeletePlugin);
sampleSchema.plugin(tenantPlugin);

const SampleDoc =
  mongoose.models.SampleAuditDoc || mongoose.model('SampleAuditDoc', sampleSchema);

describe('AuditLog & Soft Delete', () => {
  const kilnId = new mongoose.Types.ObjectId();
  const actorId = new mongoose.Types.ObjectId();

  test('createWithAudit, updateWithAudit, softDeleteWithAudit work and redact sensitive fields', async () => {
    const created = await createWithAudit(
      SampleDoc,
      { title: 'Batch 1', pinHash: 'secret-hash', amountPaise: 50000 },
      { kilnId, actorId }
    );
    expect(created.title).toBe('Batch 1');

    const updated = await updateWithAudit(
      SampleDoc,
      { _id: created._id },
      { title: 'Batch 1 Updated', amountPaise: 75000 },
      { kilnId, actorId }
    );
    expect(updated.title).toBe('Batch 1 Updated');

    const deleted = await softDeleteWithAudit(
      SampleDoc,
      { _id: created._id },
      { kilnId, actorId }
    );
    expect(deleted.isDeleted).toBe(true);
    expect(String(deleted.deletedBy)).toBe(String(actorId));
    expect(deleted.deletedAt).toBeInstanceOf(Date);

    // Excluded from find, findOne, countDocuments, aggregate
    expect(await SampleDoc.find({ kilnId })).toHaveLength(0);
    expect(await SampleDoc.findOne({ kilnId, _id: created._id })).toBeNull();
    expect(await SampleDoc.countDocuments({ kilnId })).toBe(0);
    const agg = await SampleDoc.aggregate([{ $match: { kilnId } }]);
    expect(agg).toHaveLength(0);

    // Included only when includeDeleted: true
    const withDeleted = await SampleDoc.find({ kilnId }).setOptions({ includeDeleted: true });
    expect(withDeleted).toHaveLength(1);

    // AuditLog entries exist and redacted pinHash
    const logs = await AuditLog.find({ kilnId }).sort({ createdAt: 1 });
    expect(logs).toHaveLength(3);
    expect(logs[0].action).toBe('create');
    expect(logs[0].after.pinHash).toBe('[REDACTED]');
    expect(logs[1].action).toBe('update');
    expect(logs[1].before.title).toBe('Batch 1');
    expect(logs[1].after.title).toBe('Batch 1 Updated');
    expect(logs[2].action).toBe('soft_delete');
  });

  test('redactSensitive redacts nested sensitive keys', () => {
    const redacted = redactSensitive({
      name: 'Test',
      pinHash: 'abc',
      passwordHash: 'def',
      refreshTokens: [{ tokenHash: 'xyz' }],
      nested: { password: '123', tokens: ['t1'] },
    });

    expect(redacted.name).toBe('Test');
    expect(redacted.pinHash).toBe('[REDACTED]');
    expect(redacted.passwordHash).toBe('[REDACTED]');
    expect(redacted.refreshTokens).toBe('[REDACTED]');
    expect(redacted.nested.password).toBe('[REDACTED]');
    expect(redacted.nested.tokens).toBe('[REDACTED]');
  });

  test('AuditLog is append-only and blocks updates and deletes', async () => {
    const log = await AuditLog.create({
      kilnId,
      actorId,
      action: 'create',
      entity: 'Test',
    });

    await expect(
      AuditLog.updateOne({ _id: log._id, kilnId }, { $set: { entity: 'Tampered' } })
    ).rejects.toThrow(/append-only/);

    await expect(
      AuditLog.findOneAndUpdate({ _id: log._id, kilnId }, { $set: { entity: 'Tampered' } })
    ).rejects.toThrow(/append-only/);

    await expect(AuditLog.deleteOne({ _id: log._id })).rejects.toThrow(/append-only/);
    await expect(AuditLog.deleteMany({})).rejects.toThrow(/append-only/);
  });
});
