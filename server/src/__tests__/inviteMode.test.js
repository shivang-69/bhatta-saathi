const express = require('express');
const mongoose = require('mongoose');
const request = require('supertest');
const { createApp } = require('../app');
const { Invite, generateInviteCode, hashInviteCode } = require('../models/Invite');
const { RateLimitBucket } = require('../models/RateLimitBucket');
const { Kiln } = require('../models/Kiln');
const { User } = require('../models/User');
const { Membership } = require('../models/Membership');
const { ProductItem } = require('../models/ProductItem');
const { FuelType } = require('../models/FuelType');
const { Party } = require('../models/Party');
const partyModel = require('../models/Party');
const { AuditLog } = require('../models/AuditLog');
const { createInviteGlobalRateLimiter } = require('../middleware/rateLimit');
const { provisionKilnWithOwner } = require('../services/kilnProvisioning.service');

async function createTestInvite({ lockedMobile = null, expiresAt = undefined, usedAt = null } = {}) {
  const code = generateInviteCode();
  const invite = await Invite.create({
    codeHash: hashInviteCode(code),
    lockedMobile,
    ...(expiresAt ? { expiresAt } : {}),
    usedAt,
    maxUses: 1,
    createdBy: 'cli',
  });
  return { code, invite };
}

describe('Milestone 2: Invite-mode registration, atomic consumption & rate limiting', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    jest.restoreAllMocks();
  });

  test('1-2. valid invite registers, sets mustChangePin=false, consumes invite, and cannot be reused', async () => {
    process.env.REGISTRATION_MODE = 'invite';
    const app = createApp();
    const { code, invite } = await createTestInvite();

    const res1 = await request(app).post('/api/v1/auth/register').send({
      kilnName: 'Invite Kiln 1',
      kilnType: 'BTK',
      ownerName: 'Owner One',
      mobile: '9811110001',
      pin: '7913',
      inviteCode: code,
    });

    expect(res1.status).toBe(201);
    expect(res1.body.data.user.mustChangePin).toBe(false);
    const kilnId = res1.body.data.activeKiln.id;

    const updatedInvite = await Invite.findById(invite._id).lean();
    expect(updatedInvite.usedAt).toBeTruthy();
    expect(String(updatedInvite.usedByKilnId)).toBe(kilnId);

    // Same invite cannot be reused
    const res2 = await request(app).post('/api/v1/auth/register').send({
      kilnName: 'Invite Kiln 2',
      kilnType: 'BTK',
      ownerName: 'Owner Two',
      mobile: '9811110002',
      pin: '7913',
      inviteCode: code,
    });
    expect(res2.status).toBe(403);
    expect(res2.body.error.code).toBe('INVALID_INVITE');
    expect(await Kiln.countDocuments({})).toBe(1);
  });

  test('3-5 & 12. expired, locked-mobile mismatch, wrong, missing, and used codes return identical 403 INVALID_INVITE without leaking', async () => {
    process.env.REGISTRATION_MODE = 'invite';
    const app = createApp();

    const { code: expiredCode, invite: expiredInv } = await createTestInvite({
      expiresAt: new Date(Date.now() - 60000),
    });
    const { code: lockedCode, invite: lockedInv } = await createTestInvite({
      lockedMobile: '9822220001',
    });
    const { code: usedCode } = await createTestInvite({
      usedAt: new Date(Date.now() - 10000),
    });

    const missingRes = await request(app).post('/api/v1/auth/register').send({
      kilnName: 'Missing Code Bhatta',
      ownerName: 'Owner',
      mobile: '9822220002',
      pin: '7913',
    });

    const wrongRes = await request(app).post('/api/v1/auth/register').send({
      kilnName: 'Wrong Code Bhatta',
      ownerName: 'Owner',
      mobile: '9822220003',
      pin: '7913',
      inviteCode: 'WRONGCODE1234567',
    });

    const expiredRes = await request(app).post('/api/v1/auth/register').send({
      kilnName: 'Expired Code Bhatta',
      ownerName: 'Owner',
      mobile: '9822220004',
      pin: '7913',
      inviteCode: expiredCode,
    });

    const mismatchRes = await request(app).post('/api/v1/auth/register').send({
      kilnName: 'Mismatch Bhatta',
      ownerName: 'Owner',
      mobile: '9822220005',
      pin: '7913',
      inviteCode: lockedCode,
    });

    const usedRes = await request(app).post('/api/v1/auth/register').send({
      kilnName: 'Used Code Bhatta',
      ownerName: 'Owner',
      mobile: '9822220006',
      pin: '7913',
      inviteCode: usedCode,
    });

    for (const r of [missingRes, wrongRes, expiredRes, mismatchRes, usedRes]) {
      expect(r.status).toBe(403);
      expect(r.body).toEqual(wrongRes.body);
      expect(r.body.error.code).toBe('INVALID_INVITE');
    }

    // Locked and expired invites remain unconsumed; zero kilns/users created
    expect((await Invite.findById(expiredInv._id).lean()).usedAt).toBeNull();
    expect((await Invite.findById(lockedInv._id).lean()).usedAt).toBeNull();
    expect(await Kiln.countDocuments({})).toBe(0);
    expect(await User.countDocuments({})).toBe(0);

    // Matching lockedMobile succeeds
    const matchRes = await request(app).post('/api/v1/auth/register').send({
      kilnName: 'Matched Bhatta',
      ownerName: 'Owner',
      mobile: '9822220001',
      pin: '7913',
      inviteCode: lockedCode,
    });
    expect(matchRes.status).toBe(201);
  });

  test('6. failure mid-registration rolls back completely, leaving invite unused and zero orphan records', async () => {
    process.env.REGISTRATION_MODE = 'invite';
    const app = createApp();
    const { code, invite } = await createTestInvite();

    const seedSpy = jest
      .spyOn(Party, 'create')
      .mockRejectedValueOnce(new Error('Simulated mid-transaction failure'));

    const res = await request(app).post('/api/v1/auth/register').send({
      kilnName: 'Rollback Bhatta',
      ownerName: 'Rollback Owner',
      mobile: '9833330001',
      pin: '7913',
      inviteCode: code,
    });

    seedSpy.mockRestore();
    expect(res.status).toBe(500);

    const freshInvite = await Invite.findById(invite._id).lean();
    expect(freshInvite.usedAt).toBeNull();
    expect(freshInvite.usedByKilnId).toBeNull();
    expect(await Kiln.countDocuments({})).toBe(0);
    expect(await User.countDocuments({})).toBe(0);
    expect(await Membership.countDocuments({})).toBe(0);
    expect(await ProductItem.collection.countDocuments({})).toBe(0);
    expect(await FuelType.collection.countDocuments({})).toBe(0);
    expect(await Party.collection.countDocuments({})).toBe(0);
    expect(await AuditLog.collection.countDocuments({})).toBe(0);

    // Also refuses to consume invite if transactions are unsupported
    const startSpy = jest.spyOn(mongoose, 'startSession').mockResolvedValueOnce({
      withTransaction: async () => {
        const err = new Error('Transaction numbers are only allowed on a replica set');
        err.code = 20;
        throw err;
      },
      endSession: async () => {},
    });
    await expect(
      provisionKilnWithOwner({
        kilnName: 'NoTx Bhatta',
        ownerName: 'NoTx Owner',
        mobile: '9833330002',
        pin: '7913',
        requireTransaction: true,
        onBeforeCommit: async () => {},
      })
    ).rejects.toMatchObject({ statusCode: 503, code: 'TRANSACTION_REQUIRED' });
    startSpy.mockRestore();
  });

  test('7. concurrent registration requests cannot both consume the same single-use invite', async () => {
    process.env.REGISTRATION_MODE = 'invite';
    const app = createApp();
    const { code, invite } = await createTestInvite();

    const [r1, r2] = await Promise.all([
      request(app).post('/api/v1/auth/register').send({
        kilnName: 'Concurrent A',
        ownerName: 'Owner A',
        mobile: '9844440001',
        pin: '7913',
        inviteCode: code,
      }),
      request(app).post('/api/v1/auth/register').send({
        kilnName: 'Concurrent B',
        ownerName: 'Owner B',
        mobile: '9844440002',
        pin: '7913',
        inviteCode: code,
      }),
    ]);

    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 403]);
    expect(await Kiln.countDocuments({})).toBe(1);
    expect(await User.countDocuments({})).toBe(1);
    const consumed = await Invite.findById(invite._id).lean();
    expect(consumed.usedAt).toBeTruthy();
  });

  test('8. per-IP inviteRateLimiter blocks excessive code guesses with 429', async () => {
    process.env.REGISTRATION_MODE = 'invite';
    process.env.ENABLE_INVITE_RATE_LIMIT_TEST = 'true';
    process.env.RATE_LIMIT_INVITE_IP_MAX = '2';

    const app = createApp();
    for (let i = 0; i < 2; i += 1) {
      const r = await request(app).post('/api/v1/auth/register').send({
        kilnName: 'RL Bhatta',
        ownerName: 'RL Owner',
        mobile: `985555000${i}`,
        pin: '7913',
        inviteCode: 'GUESSCODE1234567',
      });
      expect(r.status).toBe(403);
    }

    const blocked = await request(app).post('/api/v1/auth/register').send({
      kilnName: 'RL Bhatta',
      ownerName: 'RL Owner',
      mobile: '9855550009',
      pin: '7913',
      inviteCode: 'GUESSCODE1234567',
    });
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
  });

  test('9. global invite rate limit works across independent limiter instances via shared DB bucket', async () => {
    process.env.REGISTRATION_MODE = 'invite';
    process.env.ENABLE_INVITE_GLOBAL_RATE_LIMIT_TEST = 'true';
    process.env.RATE_LIMIT_INVITE_GLOBAL_MAX = '3';

    const makeInstance = () => {
      const a = express();
      a.use(createInviteGlobalRateLimiter());
      a.post('/test-invite', (req, res) => res.status(403).json({ ok: false }));
      return a;
    };

    const instanceA = makeInstance();
    const instanceB = makeInstance();

    expect((await request(instanceA).post('/test-invite')).status).toBe(403);
    expect((await request(instanceA).post('/test-invite')).status).toBe(403);
    expect((await request(instanceB).post('/test-invite')).status).toBe(403);

    // 4th attempt on instanceB hits the shared global cap of 3
    const blocked = await request(instanceB).post('/test-invite');
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');

    // Only a single bounded bucket document exists
    expect(await RateLimitBucket.countDocuments({ key: 'invite_global' })).toBe(1);
  });

  test('10-11 & 13. closed mode creates nothing, open mode works with mustChangePin=false', async () => {
    process.env.REGISTRATION_MODE = 'closed';
    const closedApp = createApp();
    const closedRes = await request(closedApp).post('/api/v1/auth/register').send({
      kilnName: 'Closed Bhatta',
      ownerName: 'Owner',
      mobile: '9866660001',
      pin: '7913',
    });
    expect(closedRes.status).toBe(403);
    expect(closedRes.body.error.code).toBe('REGISTRATION_CLOSED');
    expect(await Kiln.countDocuments({})).toBe(0);

    process.env.REGISTRATION_MODE = 'open';
    const openApp = createApp();
    const openRes = await request(openApp).post('/api/v1/auth/register').send({
      kilnName: 'Open Bhatta',
      ownerName: 'Owner',
      mobile: '9866660002',
      pin: '7913',
    });
    expect(openRes.status).toBe(201);
    expect(openRes.body.data.user.mustChangePin).toBe(false);
  });
});
