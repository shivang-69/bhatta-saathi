const request = require('supertest');
const { createApp } = require('../app');
const { User, MAX_REFRESH_TOKENS } = require('../models/User');
const { Membership } = require('../models/Membership');
const { AuditLog } = require('../models/AuditLog');
const { isTrivialPin, generateSecurePin } = require('../utils/pin');

const app = createApp();

function parseCookies(setCookieHeaders = []) {
  const map = {};
  for (const raw of setCookieHeaders) {
    const [pair] = raw.split(';');
    const eq = pair.indexOf('=');
    if (eq > 0) {
      map[pair.slice(0, eq).trim()] = pair.slice(eq + 1).trim();
    }
  }
  return map;
}

function cookieHeader(cookies) {
  return Object.entries(cookies)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

const baseOwner = {
  kilnName: 'Shree Ram Bhatta',
  kilnType: 'zigzag',
  location: 'Meerut, UP',
  ownerName: 'Ramesh Sharma',
  mobile: '9876543210',
  pin: '7913',
  password: 'secretPassword1',
};

describe('Auth API', () => {
  test('registers a new kiln + owner with Membership and returns tokens', async () => {
    const res = await request(app).post('/api/v1/auth/register').send(baseOwner);

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.accessToken).toBeDefined();
    expect(res.body.data.refreshToken).toBeUndefined();
    const cookies = parseCookies(res.headers['set-cookie']);
    expect(cookies.bs_refresh_token).toBeDefined();
    expect(cookies.bs_csrf_token).toBeDefined();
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
      .send({ mobile: baseOwner.mobile, pin: '7913' });
    expect(pinRes.status).toBe(200);
    expect(pinRes.body.data.accessToken).toBeDefined();

    const passRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ mobile: baseOwner.mobile, password: baseOwner.password });
    expect(passRes.status).toBe(200);
    expect(passRes.body.data.accessToken).toBeDefined();
  });

  test('locks account after 5 failed login attempts and returns anti-enumeration response matching unknown mobile and wrong PIN', async () => {
    await request(app).post('/api/v1/auth/register').send(baseOwner);

    const unknownRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ mobile: '9999999999', pin: '9999' });
    expect(unknownRes.status).toBe(401);

    let wrongPinRes;
    for (let i = 0; i < 4; i += 1) {
      wrongPinRes = await request(app)
        .post('/api/v1/auth/login')
        .send({ mobile: baseOwner.mobile, pin: '9999' });
      expect(wrongPinRes.status).toBe(401);
    }

    const fifthRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ mobile: baseOwner.mobile, pin: '9999' });
    expect(fifthRes.status).toBe(401);

    // Even correct PIN is blocked while locked, with identical response shape and message
    const lockedRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ mobile: baseOwner.mobile, pin: '7913' });
    expect(lockedRes.status).toBe(401);
    expect(lockedRes.body).toEqual(unknownRes.body);
    expect(wrongPinRes.body).toEqual(unknownRes.body);
    expect(fifthRes.body).toEqual(unknownRes.body);

    // Once lockedUntil expires, logging in with the correct PIN succeeds and clears lockout
    await User.updateOne(
      { mobile: baseOwner.mobile },
      { $set: { lockedUntil: new Date(Date.now() - 1000) } }
    );
    const unlockedRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ mobile: baseOwner.mobile, pin: '7913' });
    expect(unlockedRes.status).toBe(200);
    expect(unlockedRes.body.data.accessToken).toBeDefined();
    const freshUser = await User.findOne({ mobile: baseOwner.mobile }).lean();
    expect(freshUser.lockoutLevel).toBe(0);
    expect(freshUser.failedLoginAttempts).toBe(0);
    expect(freshUser.lockedUntil).toBeNull();
  });

  test('login fails with 401 INVALID_CREDENTIALS if PIN_PEPPER differs from the pepper used to hash pinHash', async () => {
    const origPepper = process.env.PIN_PEPPER;
    try {
      await request(app).post('/api/v1/auth/register').send(baseOwner);
      process.env.PIN_PEPPER = 'different-pepper-value-for-regression-test';
      const mismatchRes = await request(app)
        .post('/api/v1/auth/login')
        .send({ mobile: baseOwner.mobile, pin: '7913' });
      expect(mismatchRes.status).toBe(401);
      expect(mismatchRes.body.error.code).toBe('INVALID_CREDENTIALS');
    } finally {
      process.env.PIN_PEPPER = origPepper;
    }
  });

  test('rotates httpOnly refresh cookie, enforces CSRF, and revokes entire family on reuse', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send(baseOwner);
    const setCookies1 = reg.headers['set-cookie'];
    const cookies1 = parseCookies(setCookies1);

    // Verify cookie flags & JSON csrfToken
    expect(reg.body.data.csrfToken).toBeDefined();
    const refreshRaw = setCookies1.find((c) => c.startsWith('bs_refresh_token='));
    const csrfRaw = setCookies1.find((c) => c.startsWith('bs_csrf_token='));
    expect(refreshRaw).toContain('HttpOnly');
    expect(refreshRaw).toContain('Path=/api/v1/auth');
    expect(refreshRaw).toContain('SameSite=Lax');
    expect(csrfRaw).toContain('HttpOnly');
    expect(csrfRaw).toContain('Path=/api/v1/auth');
    expect(csrfRaw).toContain('SameSite=Lax');

    // Missing CSRF header -> 403
    const noCsrf = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookieHeader(cookies1));
    expect(noCsrf.status).toBe(403);
    expect(noCsrf.body.error.code).toBe('CSRF_TOKEN_INVALID');

    // Wrong CSRF header -> 403
    const wrongCsrf = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookieHeader(cookies1))
      .set('X-CSRF-Token', 'wrong-csrf-token');
    expect(wrongCsrf.status).toBe(403);
    expect(wrongCsrf.body.error.code).toBe('CSRF_TOKEN_INVALID');

    // Wrong Origin -> 403 (CORS)
    const badOrigin = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookieHeader(cookies1))
      .set('Origin', 'https://evil.example.com')
      .set('X-CSRF-Token', cookies1.bs_csrf_token);
    expect(badOrigin.status).toBe(403);
    expect(badOrigin.body.error.code).toBe('CORS_FORBIDDEN');

    // Wrong Referer -> 403 (CSRF_ORIGIN_REJECTED)
    const badReferer = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookieHeader(cookies1))
      .set('Referer', 'https://evil.example.com/phish')
      .set('X-CSRF-Token', cookies1.bs_csrf_token);
    expect(badReferer.status).toBe(403);
    expect(badReferer.body.error.code).toBe('CSRF_ORIGIN_REJECTED');

    // Valid refresh -> 200 and rotates both cookies + JSON csrfToken
    const ref1 = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookieHeader(cookies1))
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', reg.body.data.csrfToken);
    expect(ref1.status).toBe(200);
    expect(ref1.body.data.accessToken).toBeDefined();
    expect(ref1.body.data.csrfToken).toBeDefined();
    expect(ref1.body.data.csrfToken).not.toBe(reg.body.data.csrfToken);
    expect(ref1.body.data.refreshToken).toBeUndefined();
    const cookies2 = parseCookies(ref1.headers['set-cookie']);
    expect(cookies2.bs_refresh_token).not.toBe(cookies1.bs_refresh_token);
    expect(cookies2.bs_csrf_token).not.toBe(cookies1.bs_csrf_token);

    // Old CSRF token sent against rotated cookie -> 403
    const staleCsrf = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookieHeader(cookies2))
      .set('X-CSRF-Token', reg.body.data.csrfToken);
    expect(staleCsrf.status).toBe(403);
    expect(staleCsrf.body.error.code).toBe('CSRF_TOKEN_INVALID');

    // CSRF token from another session/family -> 403
    const loginOther = await request(app)
      .post('/api/v1/auth/login')
      .send({ mobile: baseOwner.mobile, pin: baseOwner.pin });
    const crossSessionCsrf = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookieHeader(cookies2))
      .set('X-CSRF-Token', loginOther.body.data.csrfToken);
    expect(crossSessionCsrf.status).toBe(403);
    expect(crossSessionCsrf.body.error.code).toBe('CSRF_TOKEN_INVALID');

    // Reuse old token1 -> must detect reuse and revoke entire family (including token2)
    const reuseRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookieHeader(cookies1))
      .set('X-CSRF-Token', cookies1.bs_csrf_token);
    expect(reuseRes.status).toBe(401);
    expect(reuseRes.body.error.code).toBe('TOKEN_REUSE_DETECTED');

    const afterRevoke = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookieHeader(cookies2))
      .set('X-CSRF-Token', cookies2.bs_csrf_token);
    expect(afterRevoke.status).toBe(401);
  });

  test('caps refreshTokens array at MAX_REFRESH_TOKENS', async () => {
    await request(app).post('/api/v1/auth/register').send(baseOwner);

    for (let i = 0; i < MAX_REFRESH_TOKENS + 3; i += 1) {
      await request(app)
        .post('/api/v1/auth/login')
        .send({ mobile: baseOwner.mobile, pin: '7913' });
    }

    const user = await User.findOne({ mobile: baseOwner.mobile }).select('+refreshTokens');
    expect(user.refreshTokens.length).toBeLessThanOrEqual(MAX_REFRESH_TOKENS);
  });

  test('logout enforces CSRF, revokes refresh cookie, and preferences update displayMode', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send(baseOwner);
    const { accessToken } = reg.body.data;
    const cookies = parseCookies(reg.headers['set-cookie']);

    const prefRes = await request(app)
      .patch('/api/v1/auth/me/preferences')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ displayMode: 'hi' });
    expect(prefRes.status).toBe(200);
    expect(prefRes.body.data.user.displayMode).toBe('hi');

    // Missing CSRF on logout -> 403
    const noCsrfLogout = await request(app)
      .post('/api/v1/auth/logout')
      .set('Cookie', cookieHeader(cookies));
    expect(noCsrfLogout.status).toBe(403);

    const logoutRes = await request(app)
      .post('/api/v1/auth/logout')
      .set('Cookie', cookieHeader(cookies))
      .set('X-CSRF-Token', reg.body.data.csrfToken);
    expect(logoutRes.status).toBe(200);

    const clearedCookies = logoutRes.headers['set-cookie'] || [];
    const clearedRefresh = clearedCookies.find((c) => c.startsWith('bs_refresh_token=;'));
    const clearedCsrf = clearedCookies.find(
      (c) => c.startsWith('bs_csrf_token=;') && c.includes('Path=/api/v1/auth')
    );
    const clearedLegacyCsrf = clearedCookies.find(
      (c) => c.startsWith('bs_csrf_token=;') && c.includes('Path=/;')
    );
    expect(clearedRefresh).toContain('Path=/api/v1/auth');
    expect(clearedRefresh).toContain('HttpOnly');
    expect(clearedRefresh).toContain('SameSite=Lax');
    expect(clearedCsrf).toContain('HttpOnly');
    expect(clearedCsrf).toContain('SameSite=Lax');
    expect(clearedLegacyCsrf).toBeDefined();

    const refreshAfterLogout = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookieHeader(cookies))
      .set('X-CSRF-Token', reg.body.data.csrfToken);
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
      .send({ name: 'Munshi R', mobile: '9876543211', pin: '2468', role: 'munshi' });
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
      pin: '2468',
    });
    const munshiToken = munshiLogin.body.data.accessToken;
    const munshiCookies = parseCookies(munshiLogin.headers['set-cookie']);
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
    const lockedRes = await request(app).post('/api/v1/auth/login').send({ mobile: '9876543211', pin: '2468' });
    expect(lockedRes.status).toBe(401);
    expect(lockedRes.body.error.code).toBe('INVALID_CREDENTIALS');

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
      (await request(app).post('/api/v1/auth/login').send({ mobile: '9876543211', pin: '2468' })).status
    ).toBe(401);
    expect(
      (
        await request(app)
          .post('/api/v1/auth/refresh')
          .set('Cookie', cookieHeader(munshiCookies))
          .set('X-CSRF-Token', munshiCookies.bs_csrf_token)
      ).status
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

    const c1 = parseCookies(l1.headers['set-cookie']);
    const c2 = parseCookies(l2.headers['set-cookie']);

    const ok = await request(app)
      .post('/api/v1/auth/change-pin')
      .set('Authorization', `Bearer ${l1.body.data.accessToken}`)
      .set('Cookie', cookieHeader(c1))
      .send({
        currentPin: baseOwner.pin,
        newPin: '7531',
      });
    expect(ok.status).toBe(200);
    expect(ok.headers['cache-control']).toBe('no-store');

    expect(
      (
        await request(app)
          .post('/api/v1/auth/refresh')
          .set('Cookie', cookieHeader(c1))
          .set('X-CSRF-Token', c1.bs_csrf_token)
      ).status
    ).toBe(200);
    expect(
      (
        await request(app)
          .post('/api/v1/auth/refresh')
          .set('Cookie', cookieHeader(c2))
          .set('X-CSRF-Token', c2.bs_csrf_token)
      ).status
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

  test('mustChangePin blocks other endpoints for munshi until change-pin succeeds, allows me/refresh/logout, and survives double reset', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send(baseOwner);
    const ownerToken = reg.body.data.accessToken;

    const m = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Munshi Flag', mobile: '9876543277', pin: '2468', role: 'munshi' });
    const munshiId = m.body.data.user.userId;

    const reset1 = await request(app)
      .post(`/api/v1/users/${munshiId}/reset-pin`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(reset1.status).toBe(200);
    const tempPin1 = reset1.body.data.pin;

    const loginRes = await request(app).post('/api/v1/auth/login').send({ mobile: '9876543277', pin: tempPin1 });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.user.mustChangePin).toBe(true);
    const munshiToken = loginRes.body.data.accessToken;
    const munshiCookies = parseCookies(loginRes.headers['set-cookie']);

    const meRes = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${munshiToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.mustChangePin).toBe(true);

    const refreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookieHeader(munshiCookies))
      .set('X-CSRF-Token', munshiCookies.bs_csrf_token);
    expect(refreshRes.status).toBe(200);

    const patherBlocked = await request(app)
      .post('/api/v1/pather-entries/bulk')
      .set('Authorization', `Bearer ${munshiToken}`)
      .send({});
    expect(patherBlocked.status).toBe(403);
    expect(patherBlocked.body.error.code).toBe('MUST_CHANGE_PIN');

    const advanceBlocked = await request(app)
      .post('/api/v1/advances')
      .set('Authorization', `Bearer ${munshiToken}`)
      .send({});
    expect(advanceBlocked.status).toBe(403);
    expect(advanceBlocked.body.error.code).toBe('MUST_CHANGE_PIN');

    const labourBlocked = await request(app)
      .get('/api/v1/labour')
      .set('Authorization', `Bearer ${munshiToken}`);
    expect(labourBlocked.status).toBe(403);
    expect(labourBlocked.body.error.code).toBe('MUST_CHANGE_PIN');

    const changeRes = await request(app)
      .post('/api/v1/auth/change-pin')
      .set('Authorization', `Bearer ${munshiToken}`)
      .set('Cookie', cookieHeader(munshiCookies))
      .send({ currentPin: tempPin1, newPin: '7531' });
    expect(changeRes.status).toBe(200);

    const meAfter = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${munshiToken}`);
    expect(meAfter.status).toBe(200);
    expect(meAfter.body.data.user.mustChangePin).toBe(false);

    const labourOk = await request(app).get('/api/v1/labour').set('Authorization', `Bearer ${munshiToken}`);
    expect(labourOk.status).toBe(200);

    // Owner resetting a second time sets mustChangePin back to true and blocks immediately
    const reset2 = await request(app)
      .post(`/api/v1/users/${munshiId}/reset-pin`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(reset2.status).toBe(200);
    const tempPin2 = reset2.body.data.pin;

    const login2 = await request(app).post('/api/v1/auth/login').send({ mobile: '9876543277', pin: tempPin2 });
    expect(login2.status).toBe(200);
    expect(login2.body.data.user.mustChangePin).toBe(true);

    const labourBlockedAgain = await request(app)
      .get('/api/v1/labour')
      .set('Authorization', `Bearer ${login2.body.data.accessToken}`);
    expect(labourBlockedAgain.status).toBe(403);
    expect(labourBlockedAgain.body.error.code).toBe('MUST_CHANGE_PIN');

    const c2 = parseCookies(login2.headers['set-cookie']);
    const logoutAllowed = await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${login2.body.data.accessToken}`)
      .set('Cookie', cookieHeader(c2))
      .set('X-CSRF-Token', c2.bs_csrf_token);
    expect(logoutAllowed.status).toBe(200);
  });

  test('POST /auth/change-pin rejects PIN_SAME_AS_OLD, rejects each trivial PIN class (PIN_TOO_WEAK), accepts normal PIN, and omits PIN from logs on failing calls', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({ ...baseOwner, pin: '7913' });
    const token = reg.body.data.accessToken;
    const kilnId = reg.body.data.activeKiln.id;

    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

    const sameRes = await request(app)
      .post('/api/v1/auth/change-pin')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPin: '7913', newPin: '7913' });
    expect(sameRes.status).toBe(400);
    expect(sameRes.body.error.code).toBe('PIN_SAME_AS_OLD');

    const trivialSamples = ['0000', '1111', '1234', '2345', '4321', '3210', '1212', '2121', '1122', '2580', '0852'];
    for (const weakPin of trivialSamples) {
      const weakRes = await request(app)
        .post('/api/v1/auth/change-pin')
        .set('Authorization', `Bearer ${token}`)
        .send({ currentPin: '7913', newPin: weakPin });
      expect(weakRes.status).toBe(400);
      expect(weakRes.body.error.code).toBe('PIN_TOO_WEAK');
    }

    const failWrong = await request(app)
      .post('/api/v1/auth/change-pin')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPin: '9191', newPin: '7531' });
    expect(failWrong.status).toBe(401);

    const okRes = await request(app)
      .post('/api/v1/auth/change-pin')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPin: '7913', newPin: '7531' });
    expect(okRes.status).toBe(200);

    const loggedText = [...logSpy.mock.calls, ...errSpy.mock.calls].flat().join(' ');
    expect(loggedText).not.toContain('7531');
    expect(loggedText).not.toContain('9191');
    logSpy.mockRestore();
    errSpy.mockRestore();

    const audits = await AuditLog.find({ kilnId, entity: 'User' }).lean();
    expect(JSON.stringify(audits)).not.toContain('7531');
    expect(JSON.stringify(audits)).not.toContain('9191');
  });

  test('generateSecurePin never returns a trivial PIN across 500 runs', () => {
    for (let i = 0; i < 500; i += 1) {
      const pin = generateSecurePin();
      expect(pin).toMatch(/^\d{4}$/);
      expect(isTrivialPin(pin)).toBe(false);
    }
  });

  test('reset-pin and change-pin are not behind idempotency or response caching', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send(baseOwner);
    const ownerToken = reg.body.data.accessToken;

    const m = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'NoCache Munshi', mobile: '9876543288', pin: '2468', role: 'munshi' });
    const mId = m.body.data.user.userId;

    const r1 = await request(app)
      .post(`/api/v1/users/${mId}/reset-pin`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('Idempotency-Key', 'same-key-reset');
    expect(r1.status).toBe(200);
    expect(r1.headers['cache-control']).toBe('no-store');

    const r2 = await request(app)
      .post(`/api/v1/users/${mId}/reset-pin`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('Idempotency-Key', 'same-key-reset');
    expect(r2.status).toBe(200);
    expect(r2.headers['cache-control']).toBe('no-store');

    const c1 = await request(app)
      .post('/api/v1/auth/change-pin')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('Idempotency-Key', 'same-key-change')
      .send({ currentPin: baseOwner.pin, newPin: '7531' });
    expect(c1.status).toBe(200);
    expect(c1.headers['cache-control']).toBe('no-store');

    // Replaying with same Idempotency-Key must NOT return cached 200; currentPin is now invalid (401)
    const c2 = await request(app)
      .post('/api/v1/auth/change-pin')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('Idempotency-Key', 'same-key-change')
      .send({ currentPin: baseOwner.pin, newPin: '7531' });
    expect(c2.status).toBe(401);
  });

  test('POST /users sets mustChangePin=true on newly created staff user until change-pin succeeds', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send(baseOwner);
    const ownerToken = reg.body.data.accessToken;

    const createRes = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'New Munshi', mobile: '9876543291', pin: '2468', role: 'munshi' });
    expect(createRes.status).toBe(201);

    const loginRes = await request(app).post('/api/v1/auth/login').send({ mobile: '9876543291', pin: '2468' });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.user.mustChangePin).toBe(true);

    const blockedRes = await request(app)
      .get('/api/v1/labour')
      .set('Authorization', `Bearer ${loginRes.body.data.accessToken}`);
    expect(blockedRes.status).toBe(403);
    expect(blockedRes.body.error.code).toBe('MUST_CHANGE_PIN');

    const changeRes = await request(app)
      .post('/api/v1/auth/change-pin')
      .set('Authorization', `Bearer ${loginRes.body.data.accessToken}`)
      .set('Cookie', loginRes.headers['set-cookie'])
      .send({ currentPin: '2468', newPin: '8642' });
    expect(changeRes.status).toBe(200);

    const okRes = await request(app)
      .get('/api/v1/labour')
      .set('Authorization', `Bearer ${loginRes.body.data.accessToken}`);
    expect(okRes.status).toBe(200);
  });

  test('POST /auth/register and POST /users reject trivial PINs with PIN_TOO_WEAK', async () => {
    for (const weakPin of ['0000', '1234', '4321', '1212', '2580', '0852']) {
      const regWeak = await request(app)
        .post('/api/v1/auth/register')
        .send({ ...baseOwner, mobile: '9876543292', pin: weakPin });
      expect(regWeak.status).toBe(400);
      expect(regWeak.body.error.code).toBe('PIN_TOO_WEAK');
    }

    const reg = await request(app).post('/api/v1/auth/register').send(baseOwner);
    const ownerToken = reg.body.data.accessToken;

    for (const weakPin of ['1111', '2345', '3210', '2121', '1122', '2580']) {
      const staffWeak = await request(app)
        .post('/api/v1/users')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Weak Staff', mobile: '9876543293', pin: weakPin, role: 'munshi' });
      expect(staffWeak.status).toBe(400);
      expect(staffWeak.body.error.code).toBe('PIN_TOO_WEAK');
    }
  });
});
