const request = require('supertest');
const { User } = require('../models/User');
const { createApp } = require('../app');
const { NikashiEntry } = require('../models/NikashiEntry');
const { KharabaEntry } = require('../models/KharabaEntry');
const { Transaction } = require('../models/Transaction');
const { getTodayIST, getYesterdayIST } = require('../services/ledger.service');

const app = createApp();

describe('Nikashi & Kharaba API', () => {
  let ownerToken;
  let ownerKilnId;
  let munshiToken;
  let munshi2Token;
  let accountantToken;
  let otherOwnerToken;

  let gherId;
  let chakkaId;
  let grade1Id;
  let grade2Id;
  let nikashi1Id;
  let nikashi2Id;
  let patheraId;

  beforeEach(async () => {
    const regA = await request(app).post('/api/v1/auth/register').send({
      kilnName: 'Nikashi Bhatta A',
      kilnType: 'BTK',
      ownerName: 'Owner A',
      mobile: '9870000001',
      pin: '7913',
    });
    ownerToken = regA.body.data.accessToken;
    ownerKilnId = regA.body.data.activeKiln.id;

    await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Munshi 1', mobile: '9870000002', pin: '2468', role: 'munshi' });
    await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Munshi 2', mobile: '9870000003', pin: '2468', role: 'munshi' });
    await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Acc A', mobile: '9870000004', pin: '3691', role: 'accountant' });

    munshiToken = (
      await request(app).post('/api/v1/auth/login').send({ mobile: '9870000002', pin: '2468' })
    ).body.data.accessToken;
    munshi2Token = (
      await request(app).post('/api/v1/auth/login').send({ mobile: '9870000003', pin: '2468' })
    ).body.data.accessToken;
    accountantToken = (
      await request(app).post('/api/v1/auth/login').send({ mobile: '9870000004', pin: '3691' })
    ).body.data.accessToken;
    await User.updateMany({}, { $set: { mustChangePin: false } });

    otherOwnerToken = (
      await request(app).post('/api/v1/auth/register').send({
        kilnName: 'Nikashi Bhatta B',
        kilnType: 'zigzag',
        ownerName: 'Owner B',
        mobile: '9880000001',
        pin: '4682',
      })
    ).body.data.accessToken;

    const items = (
      await request(app).get('/api/v1/product-items').set('Authorization', `Bearer ${ownerToken}`)
    ).body.data.items;
    grade1Id = items[0].id;
    grade2Id = items[1].id;

    gherId = (
      await request(app)
        .post('/api/v1/ghers')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Gher 1' })
    ).body.data.gher.id;

    chakkaId = (
      await request(app)
        .post('/api/v1/chakkas')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Chakka A' })
    ).body.data.chakka.id;

    nikashi1Id = (
      await request(app)
        .post('/api/v1/labour')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          name: 'Nikashi 1',
          labourType: 'nikashi',
          wageType: 'per_thousand',
          defaultRatePaise: 55500,
        })
    ).body.data.labour.id;

    nikashi2Id = (
      await request(app)
        .post('/api/v1/labour')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          name: 'Nikashi 2',
          labourType: 'nikashi',
          wageType: 'per_thousand',
          defaultRatePaise: 60000,
        })
    ).body.data.labour.id;

    patheraId = (
      await request(app)
        .post('/api/v1/labour')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          name: 'Pathera',
          labourType: 'pathera',
          wageType: 'per_thousand',
          defaultRatePaise: 65000,
        })
    ).body.data.labour.id;
  });

  test('Nikashi bulk: atomic rollback, 0/empty skipped, duplicates, rate-0 & non-per_thousand, idempotency 200/409 & munshi retry after rate change, munshi money-free', async () => {
    const today = getTodayIST();

    // Wrong labour type rolls back whole bulk request
    const badBulk = await request(app)
      .post('/api/v1/nikashi/bulk')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        entryDate: today,
        gherId,
        chakkaId,
        productItemId: grade1Id,
        entries: [
          { labourId: nikashi1Id, quantity: 1000 },
          { labourId: patheraId, quantity: 500 },
        ],
      });
    expect(badBulk.status).toBe(400);
    expect(await NikashiEntry.countDocuments({ kilnId: ownerKilnId })).toBe(0);

    // Rate 0 rejected for per_thousand
    const zeroRateNik = (
      await request(app)
        .post('/api/v1/labour')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Zero Nik', labourType: 'nikashi', wageType: 'per_thousand', defaultRatePaise: 0 })
    ).body.data.labour.id;
    const zeroRes = await request(app)
      .post('/api/v1/nikashi/bulk')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        entryDate: today,
        gherId,
        productItemId: grade1Id,
        entries: [{ labourId: zeroRateNik, quantity: 500 }],
      });
    expect(zeroRes.status).toBe(400);
    expect(zeroRes.body.error.code).toBe('MISSING_NIKASHI_RATE');

    // Munshi bulk create with in-request duplicate & 0-quantity skip
    const mCreate = await request(app)
      .post('/api/v1/nikashi/bulk')
      .set('Authorization', `Bearer ${munshiToken}`)
      .send({
        entryDate: today,
        gherId,
        chakkaId,
        productItemId: grade1Id,
        entries: [
          { labourId: nikashi1Id, quantity: 1000, clientRequestId: 'nk-m-1' },
          { labourId: nikashi1Id, quantity: 200, clientRequestId: 'nk-m-2' },
          { labourId: nikashi2Id, quantity: 0 }, // skipped
        ],
      });
    expect(mCreate.status).toBe(201);
    expect(mCreate.body.data.entries).toHaveLength(2);
    expect(mCreate.body.data.warnings.some((w) => w.code === 'DUPLICATE_NIKASHI_ENTRY')).toBe(true);
    expect(mCreate.body.data.entries[0]).not.toHaveProperty('wagePaise');
    expect(mCreate.body.data.entries[0]).not.toHaveProperty('ratePerThousandPaise');

    // Owner changes defaultRatePaise -> munshi retry STILL replays 200
    await request(app)
      .patch(`/api/v1/labour/${nikashi1Id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ defaultRatePaise: 70000 });

    const mRetry = await request(app)
      .post('/api/v1/nikashi/bulk')
      .set('Authorization', `Bearer ${munshiToken}`)
      .send({
        entryDate: today,
        gherId,
        chakkaId,
        productItemId: grade1Id,
        entries: [
          { labourId: nikashi1Id, quantity: 1000, clientRequestId: 'nk-m-1' },
          { labourId: nikashi1Id, quantity: 200, clientRequestId: 'nk-m-2' },
        ],
      });
    expect(mRetry.status).toBe(200);
    expect(mRetry.body.data.idempotentReplay).toBe(true);

    // Changed quantity with same key -> 409 IDEMPOTENCY_KEY_REUSED
    const mConflict = await request(app)
      .post('/api/v1/nikashi/bulk')
      .set('Authorization', `Bearer ${munshiToken}`)
      .send({
        entryDate: today,
        gherId,
        chakkaId,
        productItemId: grade1Id,
        entries: [{ labourId: nikashi1Id, quantity: 1500, clientRequestId: 'nk-m-1' }],
      });
    expect(mConflict.status).toBe(409);
    expect(mConflict.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');

    // Duplicate across requests warning + non-per_thousand warning
    const dailyNik = (
      await request(app)
        .post('/api/v1/labour')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Daily Nik', labourType: 'nikashi', wageType: 'daily', defaultRatePaise: 40000 })
    ).body.data.labour.id;

    const dupAndDaily = await request(app)
      .post('/api/v1/nikashi/bulk')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        entryDate: today,
        gherId,
        chakkaId,
        productItemId: grade1Id,
        entries: [
          { labourId: nikashi1Id, quantity: 100 },
          { labourId: dailyNik, quantity: 300 },
        ],
      });
    expect(dupAndDaily.status).toBe(201);
    expect(
      dupAndDaily.body.data.warnings.some(
        (w) => w.code === 'DUPLICATE_NIKASHI_ENTRY' && w.reason === 'already_exists'
      )
    ).toBe(true);
    expect(dupAndDaily.body.data.warnings.some((w) => w.code === 'NON_PER_THOUSAND_LABOUR')).toBe(
      true
    );

    // Munshi 2 creates entry; Munshi 1 sees only own today entries & money-free today-summary
    await request(app)
      .post('/api/v1/nikashi/bulk')
      .set('Authorization', `Bearer ${munshi2Token}`)
      .send({
        entryDate: today,
        gherId,
        productItemId: grade2Id,
        entries: [{ labourId: nikashi2Id, quantity: 400 }],
      });

    const m1List = await request(app)
      .get('/api/v1/nikashi')
      .set('Authorization', `Bearer ${munshiToken}`);
    expect(m1List.status).toBe(200);
    expect(m1List.body.data.entries).toHaveLength(2);
    expect(m1List.body.data.entries[0]).not.toHaveProperty('wagePaise');
    expect(m1List.body.data.entries[0]).not.toHaveProperty('ratePerThousandPaise');

    const todaySum = await request(app)
      .get('/api/v1/nikashi/today-summary')
      .set('Authorization', `Bearer ${munshiToken}`);
    expect(todaySum.status).toBe(200);
    expect(todaySum.body.data.totalBricks).toBe(2000);
    expect(todaySum.body.data).not.toHaveProperty('totalWagePaise');
  });

  test('Nikashi wage half-up CREDIT, edit with rate snapshot & labourId change, delete, and reconciliation', async () => {
    const today = getTodayIST();
    // 1001 bricks @ 55500 -> (55555500 + 500) / 1000 = 55556 paise
    const createRes = await request(app)
      .post('/api/v1/nikashi/bulk')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        entryDate: today,
        gherId,
        chakkaId,
        productItemId: grade1Id,
        entries: [
          { labourId: nikashi1Id, quantity: 1001 }, // 55556
          { labourId: nikashi1Id, quantity: 2000 }, // 111000
        ],
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.data.entries[0].wagePaise).toBe(55556);

    const e1Id = createRes.body.data.entries[0].id;
    const e2Id = createRes.body.data.entries[1].id;

    // Change defaultRatePaise, edit e1 quantity 1001 -> 1000 -> keeps 55500 snapshot
    await request(app)
      .patch(`/api/v1/labour/${nikashi1Id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ defaultRatePaise: 99000 });

    const edit1 = await request(app)
      .patch(`/api/v1/nikashi/${e1Id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ quantity: 1000 });
    expect(edit1.status).toBe(200);
    expect(edit1.body.data.entry.ratePerThousandPaise).toBe(55500);
    expect(edit1.body.data.entry.wagePaise).toBe(55500);

    // Edit e2 labourId nikashi1 -> nikashi2
    const edit2 = await request(app)
      .patch(`/api/v1/nikashi/${e2Id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ labourId: nikashi2Id });
    expect(edit2.status).toBe(200);

    // Delete e1 -> soft-deletes Transaction
    expect(
      (
        await request(app)
          .delete(`/api/v1/nikashi/${e1Id}`)
          .set('Authorization', `Bearer ${ownerToken}`)
      ).status
    ).toBe(200);
    expect(
      await Transaction.findOne({ kilnId: ownerKilnId, refType: 'nikashi_entry', refId: e1Id })
    ).toBeNull();

    // Reconciliation
    const [ledger1, ledger2, report] = await Promise.all([
      request(app)
        .get(`/api/v1/labour/${nikashi1Id}/ledger?fromDate=${today}&toDate=${today}`)
        .set('Authorization', `Bearer ${ownerToken}`),
      request(app)
        .get(`/api/v1/labour/${nikashi2Id}/ledger?fromDate=${today}&toDate=${today}`)
        .set('Authorization', `Bearer ${ownerToken}`),
      request(app)
        .get(`/api/v1/reports/nikashi/by-labour?from=${today}&to=${today}`)
        .set('Authorization', `Bearer ${ownerToken}`),
    ]);

    const sumCredits = (entries) =>
      entries
        .filter((e) => e.refType === 'nikashi_entry')
        .reduce((acc, e) => acc + e.creditPaise, 0);

    expect(sumCredits(ledger1.body.data.entries)).toBe(0);
    expect(sumCredits(ledger2.body.data.entries)).toBe(111000);
    const n2Row = report.body.data.rows.find((r) => String(r.labourId) === nikashi2Id);
    expect(n2Row.totalWagePaise).toBe(sumCredits(ledger2.body.data.entries));
  });

  test('Grade-percentage integer largest-remainder sums to 10000 and handles 0 total, plus 366-day report range cap', async () => {
    const today = getTodayIST();

    // 0 total returns empty grades array (no division by zero)
    const emptyRes = await request(app)
      .get(`/api/v1/reports/nikashi/grade-percentage?from=${today}&to=${today}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(emptyRes.status).toBe(200);
    expect(emptyRes.body.data.totalBricks).toBe(0);
    expect(emptyRes.body.data.grades).toEqual([]);

    // 1000 grade1 + 2000 grade2 -> 3333 + 6667 = 10000 basis points
    await request(app)
      .post('/api/v1/nikashi/bulk')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        entryDate: today,
        gherId,
        productItemId: grade1Id,
        entries: [{ labourId: nikashi1Id, quantity: 1000 }],
      });
    await request(app)
      .post('/api/v1/nikashi/bulk')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        entryDate: today,
        gherId,
        productItemId: grade2Id,
        entries: [{ labourId: nikashi1Id, quantity: 2000 }],
      });

    const pctRes = await request(app)
      .get(`/api/v1/reports/nikashi/grade-percentage?from=${today}&to=${today}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(pctRes.status).toBe(200);
    expect(pctRes.body.data.grades).toHaveLength(2);
    const sumBp = pctRes.body.data.grades.reduce((s, g) => s + g.basisPoints, 0);
    expect(sumBp).toBe(10000);

    // >366 day range rejected on all report endpoints
    const endpoints = [
      '/api/v1/reports/nikashi/by-labour?from=2025-01-01&to=2026-12-05',
      '/api/v1/reports/nikashi/grade-percentage?from=2025-01-01&to=2026-12-05',
      '/api/v1/reports/kharaba/summary?from=2025-01-01&to=2026-12-05',
    ];
    for (const url of endpoints) {
      const r = await request(app).get(url).set('Authorization', `Bearer ${ownerToken}`);
      expect(r.status).toBe(400);
      expect(r.body.error.code).toBe('REPORT_RANGE_TOO_LARGE');
    }
  });

  test('Kharaba: no Transaction posted, configurable max owner-only, idempotency 200/409, and summary grouped by product x stage x reason', async () => {
    const today = getTodayIST();

    // maxKharabaQuantityPerEntry is owner-only
    expect(
      (
        await request(app)
          .patch('/api/v1/kiln')
          .set('Authorization', `Bearer ${accountantToken}`)
          .send({ maxKharabaQuantityPerEntry: 500 })
      ).status
    ).toBe(403);

    await request(app)
      .patch('/api/v1/kiln')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ maxKharabaQuantityPerEntry: 500 });

    const overMax = await request(app)
      .post('/api/v1/kharaba')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        entryDate: today,
        stage: 'pather',
        reason: 'rain',
        productItemId: grade1Id,
        quantity: 600,
      });
    expect(overMax.status).toBe(400);
    expect(overMax.body.error.code).toBe('MAX_QUANTITY_EXCEEDED');

    // Valid kharaba + idempotency 200/409
    const k1 = await request(app)
      .post('/api/v1/kharaba')
      .set('Authorization', `Bearer ${munshiToken}`)
      .send({
        entryDate: today,
        stage: 'pather',
        reason: 'rain',
        productItemId: grade1Id,
        quantity: 250,
        clientRequestId: 'kh-1',
      });
    expect(k1.status).toBe(201);
    expect(await Transaction.countDocuments({ kilnId: ownerKilnId })).toBe(0);

    const kReplay = await request(app)
      .post('/api/v1/kharaba')
      .set('Authorization', `Bearer ${munshiToken}`)
      .send({
        entryDate: today,
        stage: 'pather',
        reason: 'rain',
        productItemId: grade1Id,
        quantity: 250,
        clientRequestId: 'kh-1',
      });
    expect(kReplay.status).toBe(200);
    expect(kReplay.body.data.idempotentReplay).toBe(true);
    expect(kReplay.body.data.entry.id).toBe(k1.body.data.entry.id);

    const kConflict = await request(app)
      .post('/api/v1/kharaba')
      .set('Authorization', `Bearer ${munshiToken}`)
      .send({
        entryDate: today,
        stage: 'pather',
        reason: 'rain',
        productItemId: grade1Id,
        quantity: 300,
        clientRequestId: 'kh-1',
      });
    expect(kConflict.status).toBe(409);
    expect(kConflict.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');

    // Another product stays separate in /reports/kharaba/summary
    await request(app)
      .post('/api/v1/kharaba')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        entryDate: today,
        stage: 'pather',
        reason: 'rain',
        productItemId: grade2Id,
        quantity: 100,
      });

    const khSum = await request(app)
      .get(`/api/v1/reports/kharaba/summary?from=${today}&to=${today}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(khSum.status).toBe(200);
    expect(khSum.body.data.rows).toHaveLength(2);
  });

  test('Tenant isolation and inactive/soft-deleted master rejections for Nikashi & Kharaba', async () => {
    const today = getTodayIST();
    const nk = await request(app)
      .post('/api/v1/nikashi/bulk')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        entryDate: today,
        gherId,
        chakkaId,
        productItemId: grade1Id,
        entries: [{ labourId: nikashi1Id, quantity: 500 }],
      });
    const nkId = nk.body.data.entries[0].id;

    const kh = await request(app)
      .post('/api/v1/kharaba')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        entryDate: today,
        stage: 'nikashi',
        reason: 'broken',
        productItemId: grade1Id,
        quantity: 50,
      });
    const khId = kh.body.data.entry.id;

    expect(
      (await request(app).get('/api/v1/chakkas').set('Authorization', `Bearer ${otherOwnerToken}`)).body.data
        .chakkas
    ).toHaveLength(0);
    expect(
      (await request(app).get('/api/v1/nikashi').set('Authorization', `Bearer ${otherOwnerToken}`)).body.data
        .entries
    ).toHaveLength(0);
    expect(
      (await request(app).get('/api/v1/kharaba').set('Authorization', `Bearer ${otherOwnerToken}`)).body.data
        .entries
    ).toHaveLength(0);
    expect(
      (
        await request(app)
          .patch(`/api/v1/nikashi/${nkId}`)
          .set('Authorization', `Bearer ${otherOwnerToken}`)
          .send({ quantity: 100 })
      ).status
    ).toBe(404);
    expect(
      (
        await request(app)
          .patch(`/api/v1/kharaba/${khId}`)
          .set('Authorization', `Bearer ${otherOwnerToken}`)
          .send({ quantity: 100 })
      ).status
    ).toBe(404);
    expect(
      (
        await request(app)
          .get(`/api/v1/reports/nikashi/daily?date=${today}`)
          .set('Authorization', `Bearer ${otherOwnerToken}`)
      ).body.data.summary.totalBricks
    ).toBe(0);
    expect(
      (
        await request(app)
          .get(`/api/v1/reports/kharaba/summary?from=${today}&to=${today}`)
          .set('Authorization', `Bearer ${otherOwnerToken}`)
      ).body.data.rows
    ).toHaveLength(0);

    // Inactive / soft-deleted rejections
    await request(app)
      .delete(`/api/v1/chakkas/${chakkaId}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(
      (
        await request(app)
          .post('/api/v1/nikashi/bulk')
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({
            entryDate: today,
            gherId,
            chakkaId,
            productItemId: grade1Id,
            entries: [{ labourId: nikashi1Id, quantity: 500 }],
          })
      ).status
    ).toBe(400);

    await request(app)
      .patch(`/api/v1/product-items/${grade1Id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ isActive: false });
    expect(
      (
        await request(app)
          .post('/api/v1/kharaba')
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({
            entryDate: today,
            stage: 'nikashi',
            reason: 'broken',
            productItemId: grade1Id,
            quantity: 50,
          })
      ).status
    ).toBe(400);

    await expect(NikashiEntry.find({})).rejects.toThrow(/Tenant scope violation/);
    await expect(KharabaEntry.find({})).rejects.toThrow(/Tenant scope violation/);
  });

  test('munshi can create entries only for today or yesterday IST; 2+ days ago returns 403 DATE_NOT_ALLOWED_FOR_ROLE across all 5 modules', async () => {
    const yesterday = getYesterdayIST();
    const twoDaysAgo = new Date(Date.now() - 2 * 86400000).toLocaleDateString('en-CA', {
      timeZone: 'Asia/Kolkata',
    });

    const patherLocId = (
      await request(app)
        .post('/api/v1/pather-locations')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Pather 1' })
    ).body.data.location.id;

    const mittiSrcId = (
      await request(app)
        .post('/api/v1/mitti-sources')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Field 1' })
    ).body.data.source.id;

    const kachiId = (
      await request(app)
        .post('/api/v1/labour')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          name: 'Kachi W',
          labourType: 'kachi_bharayee',
          wageType: 'per_thousand',
          defaultRatePaise: 40000,
        })
    ).body.data.labour.id;

    // Munshi yesterday is allowed (201)
    const yestKharaba = await request(app)
      .post('/api/v1/kharaba')
      .set('Authorization', `Bearer ${munshiToken}`)
      .send({
        entryDate: yesterday,
        stage: 'nikashi',
        reason: 'broken',
        productItemId: grade1Id,
        quantity: 10,
      });
    expect(yestKharaba.status).toBe(201);

    // Munshi 2 days ago rejected with 403 DATE_NOT_ALLOWED_FOR_ROLE on all 5 modules
    const checks = [
      request(app)
        .post('/api/v1/pather-entries/bulk')
        .set('Authorization', `Bearer ${munshiToken}`)
        .send({
          entryDate: twoDaysAgo,
          patherLocationId: patherLocId,
          productItemId: grade1Id,
          entries: [{ labourId: patheraId, quantity: 100 }],
        }),
      request(app)
        .post('/api/v1/kachi-bharayee/bulk')
        .set('Authorization', `Bearer ${munshiToken}`)
        .send({
          entryDate: twoDaysAgo,
          gherId,
          productItemId: grade1Id,
          entries: [{ labourId: kachiId, quantity: 100 }],
        }),
      request(app)
        .post('/api/v1/mitti-entries')
        .set('Authorization', `Bearer ${munshiToken}`)
        .send({
          entryDate: twoDaysAgo,
          mittiSourceId: mittiSrcId,
          materialType: 'mitti',
          quantity: 1,
          unit: 'trolley',
        }),
      request(app)
        .post('/api/v1/nikashi/bulk')
        .set('Authorization', `Bearer ${munshiToken}`)
        .send({
          entryDate: twoDaysAgo,
          gherId,
          productItemId: grade1Id,
          entries: [{ labourId: nikashi1Id, quantity: 100 }],
        }),
      request(app)
        .post('/api/v1/kharaba')
        .set('Authorization', `Bearer ${munshiToken}`)
        .send({
          entryDate: twoDaysAgo,
          stage: 'nikashi',
          reason: 'broken',
          productItemId: grade1Id,
          quantity: 10,
        }),
    ];

    const results = await Promise.all(checks);
    for (const r of results) {
      expect(r.status).toBe(403);
      expect(r.body.error.code).toBe('DATE_NOT_ALLOWED_FOR_ROLE');
    }

    // Owner can still create for 2 days ago (201)
    const ownerOld = await request(app)
      .post('/api/v1/kharaba')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        entryDate: twoDaysAgo,
        stage: 'nikashi',
        reason: 'broken',
        productItemId: grade1Id,
        quantity: 10,
      });
    expect(ownerOld.status).toBe(201);
  });

  test('Nikashi daily and by-labour reports resolve labour names', async () => {
    const today = getTodayIST();
    const nikRes = await request(app)
      .post('/api/v1/labour')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Nikashi Worker', labourType: 'nikashi', wageType: 'per_thousand', defaultRatePaise: 60000 });
    expect(nikRes.status).toBe(201);
    const nId = nikRes.body.data.labour.id;

    await request(app)
      .post('/api/v1/nikashi/bulk')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ entryDate: today, gherId, chakkaId, productItemId: grade1Id, entries: [{ labourId: nId, quantity: 1000 }] });

    const dailyRes = await request(app)
      .get(`/api/v1/reports/nikashi/daily?date=${today}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(dailyRes.status).toBe(200);
    const row = dailyRes.body.data.byLabour.find((r) => String(r.labourId) === nId);
    expect(row?.name).toBe('Nikashi Worker');

    const byLabourRes = await request(app)
      .get(`/api/v1/reports/nikashi/by-labour?from=${today}&to=${today}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(byLabourRes.status).toBe(200);
    const rangeRow = byLabourRes.body.data.rows.find((r) => String(r.labourId) === nId);
    expect(rangeRow?.name).toBe('Nikashi Worker');
  });
});
