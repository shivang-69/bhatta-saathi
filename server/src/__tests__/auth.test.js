const request = require('supertest');
const { createApp } = require('../app');
const { User, MAX_REFRESH_TOKENS } = require('../models/User');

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
});
