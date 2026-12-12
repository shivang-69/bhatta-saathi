const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const express = require('express');
const mongoose = require('mongoose');
const request = require('supertest');
const { getEnv } = require('../config/env');
const { createApp } = require('../app');
const { gracefulShutdown } = require('../index');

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

describe('Step 7C Production Readiness', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    jest.restoreAllMocks();
  });

  test('zod env validation fails fast in production for short/placeholder secrets and wildcard CORS without printing secrets', () => {
    const secretVal = 'short-secret-value-do-not-leak';
    expect(() =>
      getEnv({
        NODE_ENV: 'production',
        MONGODB_URI: 'mongodb://127.0.0.1:27017/test',
        JWT_ACCESS_SECRET: secretVal,
        JWT_REFRESH_SECRET: 'b'.repeat(40),
        PIN_PEPPER: 'c'.repeat(40),
        CLIENT_ORIGIN: 'https://app.example.com',
      })
    ).toThrow(/JWT_ACCESS_SECRET must be at least 32 characters/);

    try {
      getEnv({
        NODE_ENV: 'production',
        MONGODB_URI: 'mongodb://127.0.0.1:27017/test',
        JWT_ACCESS_SECRET: secretVal,
        JWT_REFRESH_SECRET: 'b'.repeat(40),
        PIN_PEPPER: 'c'.repeat(40),
        CLIENT_ORIGIN: 'https://app.example.com',
      });
    } catch (err) {
      expect(err.message).not.toContain(secretVal);
    }

    expect(() =>
      getEnv({
        NODE_ENV: 'production',
        MONGODB_URI: 'mongodb://127.0.0.1:27017/test',
        JWT_ACCESS_SECRET: 'replace-with-strong-access-secret-123456',
        JWT_REFRESH_SECRET: 'b'.repeat(40),
        PIN_PEPPER: 'c'.repeat(40),
        CLIENT_ORIGIN: 'https://app.example.com',
      })
    ).toThrow(/placeholder/);

    expect(() =>
      getEnv({
        NODE_ENV: 'production',
        MONGODB_URI: 'mongodb://127.0.0.1:27017/test',
        JWT_ACCESS_SECRET: 'a'.repeat(40),
        JWT_REFRESH_SECRET: 'b'.repeat(40),
        PIN_PEPPER: 'c'.repeat(40),
        CLIENT_ORIGIN: '*',
      })
    ).toThrow(/wildcard/);
  });

  test('/healthz and /readyz return minimal status without auth or details and respect rate limiting', async () => {
    const app = createApp();

    const hRes = await request(app).get('/healthz');
    expect(hRes.status).toBe(200);
    expect(hRes.body).toEqual({ status: 'ok' });

    const rRes = await request(app).get('/readyz');
    expect(rRes.status).toBe(200);
    expect(rRes.body).toEqual({ status: 'ok' });

    const notReadyApp = createApp({ isDbReady: () => false });
    const notReady = await request(notReadyApp).get('/readyz');
    expect(notReady.status).toBe(503);
    expect(notReady.body).toEqual({ status: 'not ok' });

    process.env.ENABLE_HEALTH_RATE_LIMIT_TEST = 'true';
    process.env.RATE_LIMIT_HEALTH_MAX = '2';
    const rlApp = createApp();
    expect((await request(rlApp).get('/healthz')).status).toBe(200);
    expect((await request(rlApp).get('/healthz')).status).toBe(200);
    expect((await request(rlApp).get('/healthz')).status).toBe(429);
  });

  test('enforces HTTPS, HSTS, strict CSP, Secure cookies, body limits, and generic 500s in production', async () => {
    process.env.NODE_ENV = 'production';
    process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/test';
    process.env.JWT_ACCESS_SECRET = 'a'.repeat(40);
    process.env.JWT_REFRESH_SECRET = 'b'.repeat(40);
    process.env.PIN_PEPPER = 'c'.repeat(40);
    process.env.CLIENT_ORIGIN = 'https://app.bhattasaathi.in';
    process.env.MAX_BODY_SIZE = '1kb';

    const app = createApp();

    // Non-HTTPS x-forwarded-proto rejected/redirected, except /healthz
    const httpGet = await request(app)
      .get('/api/v1/auth/me')
      .set('Host', 'api.bhattasaathi.in')
      .set('X-Forwarded-Proto', 'http');
    expect(httpGet.status).toBe(308);

    const httpPost = await request(app)
      .post('/api/v1/auth/login')
      .set('X-Forwarded-Proto', 'http')
      .send({ mobile: '9876543210', pin: '7913' });
    expect(httpPost.status).toBe(403);
    expect(httpPost.body.error.code).toBe('HTTPS_REQUIRED');

    const healthHttp = await request(app)
      .get('/healthz')
      .set('X-Forwarded-Proto', 'http');
    expect(healthHttp.status).toBe(200);

    // CSP & HSTS headers on HTTPS request
    const secRes = await request(app)
      .get('/healthz')
      .set('X-Forwarded-Proto', 'https');
    expect(secRes.headers['strict-transport-security']).toBeDefined();
    expect(secRes.headers['content-security-policy']).toContain("default-src 'self'");
    expect(secRes.headers['content-security-policy']).toContain("font-src 'self' data:");
    expect(secRes.headers['content-security-policy']).not.toContain('unsafe-eval');

    // Payload too large
    const bigRes = await request(app)
      .post('/api/v1/auth/login')
      .set('X-Forwarded-Proto', 'https')
      .send({ mobile: '9876543210', pin: '7913', extra: 'x'.repeat(2048) });
    expect(bigRes.status).toBe(413);

    // Secure flag on cookies in production
    const reg = await request(app)
      .post('/api/v1/auth/register')
      .set('X-Forwarded-Proto', 'https')
      .send({
        kilnName: 'Prod Bhatta',
        kilnType: 'BTK',
        ownerName: 'Prod Owner',
        mobile: '9811112222',
        pin: '7913',
      });
    expect(reg.status).toBe(201);
    const refreshCookie = reg.headers['set-cookie'].find((c) => c.startsWith('bs_refresh_token='));
    expect(refreshCookie).toContain('Secure');
    expect(refreshCookie).toContain('HttpOnly');

    // Generic 500 error in production (no stack or internal message)
    const errApp = express();
    errApp.use((req, res, next) => next(new Error('secret internal db failure details')));
    const { errorHandler } = require('../middleware/errorHandler');
    errApp.use(errorHandler);
    const errRes = await request(errApp).get('/boom');
    expect(errRes.status).toBe(500);
    expect(errRes.body.error.message).toBe('Internal server error');
    expect(JSON.stringify(errRes.body)).not.toContain('secret internal db failure');
  });

  test('structured JSON logging redacts PIN, tokens, cookies, authorization headers, and secrets across login, reset-pin, change-pin, and refresh', async () => {
    process.env.LOG_LEVEL = 'info';
    const capturedLogs = [];
    jest.spyOn(console, 'log').mockImplementation((...args) => capturedLogs.push(args.join(' ')));
    jest.spyOn(console, 'error').mockImplementation((...args) => capturedLogs.push(args.join(' ')));

    const app = createApp();
    const reg = await request(app).post('/api/v1/auth/register').send({
      kilnName: 'Log Test Bhatta',
      kilnType: 'BTK',
      ownerName: 'Log Owner',
      mobile: '9822223333',
      pin: '7913',
    });
    const ownerToken = reg.body.data.accessToken;

    const staffRes = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Staff L', mobile: '9822223334', pin: '2468', role: 'munshi' });
    expect(staffRes.status).toBe(201);
    const staffId = staffRes.body.data.user.userId;

    const resetRes = await request(app)
      .post(`/api/v1/users/${staffId}/reset-pin`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(resetRes.status).toBe(200);
    const tempPin = resetRes.body.data.pin;

    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ mobile: '9822223334', pin: tempPin });
    const staffToken = loginRes.body.data.accessToken;
    const cookies = parseCookies(loginRes.headers['set-cookie']);

    const refreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', `bs_refresh_token=${cookies.bs_refresh_token}; bs_csrf_token=${cookies.bs_csrf_token}`)
      .set('X-CSRF-Token', cookies.bs_csrf_token);
    expect(refreshRes.status).toBe(200);
    const cookies2 = parseCookies(refreshRes.headers['set-cookie']);

    const changeRes = await request(app)
      .post('/api/v1/auth/change-pin')
      .set('Authorization', `Bearer ${staffToken}`)
      .set('Cookie', `bs_refresh_token=${cookies2.bs_refresh_token}; bs_csrf_token=${cookies2.bs_csrf_token}`)
      .send({ currentPin: tempPin, newPin: '8642' });
    expect(changeRes.status).toBe(200);

    expect(capturedLogs.length).toBeGreaterThanOrEqual(5);
    const parsedEntries = capturedLogs.map((l) => JSON.parse(l));
    expect(parsedEntries.every((e) => typeof e.requestId === 'string' && e.level === 'info')).toBe(true);

    const joined = capturedLogs.join('\n');
    expect(joined).not.toContain(ownerToken);
    expect(joined).not.toContain(staffToken);
    expect(joined).not.toContain(cookies.bs_refresh_token);
    expect(joined).not.toContain(cookies2.bs_refresh_token);
    expect(joined).not.toContain(process.env.JWT_ACCESS_SECRET);
    expect(joined).not.toContain(process.env.PIN_PEPPER);
    expect(joined).not.toContain(tempPin);
    expect(joined).not.toContain('8642');
  });

  test('gracefulShutdown waits for in-flight requests to finish and disconnects mongoose', async () => {
    const miniApp = express();
    miniApp.get('/slow', (req, res) => {
      setTimeout(() => res.json({ ok: true }), 80);
    });
    const server = miniApp.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    const { port } = server.address();

    const responsePromise = new Promise((resolve, reject) => {
      http.get(`http://127.0.0.1:${port}/slow`, (res) => {
        let body = '';
        res.on('data', (c) => {
          body += c;
        });
        res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(body) }));
      }).on('error', reject);
    });

    // Give the request a moment to reach the server before initiating shutdown
    await new Promise((r) => setTimeout(r, 20));
    const disconnectSpy = jest.spyOn(mongoose, 'disconnect').mockResolvedValueOnce();

    await gracefulShutdown({ server, timeoutMs: 2000, signal: 'SIGTERM' });
    const result = await responsePromise;

    expect(result.status).toBe(200);
    expect(result.body).toEqual({ ok: true });
    expect(disconnectSpy).toHaveBeenCalledTimes(1);
    expect(server.listening).toBe(false);
  });

  test('SERVE_CLIENT=true serves SPA with correct cache headers and does not swallow /api routes', async () => {
    const clientDist = path.resolve(__dirname, '../../../client/dist');
    const existed = fs.existsSync(path.join(clientDist, 'index.html'));
    if (!existed) {
      fs.mkdirSync(path.join(clientDist, 'assets'), { recursive: true });
      fs.writeFileSync(path.join(clientDist, 'index.html'), '<!doctype html><html><body>Bhatta Saathi</body></html>');
      fs.writeFileSync(path.join(clientDist, 'sw.js'), '// sw');
      fs.writeFileSync(path.join(clientDist, 'assets', 'app-abc123.js'), 'console.log(1);');
    }

    try {
      process.env.SERVE_CLIENT = 'true';
      const app = createApp();

      const spaRes = await request(app).get('/login');
      expect(spaRes.status).toBe(200);
      expect(spaRes.headers['cache-control']).toContain('no-cache');

      const swRes = await request(app).get('/sw.js');
      expect(swRes.status).toBe(200);
      expect(swRes.headers['cache-control']).toContain('no-cache');

      const assetRes = await request(app).get('/assets/' + fs.readdirSync(path.join(clientDist, 'assets'))[0]);
      expect(assetRes.status).toBe(200);
      expect(assetRes.headers['cache-control']).toContain('immutable');

      const apiRes = await request(app).get('/api/v1/does-not-exist');
      expect(apiRes.status).not.toBe(200);
      expect(apiRes.headers['content-type']).toContain('application/json');
    } finally {
      if (!existed) {
        fs.rmSync(clientDist, { recursive: true, force: true });
      }
    }
  });

  test('production build assets, self-hosted fonts, and service worker comply with CSP when SERVE_CLIENT=true', async () => {
    const clientDist = path.resolve(__dirname, '../../../client/dist');
    if (!fs.existsSync(path.join(clientDist, 'index.html'))) {
      // Build exists in CI and after client build; skip gracefully only if not built locally
      return;
    }

    process.env.SERVE_CLIENT = 'true';
    const app = createApp();

    const loginRes = await request(app).get('/login');
    expect(loginRes.status).toBe(200);
    const csp = loginRes.headers['content-security-policy'];
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("font-src 'self' data:");
    expect(csp).toContain("worker-src 'self'");
    expect(csp).toContain("manifest-src 'self'");
    expect(csp).not.toContain('unsafe-eval');

    // No inline <script> or remote CDN links in built index.html
    expect(loginRes.text).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/i);
    expect(loginRes.text).not.toMatch(/https?:\/\//i);

    const assets = fs.readdirSync(path.join(clientDist, 'assets'));
    const jsFile = assets.find((f) => f.startsWith('index-') && f.endsWith('.js'));
    const cssFile = assets.find((f) => f.startsWith('index-') && f.endsWith('.css'));
    const fontFile = assets.find((f) => f.endsWith('.woff2'));
    expect(jsFile).toBeTruthy();
    expect(cssFile).toBeTruthy();
    expect(fontFile).toBeTruthy();

    expect((await request(app).get(`/assets/${jsFile}`)).status).toBe(200);
    expect((await request(app).get(`/assets/${cssFile}`)).status).toBe(200);
    expect((await request(app).get(`/assets/${fontFile}`)).status).toBe(200);
    expect((await request(app).get('/sw.js')).status).toBe(200);
    expect((await request(app).get('/manifest.webmanifest')).status).toBe(200);
  });

  test('CORS preflight allows credentials, exact origin, required headers, Vary: Origin, exposes Content-Disposition, and blocks unlisted origins', async () => {
    process.env.CLIENT_ORIGIN = 'https://app.bhattasaathi.in';
    const app = createApp();

    const preflightOk = await request(app)
      .options('/api/v1/auth/refresh')
      .set('Origin', 'https://app.bhattasaathi.in')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'Authorization, Content-Type, X-CSRF-Token');

    expect(preflightOk.status).toBe(204);
    expect(preflightOk.headers['access-control-allow-origin']).toBe('https://app.bhattasaathi.in');
    expect(preflightOk.headers['access-control-allow-credentials']).toBe('true');
    expect(preflightOk.headers.vary).toContain('Origin');
    const allowedHeaders = preflightOk.headers['access-control-allow-headers'].toLowerCase();
    expect(allowedHeaders).toContain('authorization');
    expect(allowedHeaders).toContain('content-type');
    expect(allowedHeaders).toContain('x-csrf-token');

    const preflightBad = await request(app)
      .options('/api/v1/auth/refresh')
      .set('Origin', 'https://evil.example.com')
      .set('Access-Control-Request-Method', 'POST');
    expect(preflightBad.status).toBe(403);
    expect(preflightBad.headers['access-control-allow-origin']).toBeUndefined();

    // Verify Access-Control-Expose-Headers: Content-Disposition on export download
    const reg = await request(app).post('/api/v1/auth/register').send({
      kilnName: 'CORS Export Bhatta',
      kilnType: 'BTK',
      ownerName: 'Cors Owner',
      mobile: '9833334444',
      pin: '7913',
    });
    const exportRes = await request(app)
      .get('/api/v1/exports/csv?dataset=labour')
      .set('Origin', 'https://app.bhattasaathi.in')
      .set('Authorization', `Bearer ${reg.body.data.accessToken}`);
    expect(exportRes.status).toBe(200);
    expect(exportRes.headers['access-control-expose-headers']).toContain('Content-Disposition');
  });

  test('serves built client on a separate origin with CSP allowing self and the API origin and completes login, refresh, and logout across origins', async () => {
    const clientDist = path.resolve(__dirname, '../../../client/dist');
    if (!fs.existsSync(path.join(clientDist, 'index.html'))) {
      return;
    }

    // 1. Start API server on its own ephemeral origin with SERVE_CLIENT=false
    process.env.SERVE_CLIENT = 'false';
    const apiApp = createApp();
    const apiServer = apiApp.listen(0);
    await new Promise((r) => apiServer.once('listening', r));
    const apiOrigin = `http://127.0.0.1:${apiServer.address().port}`;

    // 2. Start static client server on a second ephemeral origin with Vercel-equivalent CSP
    const clientApp = express();
    clientApp.use((req, res, next) => {
      res.setHeader(
        'Content-Security-Policy',
        `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; connect-src 'self' ${apiOrigin}; worker-src 'self'; manifest-src 'self'; object-src 'none'; frame-ancestors 'none'`
      );
      next();
    });
    clientApp.use(express.static(clientDist));
    clientApp.get('*', (req, res) => res.sendFile(path.join(clientDist, 'index.html')));
    const clientServer = clientApp.listen(0);
    await new Promise((r) => clientServer.once('listening', r));
    const clientOrigin = `http://127.0.0.1:${clientServer.address().port}`;

    try {
      // Re-create API app configured with the clientOrigin
      process.env.CLIENT_ORIGIN = clientOrigin;
      const configuredApiApp = createApp();
      const configuredApiServer = configuredApiApp.listen(0);
      await new Promise((r) => configuredApiServer.once('listening', r));
      const targetApiOrigin = `http://127.0.0.1:${configuredApiServer.address().port}`;

      try {
        // Check client origin headers & CSP
        const htmlRes = await fetch(`${clientOrigin}/login`);
        expect(htmlRes.status).toBe(200);
        expect(htmlRes.headers.get('content-security-policy')).toContain(`connect-src 'self' ${apiOrigin}`);

        // Register + login + refresh + logout across the two origins
        const regRes = await fetch(`${targetApiOrigin}/api/v1/auth/register`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: clientOrigin },
          body: JSON.stringify({
            kilnName: 'Split Origin Bhatta',
            kilnType: 'BTK',
            ownerName: 'Split Owner',
            mobile: '9844445555',
            pin: '7913',
          }),
        });
        expect(regRes.status).toBe(201);
        expect(regRes.headers.get('access-control-allow-origin')).toBe(clientOrigin);

        const loginRes = await fetch(`${targetApiOrigin}/api/v1/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: clientOrigin },
          body: JSON.stringify({ mobile: '9844445555', pin: '7913' }),
        });
        expect(loginRes.status).toBe(200);
        const loginJson = await loginRes.json();
        const setCookie = loginRes.headers.getSetCookie ? loginRes.headers.getSetCookie() : [];
        const cookieStr = setCookie.map((c) => c.split(';')[0]).join('; ');
        expect(cookieStr).toContain('bs_refresh_token=');
        expect(cookieStr).toContain('bs_csrf_token=');

        const refreshRes = await fetch(`${targetApiOrigin}/api/v1/auth/refresh`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: clientOrigin,
            Cookie: cookieStr,
            'X-CSRF-Token': loginJson.data.csrfToken,
          },
          body: JSON.stringify({}),
        });
        expect(refreshRes.status).toBe(200);
        const refreshJson = await refreshRes.json();
        expect(refreshJson.data.accessToken).toBeDefined();
        expect(refreshJson.data.csrfToken).not.toBe(loginJson.data.csrfToken);

        const setCookie2 = refreshRes.headers.getSetCookie ? refreshRes.headers.getSetCookie() : [];
        const cookieStr2 = setCookie2.map((c) => c.split(';')[0]).join('; ');

        const logoutRes = await fetch(`${targetApiOrigin}/api/v1/auth/logout`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: clientOrigin,
            Cookie: cookieStr2,
            'X-CSRF-Token': refreshJson.data.csrfToken,
          },
          body: JSON.stringify({}),
        });
        expect(logoutRes.status).toBe(200);
      } finally {
        configuredApiServer.closeAllConnections?.();
        await new Promise((r) => configuredApiServer.close(r));
      }
    } finally {
      apiServer.closeAllConnections?.();
      clientServer.closeAllConnections?.();
      await Promise.all([
        new Promise((r) => apiServer.close(r)),
        new Promise((r) => clientServer.close(r)),
      ]);
    }
  });
});
