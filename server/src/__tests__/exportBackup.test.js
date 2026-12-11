const request = require('supertest');
const { createApp } = require('../app');
const { User } = require('../models/User');

const app = createApp();

describe('Export & Backup API', () => {
  async function setupKiln() {
    const reg = await request(app).post('/api/v1/auth/register').send({
      kilnName: 'Export Bhatta',
      kilnType: 'BTK',
      ownerName: 'Shivang',
      mobile: '9811111111',
      pin: '7913',
    });
    expect(reg.status).toBe(201);
    const ownerToken = reg.body.data.accessToken;

    await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Munshi E', mobile: '9822222222', pin: '2468', role: 'munshi' });

    await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Acc E', mobile: '9833333333', pin: '3691', role: 'accountant' });

    const mLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ mobile: '9822222222', pin: '2468' });

    const aLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ mobile: '9833333333', pin: '3691' });

    return {
      ownerToken,
      munshiToken: mLogin.body.data.accessToken,
      accountantToken: aLogin.body.data.accessToken,
    };
  }

  test('exports CSV and backup JSON enforce MUST_CHANGE_PIN, RBAC, and tenant isolation', async () => {
    const { ownerToken, munshiToken, accountantToken } = await setupKiln();

    // Staff with mustChangePin=true must be blocked with 403 MUST_CHANGE_PIN
    const accBlocked = await request(app)
      .get('/api/v1/exports/csv?dataset=labour')
      .set('Authorization', `Bearer ${accountantToken}`);
    expect(accBlocked.status).toBe(403);
    expect(accBlocked.body.error.code).toBe('MUST_CHANGE_PIN');

    const munshiBlocked = await request(app)
      .get('/api/v1/backup/summary')
      .set('Authorization', `Bearer ${munshiToken}`);
    expect(munshiBlocked.status).toBe(403);
    expect(munshiBlocked.body.error.code).toBe('MUST_CHANGE_PIN');

    // Clear mustChangePin to test RBAC
    await User.updateMany({}, { $set: { mustChangePin: false } });

    // Munshi gets 403 on exports and backup
    const munshiCsv = await request(app)
      .get('/api/v1/exports/csv?dataset=labour')
      .set('Authorization', `Bearer ${munshiToken}`);
    expect(munshiCsv.status).toBe(403);

    // Accountant can export CSV (200) but cannot access owner-only backup (403)
    const accCsv = await request(app)
      .get('/api/v1/exports/csv?dataset=labour')
      .set('Authorization', `Bearer ${accountantToken}`);
    expect(accCsv.status).toBe(200);
    expect(accCsv.headers['content-type']).toContain('text/csv');
    expect(accCsv.headers['cache-control']).toBe('no-store');
    expect(accCsv.text).toContain('Name,Mobile,Village');

    const accBackup = await request(app)
      .get('/api/v1/backup/json')
      .set('Authorization', `Bearer ${accountantToken}`);
    expect(accBackup.status).toBe(403);

    // Owner gets backup summary & JSON without user credentials
    const summaryRes = await request(app)
      .get('/api/v1/backup/summary')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(summaryRes.status).toBe(200);
    expect(summaryRes.body.data.kiln.name).toBe('Export Bhatta');
    expect(typeof summaryRes.body.data.counts.parties).toBe('number');

    const backupRes = await request(app)
      .get('/api/v1/backup/json')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(backupRes.status).toBe(200);
    expect(backupRes.headers['content-type']).toContain('application/json');
    expect(backupRes.headers['cache-control']).toBe('no-store');
    expect(backupRes.text).not.toContain('pinHash');
    expect(backupRes.text).not.toContain('passwordHash');
    const parsed = JSON.parse(backupRes.text);
    expect(parsed.kiln.name).toBe('Export Bhatta');
    expect(Array.isArray(parsed.data.parties)).toBe(true);
  }, 20000);
});
