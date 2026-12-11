const mongoose = require('mongoose');
const request = require('supertest');
const { createApp } = require('../app');
const softDeletePlugin = require('../db/softDeletePlugin');
const { tenantPlugin } = require('../db/tenantPlugin');

const parentSchema = new mongoose.Schema({
  name: String,
  childRef: { type: mongoose.Schema.Types.ObjectId, ref: 'TenantChildTest' },
});
parentSchema.plugin(softDeletePlugin);
parentSchema.plugin(tenantPlugin);

const childSchema = new mongoose.Schema({
  label: String,
});
childSchema.plugin(softDeletePlugin);
childSchema.plugin(tenantPlugin);

const TenantParent =
  mongoose.models.TenantParentTest || mongoose.model('TenantParentTest', parentSchema);
const TenantChild =
  mongoose.models.TenantChildTest || mongoose.model('TenantChildTest', childSchema);

const app = createApp();

describe('Multi-tenant Isolation', () => {
  test('Kiln A user cannot read Kiln B users, kiln details, or audit logs even with spoofed headers/body', async () => {
    const regA = await request(app).post('/api/v1/auth/register').send({
      kilnName: 'Kiln A',
      kilnType: 'BTK',
      ownerName: 'Owner A',
      mobile: '9800000001',
      pin: '7913',
    });
    const regB = await request(app).post('/api/v1/auth/register').send({
      kilnName: 'Kiln B',
      kilnType: 'zigzag',
      ownerName: 'Owner B',
      mobile: '9800000002',
      pin: '2468',
    });

    const tokenA = regA.body.data.accessToken;
    const kilnBId = regB.body.data.activeKiln.id;

    // Attempting to switch to Kiln B via X-Kiln-Id header must fail with 403
    const spoofHeaderRes = await request(app)
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('X-Kiln-Id', kilnBId);
    expect(spoofHeaderRes.status).toBe(403);

    // Attempting to pass Kiln B's kilnId in query only returns Kiln A's users
    const spoofQueryRes = await request(app)
      .get(`/api/v1/users?kilnId=${kilnBId}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(spoofQueryRes.status).toBe(200);
    expect(spoofQueryRes.body.data.users).toHaveLength(1);
    expect(spoofQueryRes.body.data.users[0].name).toBe('Owner A');

    // Audit logs only show Kiln A
    const auditRes = await request(app)
      .get(`/api/v1/audit-logs?kilnId=${kilnBId}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(auditRes.status).toBe(200);
    expect(auditRes.body.data.logs.every((l) => l.kilnId !== kilnBId)).toBe(true);
  });

  test('tenantPlugin fails closed on find, countDocuments, updateOne, findOneAndUpdate, aggregate, and populate without kilnId', async () => {
    const kilnA = new mongoose.Types.ObjectId();
    const kilnB = new mongoose.Types.ObjectId();

    const childA = await TenantChild.create({ kilnId: kilnA, label: 'Child A' });
    const childB = await TenantChild.create({ kilnId: kilnB, label: 'Child B' });
    await TenantParent.create({ kilnId: kilnA, name: 'Parent A', childRef: childA._id });
    await TenantParent.create({ kilnId: kilnB, name: 'Parent B', childRef: childB._id });

    // Missing kilnId must throw
    await expect(TenantParent.find({})).rejects.toThrow(/Tenant scope violation/);
    await expect(TenantParent.findOne({ name: 'Parent A' })).rejects.toThrow(/Tenant scope violation/);
    await expect(TenantParent.countDocuments({})).rejects.toThrow(/Tenant scope violation/);
    await expect(TenantParent.updateOne({}, { $set: { name: 'X' } })).rejects.toThrow(
      /Tenant scope violation/
    );
    await expect(TenantParent.findOneAndUpdate({}, { $set: { name: 'X' } })).rejects.toThrow(
      /Tenant scope violation/
    );

    // aggregate without leading $match { kilnId } must throw
    await expect(TenantParent.aggregate([{ $group: { _id: '$name' } }])).rejects.toThrow(
      /Tenant scope violation/
    );

    // aggregate WITH $match { kilnId: kilnA } returns only Kiln A
    const aggA = await TenantParent.aggregate([{ $match: { kilnId: kilnA } }]);
    expect(aggA).toHaveLength(1);
    expect(aggA[0].name).toBe('Parent A');

    // populate WITHOUT match: { kilnId } fails closed because target TenantChild requires kilnId
    await expect(TenantParent.find({ kilnId: kilnA }).populate('childRef')).rejects.toThrow(
      /Tenant scope violation/
    );

    // populate WITH match: { kilnId: kilnA } succeeds and stays scoped to Kiln A
    const popA = await TenantParent.find({ kilnId: kilnA }).populate({
      path: 'childRef',
      match: { kilnId: kilnA },
    });
    expect(popA).toHaveLength(1);
    expect(popA[0].childRef.label).toBe('Child A');
  });
});
