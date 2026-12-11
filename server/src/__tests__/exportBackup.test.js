const request = require('supertest');
const { createApp } = require('../app');
const { User } = require('../models/User');
const { ProductItem } = require('../models/ProductItem');
const { PatherLocation } = require('../models/PatherLocation');
const { Labour } = require('../models/Labour');
const { Party } = require('../models/Party');

const app = createApp();

describe('Export & Backup API', () => {
  let ownerToken;
  let kilnId;
  let munshiToken;
  let accountantToken;

  beforeEach(async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      kilnName: 'Export Bhatta',
      kilnType: 'BTK',
      ownerName: 'Shivang',
      mobile: '9811111111',
      pin: '7913',
    });
    expect(reg.status).toBe(201);
    ownerToken = reg.body.data.accessToken;
    kilnId = reg.body.data.activeKiln.id;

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

    munshiToken = mLogin.body.data.accessToken;
    accountantToken = aLogin.body.data.accessToken;
  });

  test('enforces MUST_CHANGE_PIN and RBAC on exports and backup', async () => {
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

    await User.updateMany({}, { $set: { mustChangePin: false } });

    const munshiCsv = await request(app)
      .get('/api/v1/exports/csv?dataset=labour')
      .set('Authorization', `Bearer ${munshiToken}`);
    expect(munshiCsv.status).toBe(403);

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
  });

  test('CSV exports support new datasets, totals row, Devanagari UTF-8 BOM, formula-injection escaping, and report-total parity', async () => {
    const item = await ProductItem.findOne({ kilnId });
    const loc = await PatherLocation.create({ kilnId, name: 'Pather 1' });
    const labour = await Labour.create({
      kilnId,
      name: '=HYPERLINK("http://evil.com","रामू")',
      labourType: 'pathera',
      wageType: 'per_thousand',
      wageRatePaise: 50000,
    });

    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const patherCreate = await request(app)
      .post('/api/v1/pather-entries/bulk')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        entryDate: today,
        patherLocationId: loc.id,
        productItemId: item.id,
        entries: [{ labourId: labour.id, quantity: 2500, ratePerThousandPaise: 50000 }],
      });
    expect(patherCreate.body.error).toBeUndefined();
    expect(patherCreate.status).toBe(201);

    // Independent report check
    const reportRes = await request(app)
      .get(`/api/v1/reports/pather/daily?date=${today}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(reportRes.status).toBe(200);
    const reportBricks = reportRes.body.data.summary.totalBricks;
    const reportWagePaise = reportRes.body.data.summary.totalWagePaise;

    const patherCsv = await request(app)
      .get(`/api/v1/exports/csv?dataset=pather&from=${today}&to=${today}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(patherCsv.status).toBe(200);
    expect(patherCsv.text.startsWith('\uFEFF')).toBe(true);
    expect(patherCsv.text).toContain("'=HYPERLINK(");
    expect(patherCsv.text).toContain('रामू');
    expect(patherCsv.text).toContain(`TOTAL,,,,${reportBricks},,${(reportWagePaise / 100).toFixed(2)}`);

    // Stock summary parity
    const stockSummaryRes = await request(app)
      .get('/api/v1/stock/summary')
      .set('Authorization', `Bearer ${ownerToken}`);
    const stockCsv = await request(app)
      .get('/api/v1/exports/csv?dataset=stock-summary')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(stockCsv.status).toBe(200);
    expect(stockCsv.text).toContain(`TOTAL,,,${stockSummaryRes.body.data.totals.kacha}`);

    // Sale + Parties outstanding parity
    const party = await Party.findOne({ kilnId });
    const saleCreate = await request(app)
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        entryDate: today,
        partyId: party.id,
        lines: [{ productItemId: item.id, quantity: 1000, ratePerThousandPaise: 600000 }],
        receivedNowPaise: 200000,
      });
    expect(saleCreate.status).toBe(201);

    const saleReportRes = await request(app)
      .get(`/api/v1/reports/sales/daily?date=${today}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    const salesCsv = await request(app)
      .get(`/api/v1/exports/csv?dataset=sales-register&from=${today}&to=${today}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(salesCsv.status).toBe(200);
    expect(salesCsv.text).toContain(
      `TOTAL,,,1000,${(saleReportRes.body.data.totals.totalPaise / 100).toFixed(2)},2000.00,0.00`
    );

    const partiesCsv = await request(app)
      .get('/api/v1/exports/csv?dataset=parties-outstanding')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(partiesCsv.status).toBe(200);
    expect(partiesCsv.text).toContain('4000.00');
  });

  test('CSV exports enforce tenant isolation, 366-day date-range cap, and row-count cap', async () => {
    await Labour.create({
      kilnId,
      name: 'Kiln A Secret Worker',
      labourType: 'pathera',
      wageType: 'per_thousand',
      ratePaise: 50000,
    });
    await Labour.create({
      kilnId,
      name: 'Kiln A Worker 2',
      labourType: 'pathera',
      wageType: 'per_thousand',
      ratePaise: 50000,
    });

    const regB = await request(app).post('/api/v1/auth/register').send({
      kilnName: 'Kiln B',
      kilnType: 'BTK',
      ownerName: 'Owner B',
      mobile: '9844444444',
      pin: '8529',
    });
    const tokenB = regB.body.data.accessToken;

    const csvB = await request(app)
      .get('/api/v1/exports/csv?dataset=labour')
      .set('Authorization', `Bearer ${tokenB}`);
    expect(csvB.status).toBe(200);
    expect(csvB.text).not.toContain('Kiln A Secret Worker');

    // Date-range cap > 366 days
    const badRange = await request(app)
      .get('/api/v1/exports/csv?dataset=pather&from=2025-01-01&to=2026-01-05')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(badRange.status).toBe(400);
    expect(badRange.body.error.code).toBe('EXPORT_DATE_RANGE_EXCEEDED');

    // Row-count cap refused fast
    process.env.EXPORT_MAX_ROWS = '1';
    try {
      const overRows = await request(app)
        .get('/api/v1/exports/csv?dataset=labour')
        .set('Authorization', `Bearer ${ownerToken}`);
      expect(overRows.status).toBe(400);
      expect(overRows.body.error.code).toBe('EXPORT_ROW_LIMIT_EXCEEDED');
    } finally {
      delete process.env.EXPORT_MAX_ROWS;
    }
  });

  test('CSV exports enforce exportRateLimiter', async () => {
    process.env.ENABLE_EXPORT_RATE_LIMIT_TEST = 'true';
    try {
      for (let i = 0; i < 30; i += 1) {
        const ok = await request(app)
          .get('/api/v1/exports/csv?dataset=labour')
          .set('Authorization', `Bearer ${ownerToken}`);
        expect(ok.status).toBe(200);
      }
      const blocked = await request(app)
        .get('/api/v1/exports/csv?dataset=labour')
        .set('Authorization', `Bearer ${ownerToken}`);
      expect(blocked.status).toBe(429);
      expect(blocked.body.error.code).toBe('RATE_LIMITED');
    } finally {
      delete process.env.ENABLE_EXPORT_RATE_LIMIT_TEST;
    }
  });
});
