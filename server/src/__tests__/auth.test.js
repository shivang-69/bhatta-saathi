const request = require('supertest');
const { createApp } = require('../app');
const { User, MAX_REFRESH_TOKENS } = require('../models/User');
const { Membership } = require('../models/Membership');
const { AuditLog } = require('../models/AuditLog');

const app = createApp();

const baseOwner = {
  kilnName: 'Shree Ram Bhatta',
  kilnType: 'zigzag',
  location: 'Meerut, UP',
  ownerName: 'Ramesh Sharma',
  mobile: '9876543210',
  pin: '1234',
  password: 'secretPassword1',
};

describe('Auth API', () => {
  test('registers a new kiln + owner with Membership and returns tokens', async () => {
    const res = await request(app).post('/api/v1/auth/register').send(baseOwner);

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.accessToken).toBeDefined();
    expect(res.body.data.refreshToken).toBeDefined();
    expect(res.body.data.activeRole).toBe('owner');
    expect(res.body.data.activeKiln.name).toBe('Shree Ram Bhatta');
    expect(res.body.data.activeKiln.kilnType).toBe('zigzag');
    expect(res.body.data.memberships).toHaveLength(1);
    expect(res.body.data.user.mobile).toBe('9876543210');
  });

  test('rejects duplicate mobile registration', async () => {
    await request(app).post('/api/v1/auth/register').send(baseOwner);
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ ...baseOwner, kilnName: 'Another Bhatta' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('MOBILE_EXISTS');
  });

  test('logs in with PIN and optional password', async () => {
    await request(app).post('/api/v1/auth/register').send(baseOwner);

    const pinRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ mobile: baseOwner.mobile, pin: '1234' });
    expect(pinRes.status).toBe(200);
    expect(pinRes.body.data.accessToken).toBeDefined();

    const passRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ mobile: baseOwner.mobile, password: baseOwner.password });
    expect(passRes.status).toBe(200);
    expect(passRes.body.data.accessToken).toBeDefined();
  });

  test('locks account after 5 failed login attempts and blocks subsequent attempts', async () => {
    await request(app).post('/api/v1/auth/register').send(baseOwner);

    for (let i = 0; i < 4; i += 1) {
      const failRes = await request(app)
        .post('/api/v1/auth/login')
        .send({ mobile: baseOwner.mobile, pin: '9999' });
      expect(failRes.status).toBe(401);
    }

    const fifthRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ mobile: baseOwner.mobile, pin: '9999' });
    expect(fifthRes.status).toBe(429);
    expect(fifthRes.body.error.code).toBe('ACCOUNT_LOCKED');

    // Even correct PIN is blocked while locked
    const lockedRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ mobile: baseOwner.mobile, pin: '1234' });
    expect(lockedRes.status).toBe(429);
    expect(lockedRes.body.error.code).toBe('ACCOUNT_LOCKED');
  });

  test('rotates refresh token and revokes entire family on reuse', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send(baseOwner);
    const token1 = reg.body.data.refreshToken;

    const ref1 = await request(app).post('/api/v1/auth/refresh').send({ refreshToken: token1 });
    expect(ref1.status).toBe(200);
    const token2 = ref1.body.data.refreshToken;
    expect(token2).not.toBe(token1);

    // Reuse old token1 -> must detect reuse and revoke entire family (including token2)
    const reuseRes = await request(app).post('/api/v1/auth/refresh').send({ refreshToken: token1 });
    expect(reuseRes.status).toBe(401);
    expect(reuseRes.body.error.code).toBe('TOKEN_REUSE_DETECTED');

    const afterRevoke = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: token2 });
    expect(afterRevoke.status).toBe(401);
  });

  test('caps refreshTokens array at MAX_REFRESH_TOKENS', async () => {
    await request(app).post('/api/v1/auth/register').send(baseOwner);

    for (let i = 0; i < MAX_REFRESH_TOKENS + 3; i += 1) {
      await request(app)
        .post('/api/v1/auth/login')
        .send({ mobile: baseOwner.mobile, pin: '1234' });
    }

    const user = await User.findOne({ mobile: baseOwner.mobile }).select('+refreshTokens');
    expect(user.refreshTokens.length).toBeLessThanOrEqual(MAX_REFRESH_TOKENS);
  });

  test('logout revokes refresh token and preferences update displayMode', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send(baseOwner);
    const { accessToken, refreshToken } = reg.body.data;

    const prefRes = await request(app)
      .patch('/api/v1/auth/me/preferences')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ displayMode: 'hi' });
    expect(prefRes.status).toBe(200);
    expect(prefRes.body.data.user.displayMode).toBe('hi');

    const logoutRes = await request(app)
      .post('/api/v1/auth/logout')
      .send({ refreshToken });
    expect(logoutRes.status).toBe(200);

    const refreshAfterLogout = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken });
    expect(refreshAfterLogout.status).toBe(401);
  });

  test('POST /users/:id/reset-pin is owner-only, rejects self/owner, returns Cache-Control no-store, clears lockout, revokes tokens, and omits PIN from AuditLog and logs', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send(baseOwner);
    const ownerToken = reg.body.data.accessToken;
    const ownerId = reg.body.data.user.id;
    const kilnId = reg.body.data.activeKiln.id;

    const munshiCreate = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Munshi R', mobile: '9876543211', pin: '2580', role: 'munshi' });
    const munshiId = munshiCreate.body.data.user.userId;

    await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Acc R', mobile: '9876543212', pin: '3690', role: 'accountant' });

    const owner2User = await User.create({
      name: 'Owner 2',
      mobile: '9876543213',
      pinHash: 'dummyhash',
    });
    await Membership.create({ userId: owner2User._id, kilnId, role: 'owner', isActive: true });
    const owner2Id = String(owner2User._id);

    const munshiLogin = await request(app).post('/api/v1/auth/login').send({
      mobile: '9876543211',
      pin: '2580',
    });
    const munshiToken = munshiLogin.body.data.accessToken;
    const munshiRefresh = munshiLogin.body.data.refreshToken;
    const accToken = (
      await request(app).post('/api/v1/auth/login').send({ mobile: '9876543212', pin: '3690' })
    ).body.data.accessToken;

    expect(
      (await request(app).post(`/api/v1/users/${munshiId}/reset-pin`).set('Authorization', `Bearer ${munshiToken}`)).status
    ).toBe(403);
    expect(
      (await request(app).post(`/api/v1/users/${munshiId}/reset-pin`).set('Authorization', `Bearer ${accToken}`)).status
    ).toBe(403);

    expect(
      (await request(app).post(`/api/v1/users/${ownerId}/reset-pin`).set('Authorization', `Bearer ${ownerToken}`)).status
    ).toBe(403);
    expect(
      (await request(app).post(`/api/v1/users/${owner2Id}/reset-pin`).set('Authorization', `Bearer ${ownerToken}`)).status
    ).toBe(403);

    for (let i = 0; i < 5; i += 1) {
      await request(app).post('/api/v1/auth/login').send({ mobile: '9876543211', pin: '9999' });
    }
    const lockedRes = await request(app).post('/api/v1/auth/login').send({ mobile: '9876543211', pin: '2580' });
    expect(lockedRes.status).toBe(429);

    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

    const resetRes = await request(app)
      .post(`/api/v1/users/${munshiId}/reset-pin`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(resetRes.status).toBe(200);
    expect(resetRes.headers['cache-control']).toBe('no-store');
    const newPin = resetRes.body.data.pin;
    expect(newPin).toMatch(/^\d{4}$/);
    expect(/^(\d)\1{3}$/.test(newPin)).toBe(false);

    const loggedText = [...logSpy.mock.calls, ...errSpy.mock.calls].flat().join(' ');
    expect(loggedText).not.toContain(newPin);
    logSpy.mockRestore();
    errSpy.mockRestore();

    const audits = await AuditLog.find({ kilnId, entity: 'User', entityId: munshiId }).lean();
    expect(JSON.stringify(audits)).not.toContain(newPin);

    expect(
      (await request(app).post('/api/v1/auth/login').send({ mobile: '9876543211', pin: '2580' })).status
    ).toBe(401);
    expect(
      (await request(app).post('/api/v1/auth/refresh').send({ refreshToken: munshiRefresh })).status
    ).toBe(401);
    expect(
      (await request(app).post('/api/v1/auth/login').send({ mobile: '9876543211', pin: newPin })).status
    ).toBe(200);
  });

  test('POST /users/:id/reset-pin refuses user with another kiln membership (USER_HAS_OTHER_KILN) and returns 404 for cross-kiln user', async () => {
    const regA = await request(app).post('/api/v1/auth/register').send(baseOwner);
    const ownerAToken = regA.body.data.accessToken;

    const regB = await request(app).post('/api/v1/auth/register').send({
      ...baseOwner,
      kilnName: 'Second Bhatta',
      mobile: '9876543299',
    });
    const ownerBToken = regB.body.data.accessToken;

    const mA = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ name: 'Shared Munshi', mobile: '9876543255', pin: '2468', role: 'munshi' });
    const sharedUserId = mA.body.data.user.userId;

    expect(
      (await request(app).post(`/api/v1/users/${sharedUserId}/reset-pin`).set('Authorization', `Bearer ${ownerBToken}`)).status
    ).toBe(404);

    await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${ownerBToken}`)
      .send({ name: 'Shared Munshi', mobile: '9876543255', pin: '2468', role: 'munshi' });

    const multiRes = await request(app)
      .post(`/api/v1/users/${sharedUserId}/reset-pin`)
      .set('Authorization', `Bearer ${ownerAToken}`);
    expect(multiRes.status).toBe(409);
    expect(multiRes.body.error.code).toBe('USER_HAS_OTHER_KILN');
  });

  test('POST /users/:id/reset-pin enforces pinRateLimiter', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send(baseOwner);
    const ownerToken = reg.body.data.accessToken;
    const m = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Rate Munshi', mobile: '9876543266', pin: '2468', role: 'munshi' });
    const mId = m.body.data.user.userId;

    process.env.ENABLE_PIN_RATE_LIMIT_TEST = 'true';
    try {
      for (let i = 0; i < 5; i += 1) {
        const ok = await request(app)
          .post(`/api/v1/users/${mId}/reset-pin`)
          .set('Authorization', `Bearer ${ownerToken}`);
        expect(ok.status).toBe(200);
      }
      const blocked = await request(app)
        .post(`/api/v1/users/${mId}/reset-pin`)
        .set('Authorization', `Bearer ${ownerToken}`);
      expect(blocked.status).toBe(429);
      expect(blocked.body.error.code).toBe('RATE_LIMITED');
    } finally {
      delete process.env.ENABLE_PIN_RATE_LIMIT_TEST;
    }
  });

  test('POST /auth/change-pin verifies current PIN, updates PIN, revokes other refresh tokens, and omits PIN from AuditLog', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send(baseOwner);
    const kilnId = reg.body.data.activeKiln.id;

    const l1 = await request(app).post('/api/v1/auth/login').send({ mobile: baseOwner.mobile, pin: baseOwner.pin });
    const l2 = await request(app).post('/api/v1/auth/login').send({ mobile: baseOwner.mobile, pin: baseOwner.pin });

    const wrong = await request(app)
      .post('/api/v1/auth/change-pin')
      .set('Authorization', `Bearer ${l1.body.data.accessToken}`)
      .send({ currentPin: '0000', newPin: '7531' });
    expect(wrong.status).toBe(401);

    const ok = await request(app)
      .post('/api/v1/auth/change-pin')
      .set('Authorization', `Bearer ${l1.body.data.accessToken}`)
      .send({
        currentPin: baseOwner.pin,
        newPin: '7531',
        refreshToken: l1.body.data.refreshToken,
      });
    expect(ok.status).toBe(200);
    expect(ok.headers['cache-control']).toBe('no-store');

    expect(
      (await request(app).post('/api/v1/auth/refresh').send({ refreshToken: l1.body.data.refreshToken })).status
    ).toBe(200);
    expect(
      (await request(app).post('/api/v1/auth/refresh').send({ refreshToken: l2.body.data.refreshToken })).status
    ).toBe(401);
    expect(
      (await request(app).post('/api/v1/auth/login').send({ mobile: baseOwner.mobile, pin: '7531' })).status
    ).toBe(200);

    const audits = await AuditLog.find({ kilnId, entity: 'User' }).lean();
    expect(JSON.stringify(audits)).not.toContain('7531');
  });

  test('POST /auth/change-pin counts wrong current PIN toward account lockout (429 ACCOUNT_LOCKED)', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send(baseOwner);
    const token = reg.body.data.accessToken;

    for (let i = 0; i < 4; i += 1) {
      const res = await request(app)
        .post('/api/v1/auth/change-pin')
        .set('Authorization', `Bearer ${token}`)
        .send({ currentPin: '0000', newPin: '7531' });
      expect(res.status).toBe(401);
    }

    const fifth = await request(app)
      .post('/api/v1/auth/change-pin')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPin: '0000', newPin: '7531' });
    expect(fifth.status).toBe(429);
    expect(fifth.body.error.code).toBe('ACCOUNT_LOCKED');

    const whileLocked = await request(app)
      .post('/api/v1/auth/change-pin')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPin: baseOwner.pin, newPin: '7531' });
    expect(whileLocked.status).toBe(429);
    expect(whileLocked.body.error.code).toBe('ACCOUNT_LOCKED');
  });
});
