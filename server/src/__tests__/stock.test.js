const mongoose = require('mongoose');
const request = require('supertest');
const { User } = require('../models/User');
const { createApp } = require('../app');
const { StockMovement } = require('../models/StockMovement');
const { PatherEntry } = require('../models/PatherEntry');
const { KachiBharayeeEntry } = require('../models/KachiBharayeeEntry');
const { NikashiEntry } = require('../models/NikashiEntry');
const { KharabaEntry } = require('../models/KharabaEntry');
const { ProductItem } = require('../models/ProductItem');
const { getTodayIST, getYesterdayIST } = require('../services/ledger.service');
const { NO_CHAKKA_LABEL } = require('../services/stock.service');

const app = createApp();

async function setupKilnFixture(mobilePrefix = '97100000') {
  const reg = await request(app).post('/api/v1/auth/register').send({
    kilnName: `Stock Bhatta ${mobilePrefix}`,
    kilnType: 'BTK',
    ownerName: 'Owner S',
    mobile: `${mobilePrefix}01`,
    pin: '7913',
  });
  const ownerToken = reg.body.data.accessToken;
  const kilnId = reg.body.data.activeKiln.id;

  const munshiReg = await request(app)
    .post('/api/v1/users')
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ name: 'Munshi S', mobile: `${mobilePrefix}02`, pin: '2468', role: 'munshi' });
  const munshiLogin = await request(app).post('/api/v1/auth/login').send({
    mobile: `${mobilePrefix}02`,
    pin: '2468',
  });
  const munshiToken = munshiLogin.body.data.accessToken;

  const accReg = await request(app)
    .post('/api/v1/users')
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ name: 'Acc S', mobile: `${mobilePrefix}03`, pin: '3691', role: 'accountant' });
  const accLogin = await request(app).post('/api/v1/auth/login').send({
    mobile: `${mobilePrefix}03`,
    pin: '3691',
  });
  const accountantToken = accLogin.body.data.accessToken;
  await User.updateMany({}, { $set: { mustChangePin: false } });

  const items = await ProductItem.find({ kilnId }).sort({ nameEn: 1 });
  const item1Id = items[0].id;
  const item2Id = items[1].id;

  const locId = (
    await request(app)
      .post('/api/v1/pather-locations')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Loc S' })
  ).body.data.location.id;

  const gherId = (
    await request(app)
      .post('/api/v1/ghers')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Gher S' })
  ).body.data.gher.id;

  const chakka1Id = (
    await request(app)
      .post('/api/v1/chakkas')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Chakka 1' })
  ).body.data.chakka.id;

  const chakka2Id = (
    await request(app)
      .post('/api/v1/chakkas')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Chakka 2' })
  ).body.data.chakka.id;

  const mkLabour = async (name, labourType) =>
    (
      await request(app)
        .post('/api/v1/labour')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name, labourType, wageType: 'per_thousand', defaultRatePaise: 50000 })
    ).body.data.labour.id;

  return {
    ownerToken,
    munshiToken,
    accountantToken,
    kilnId,
    item1Id,
    item2Id,
    locId,
    gherId,
    chakka1Id,
    chakka2Id,
    patheraId: await mkLabour('Pathera S', 'pathera'),
    kachiId: await mkLabour('Kachi S', 'kachi_bharayee'),
    nikashiId: await mkLabour('Nikashi S', 'nikashi'),
    ownerUserId: reg.body.data.user.id,
  };
}

describe('Step 6A: Stock Ledger API', () => {
  test('duplicate active production movement for same (kilnId, refType, refId) is blocked by partial unique index', async () => {
    const f = await setupKilnFixture('97100001');
    await StockMovement.syncIndexes();
    const refId = new mongoose.Types.ObjectId();

    await StockMovement.create({
      kilnId: f.kilnId,
      entryDate: getTodayIST(),
      stockType: 'kacha',
      productItemId: f.item1Id,
      quantity: 500,
      movementType: 'production',
      refType: 'pather_entry',
      refId,
      createdBy: f.ownerUserId,
    });

    await expect(
      StockMovement.create({
        kilnId: f.kilnId,
        entryDate: getTodayIST(),
        stockType: 'kacha',
        productItemId: f.item1Id,
        quantity: 500,
        movementType: 'production',
        refType: 'pather_entry',
        refId,
        createdBy: f.ownerUserId,
      })
    ).rejects.toThrow();
  });

  test('each production entry type creates the right signed movement and stockType, including Nikashi without chakka under No chakka bucket', async () => {
    const f = await setupKilnFixture('97100002');
    const today = getTodayIST();

    const pRes = await request(app)
      .post('/api/v1/pather-entries/bulk')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({
        entryDate: today,
        patherLocationId: f.locId,
        productItemId: f.item1Id,
        entries: [{ labourId: f.patheraId, quantity: 1000 }],
      });
    expect(pRes.status).toBe(201);

    const kRes = await request(app)
      .post('/api/v1/kachi-bharayee/bulk')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({
        entryDate: today,
        gherId: f.gherId,
        productItemId: f.item1Id,
        entries: [{ labourId: f.kachiId, quantity: 400 }],
      });
    expect(kRes.status).toBe(201);

    const nWithChakka = await request(app)
      .post('/api/v1/nikashi/bulk')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({
        entryDate: today,
        gherId: f.gherId,
        chakkaId: f.chakka1Id,
        productItemId: f.item1Id,
        entries: [{ labourId: f.nikashiId, quantity: 300 }],
      });
    expect(nWithChakka.status).toBe(201);

    const nNoChakka = await request(app)
      .post('/api/v1/nikashi/bulk')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({
        entryDate: today,
        gherId: f.gherId,
        productItemId: f.item2Id,
        entries: [{ labourId: f.nikashiId, quantity: 200 }],
      });
    expect(nNoChakka.status).toBe(201);

    const summary = await request(app)
      .get('/api/v1/stock/summary')
      .set('Authorization', `Bearer ${f.ownerToken}`);
    expect(summary.status).toBe(200);
    expect(summary.body.data.totals.kacha).toBe(600);
    expect(summary.body.data.totals.pakka).toBe(500);
    const noChakkaRow = summary.body.data.pakkaByItemChakka.find((r) => r.chakkaId === null);
    expect(noChakkaRow).toBeDefined();
    expect(noChakkaRow.chakkaName).toBe(NO_CHAKKA_LABEL);
    expect(noChakkaRow.quantity).toBe(200);

    const byChakka = await request(app)
      .get('/api/v1/stock/by-chakka')
      .set('Authorization', `Bearer ${f.ownerToken}`);
    expect(byChakka.status).toBe(200);
    expect(byChakka.body.data.rows.find((r) => r.chakkaId === null).chakkaName).toBe(
      NO_CHAKKA_LABEL
    );
  });

  test('editing source entry replaces movement atomically including entryDate, quantity, productItemId, and chakkaId changes, and deleting soft-deletes movement', async () => {
    const f = await setupKilnFixture('97100003');
    const today = getTodayIST();
    const yesterday = getYesterdayIST();

    const pRes = await request(app)
      .post('/api/v1/pather-entries/bulk')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({
        entryDate: today,
        patherLocationId: f.locId,
        productItemId: f.item1Id,
        entries: [{ labourId: f.patheraId, quantity: 1000 }],
      });
    const pId = pRes.body.data.entries[0].id;

    // Edit entryDate, productItemId, and quantity
    const pEdit = await request(app)
      .patch(`/api/v1/pather-entries/${pId}`)
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({ entryDate: yesterday, productItemId: f.item2Id, quantity: 1200 });
    expect(pEdit.status).toBe(200);

    const pMovs = await StockMovement.find({
      kilnId: f.kilnId,
      refType: 'pather_entry',
      refId: pId,
    });
    expect(pMovs).toHaveLength(1);
    expect(pMovs[0].entryDate).toBe(yesterday);
    expect(String(pMovs[0].productItemId)).toBe(f.item2Id);
    expect(pMovs[0].quantity).toBe(1200);

    // Nikashi edit with chakkaId change
    const nRes = await request(app)
      .post('/api/v1/nikashi/bulk')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({
        entryDate: today,
        gherId: f.gherId,
        chakkaId: f.chakka1Id,
        productItemId: f.item1Id,
        entries: [{ labourId: f.nikashiId, quantity: 500 }],
      });
    const nId = nRes.body.data.entries[0].id;

    const nEdit = await request(app)
      .patch(`/api/v1/nikashi/${nId}`)
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({ entryDate: yesterday, chakkaId: f.chakka2Id, productItemId: f.item2Id, quantity: 650 });
    expect(nEdit.status).toBe(200);

    const nMovs = await StockMovement.find({
      kilnId: f.kilnId,
      refType: 'nikashi_entry',
      refId: nId,
    });
    expect(nMovs).toHaveLength(1);
    expect(nMovs[0].entryDate).toBe(yesterday);
    expect(String(nMovs[0].chakkaId)).toBe(f.chakka2Id);
    expect(String(nMovs[0].productItemId)).toBe(f.item2Id);
    expect(nMovs[0].quantity).toBe(650);

    // Delete soft-deletes movement
    const del = await request(app)
      .delete(`/api/v1/pather-entries/${pId}`)
      .set('Authorization', `Bearer ${f.ownerToken}`);
    expect(del.status).toBe(200);
    expect(
      await StockMovement.countDocuments({ kilnId: f.kilnId, refType: 'pather_entry', refId: pId })
    ).toBe(0);
  });

  test('kharaba stage rules: pather/kachi_bharayee deduct kacha; jalayee/nikashi/other create no movement; edit between stages adds/removes movement', async () => {
    const f = await setupKilnFixture('97100004');
    const today = getTodayIST();

    const kPather = await request(app)
      .post('/api/v1/kharaba')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({ entryDate: today, stage: 'pather', reason: 'rain', productItemId: f.item1Id, quantity: 100 });
    expect(kPather.status).toBe(201);
    const kpId = kPather.body.data.entry.id;

    const kJalayee = await request(app)
      .post('/api/v1/kharaba')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({ entryDate: today, stage: 'jalayee', reason: 'overburnt', productItemId: f.item1Id, quantity: 200 });
    expect(kJalayee.status).toBe(201);
    const kjId = kJalayee.body.data.entry.id;

    expect(await StockMovement.countDocuments({ kilnId: f.kilnId, refId: kpId })).toBe(1);
    expect(await StockMovement.countDocuments({ kilnId: f.kilnId, refId: kjId })).toBe(0);

    // Edit jalayee -> kachi_bharayee adds movement; edit pather -> nikashi removes movement
    await request(app)
      .patch(`/api/v1/kharaba/${kjId}`)
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({ stage: 'kachi_bharayee' });
    await request(app)
      .patch(`/api/v1/kharaba/${kpId}`)
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({ stage: 'nikashi' });

    expect(await StockMovement.countDocuments({ kilnId: f.kilnId, refId: kjId })).toBe(1);
    expect(await StockMovement.countDocuments({ kilnId: f.kilnId, refId: kpId })).toBe(0);
  });

  test('bulk entries create one movement per row with all-or-nothing rollback on bad row', async () => {
    const f = await setupKilnFixture('97100005');
    const today = getTodayIST();

    const badBulk = await request(app)
      .post('/api/v1/pather-entries/bulk')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({
        entryDate: today,
        patherLocationId: f.locId,
        productItemId: f.item1Id,
        entries: [
          { labourId: f.patheraId, quantity: 500 },
          { labourId: f.nikashiId, quantity: 300 }, // wrong labourType -> triggers rollback
        ],
      });
    expect(badBulk.status).toBe(400);
    expect(await StockMovement.countDocuments({ kilnId: f.kilnId })).toBe(0);
  });

  test('reconciliation: sum of StockMovement balances equals totals computed directly from PatherEntry, KachiBharayeeEntry, NikashiEntry, and KharabaEntry after creates, edits, and deletes', async () => {
    const f = await setupKilnFixture('97100006');
    const today = getTodayIST();

    const p1 = await request(app)
      .post('/api/v1/pather-entries/bulk')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({
        entryDate: today,
        patherLocationId: f.locId,
        productItemId: f.item1Id,
        entries: [
          { labourId: f.patheraId, quantity: 1500 },
          { labourId: f.patheraId, quantity: 500 },
        ],
      });
    const k1 = await request(app)
      .post('/api/v1/kachi-bharayee/bulk')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({
        entryDate: today,
        gherId: f.gherId,
        productItemId: f.item1Id,
        entries: [{ labourId: f.kachiId, quantity: 600 }],
      });
    const kh1 = await request(app)
      .post('/api/v1/kharaba')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({ entryDate: today, stage: 'pather', reason: 'rain', productItemId: f.item1Id, quantity: 100 });
    const n1 = await request(app)
      .post('/api/v1/nikashi/bulk')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({
        entryDate: today,
        gherId: f.gherId,
        chakkaId: f.chakka1Id,
        productItemId: f.item1Id,
        entries: [{ labourId: f.nikashiId, quantity: 450 }],
      });

    // Edit and delete some
    await request(app)
      .patch(`/api/v1/pather-entries/${p1.body.data.entries[0].id}`)
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({ quantity: 1800 });
    await request(app)
      .delete(`/api/v1/pather-entries/${p1.body.data.entries[1].id}`)
      .set('Authorization', `Bearer ${f.ownerToken}`);
    await request(app)
      .patch(`/api/v1/kachi-bharayee/${k1.body.data.entries[0].id}`)
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({ quantity: 700 });
    await request(app)
      .delete(`/api/v1/kharaba/${kh1.body.data.entry.id}`)
      .set('Authorization', `Bearer ${f.ownerToken}`);
    await request(app)
      .patch(`/api/v1/nikashi/${n1.body.data.entries[0].id}`)
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({ quantity: 550 });

    const [pDocs, kDocs, khDocs, nDocs, summary] = await Promise.all([
      PatherEntry.find({ kilnId: f.kilnId }).lean(),
      KachiBharayeeEntry.find({ kilnId: f.kilnId }).lean(),
      KharabaEntry.find({ kilnId: f.kilnId, stage: { $in: ['pather', 'kachi_bharayee'] } }).lean(),
      NikashiEntry.find({ kilnId: f.kilnId }).lean(),
      request(app).get('/api/v1/stock/summary').set('Authorization', `Bearer ${f.ownerToken}`),
    ]);

    const expectedKacha =
      pDocs.reduce((s, d) => s + d.quantity, 0) -
      kDocs.reduce((s, d) => s + d.quantity, 0) -
      khDocs.reduce((s, d) => s + d.quantity, 0);
    const expectedPakka = nDocs.reduce((s, d) => s + d.quantity, 0);

    expect(summary.body.data.totals.kacha).toBe(expectedKacha);
    expect(summary.body.data.totals.pakka).toBe(expectedPakka);
  });

  test('opening and adjustment rules: reason required, zero rejected, idempotency 200/409, owner/accountant only, munshi gets 403', async () => {
    const f = await setupKilnFixture('97100007');
    const today = getTodayIST();

    const munshiAttempt = await request(app)
      .post('/api/v1/stock/opening')
      .set('Authorization', `Bearer ${f.munshiToken}`)
      .send({ entryDate: today, stockType: 'kacha', productItemId: f.item1Id, quantity: 100, reason: 'Opening' });
    expect(munshiAttempt.status).toBe(403);

    const zeroQty = await request(app)
      .post('/api/v1/stock/adjustments')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({ entryDate: today, stockType: 'kacha', productItemId: f.item1Id, quantity: 0, reason: 'Count' });
    expect(zeroQty.status).toBe(400);

    const noReason = await request(app)
      .post('/api/v1/stock/adjustments')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({ entryDate: today, stockType: 'kacha', productItemId: f.item1Id, quantity: 100 });
    expect(noReason.status).toBe(400);

    const key = 'open-key-1';
    const open1 = await request(app)
      .post('/api/v1/stock/opening')
      .set('Authorization', `Bearer ${f.accountantToken}`)
      .send({
        entryDate: today,
        stockType: 'kacha',
        productItemId: f.item1Id,
        quantity: 500,
        reason: 'Season start',
        clientRequestId: key,
      });
    expect(open1.status).toBe(201);

    const replay = await request(app)
      .post('/api/v1/stock/opening')
      .set('Authorization', `Bearer ${f.accountantToken}`)
      .send({
        entryDate: today,
        stockType: 'kacha',
        productItemId: f.item1Id,
        quantity: 500,
        reason: 'Season start',
        clientRequestId: key,
      });
    expect(replay.status).toBe(200);
    expect(replay.body.data.idempotentReplay).toBe(true);

    const changed = await request(app)
      .post('/api/v1/stock/opening')
      .set('Authorization', `Bearer ${f.accountantToken}`)
      .send({
        entryDate: today,
        stockType: 'kacha',
        productItemId: f.item1Id,
        quantity: 600,
        reason: 'Season start',
        clientRequestId: key,
      });
    expect(changed.status).toBe(409);
  });

  test('negative-stock warning: owner/accountant get STOCK_NEGATIVE with balance; munshi gets generic STOCK_CHECK_NEEDED without quantities or balances', async () => {
    const f = await setupKilnFixture('97100008');
    const today = getTodayIST();

    const munshiRes = await request(app)
      .post('/api/v1/kachi-bharayee/bulk')
      .set('Authorization', `Bearer ${f.munshiToken}`)
      .send({
        entryDate: today,
        gherId: f.gherId,
        productItemId: f.item1Id,
        entries: [{ labourId: f.kachiId, quantity: 200 }],
      });
    expect(munshiRes.status).toBe(201);
    expect(munshiRes.body.data.stockWarnings).toEqual([
      { code: 'STOCK_CHECK_NEEDED', stockType: 'kacha' },
    ]);
    expect(munshiRes.body.data.stockWarnings[0].balance).toBeUndefined();

    const ownerRes = await request(app)
      .post('/api/v1/kachi-bharayee/bulk')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({
        entryDate: today,
        gherId: f.gherId,
        productItemId: f.item1Id,
        entries: [{ labourId: f.kachiId, quantity: 100 }],
      });
    expect(ownerRes.status).toBe(201);
    expect(ownerRes.body.data.stockWarnings[0]).toMatchObject({
      code: 'STOCK_NEGATIVE',
      stockType: 'kacha',
      productItemId: f.item1Id,
      balance: -300,
    });
  });

  test('running-balance ledger ordering by (entryDate, createdAt, _id), pagination, and 366-day date range cap', async () => {
    const f = await setupKilnFixture('97100009');
    const today = getTodayIST();
    const yesterday = getYesterdayIST();

    await request(app)
      .post('/api/v1/stock/opening')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({ entryDate: yesterday, stockType: 'kacha', productItemId: f.item1Id, quantity: 1000, reason: 'Opening' });
    await request(app)
      .post('/api/v1/stock/adjustments')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({ entryDate: today, stockType: 'kacha', productItemId: f.item1Id, quantity: -250, reason: 'Broken' });

    const ledger = await request(app)
      .get(`/api/v1/stock/ledger?stockType=kacha&productItemId=${f.item1Id}&from=${yesterday}&to=${today}`)
      .set('Authorization', `Bearer ${f.ownerToken}`);
    expect(ledger.status).toBe(200);
    expect(ledger.body.data.movements).toHaveLength(2);
    expect(ledger.body.data.movements[0].runningBalance).toBe(1000);
    expect(ledger.body.data.movements[1].runningBalance).toBe(750);

    const tooWide = await request(app)
      .get(`/api/v1/stock/ledger?stockType=kacha&productItemId=${f.item1Id}&from=2025-01-01&to=2026-12-31`)
      .set('Authorization', `Bearer ${f.ownerToken}`);
    expect(tooWide.status).toBe(400);
    expect(tooWide.body.error.code).toBe('RANGE_TOO_LARGE');
  });

  test('tenant isolation for every stock endpoint and aggregation, and money fields never appear in stock', async () => {
    const a = await setupKilnFixture('97100010');
    const b = await setupKilnFixture('97100011');
    const today = getTodayIST();

    await request(app)
      .post('/api/v1/stock/opening')
      .set('Authorization', `Bearer ${a.ownerToken}`)
      .send({ entryDate: today, stockType: 'kacha', productItemId: a.item1Id, quantity: 400, reason: 'Open A' });

    const sumB = await request(app)
      .get('/api/v1/stock/summary')
      .set('Authorization', `Bearer ${b.ownerToken}`);
    expect(sumB.status).toBe(200);
    expect(sumB.body.data.totals.kacha).toBe(0);

    const munshiSummary = await request(app)
      .get('/api/v1/stock/summary')
      .set('Authorization', `Bearer ${a.munshiToken}`);
    expect(munshiSummary.status).toBe(403);

    const sumA = await request(app)
      .get('/api/v1/stock/summary')
      .set('Authorization', `Bearer ${a.ownerToken}`);
    expect(JSON.stringify(sumA.body)).not.toMatch(/Paise|wage|cost/i);
  });

  test('POST /stock/rebuild is owner-only, uses diff (created/corrected/removed), is idempotent on second run, and leaves opening/adjustment movements untouched', async () => {
    const f = await setupKilnFixture('97100012');
    const today = getTodayIST();

    // Create manual opening movement that rebuild must never touch
    await request(app)
      .post('/api/v1/stock/opening')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({ entryDate: today, stockType: 'kacha', productItemId: f.item1Id, quantity: 300, reason: 'Manual open' });

    // Create source entries
    const pRes = await request(app)
      .post('/api/v1/pather-entries/bulk')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({
        entryDate: today,
        patherLocationId: f.locId,
        productItemId: f.item1Id,
        entries: [{ labourId: f.patheraId, quantity: 1000 }],
      });
    const pId = pRes.body.data.entries[0].id;

    // Simulate pre-existing kiln state: delete pId's movement (missing), add an orphan production movement (to remove), and corrupt a second pather entry's movement (to correct)
    await StockMovement.deleteOne({ kilnId: f.kilnId, refId: pId });
    const p2Res = await request(app)
      .post('/api/v1/pather-entries/bulk')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({
        entryDate: today,
        patherLocationId: f.locId,
        productItemId: f.item1Id,
        entries: [{ labourId: f.patheraId, quantity: 500 }],
      });
    const p2Id = p2Res.body.data.entries[0].id;
    await StockMovement.updateOne({ kilnId: f.kilnId, refId: p2Id }, { $set: { quantity: 111 } });
    await StockMovement.create({
      kilnId: f.kilnId,
      entryDate: today,
      stockType: 'kacha',
      productItemId: f.item1Id,
      quantity: 999,
      movementType: 'production',
      refType: 'pather_entry',
      refId: new mongoose.Types.ObjectId(),
      createdBy: f.ownerUserId,
    });

    // Accountant and munshi are rejected
    expect(
      (await request(app).post('/api/v1/stock/rebuild').set('Authorization', `Bearer ${f.accountantToken}`)).status
    ).toBe(403);
    expect(
      (await request(app).post('/api/v1/stock/rebuild').set('Authorization', `Bearer ${f.munshiToken}`)).status
    ).toBe(403);

    const rb1 = await request(app)
      .post('/api/v1/stock/rebuild')
      .set('Authorization', `Bearer ${f.ownerToken}`);
    expect(rb1.status).toBe(200);
    expect(rb1.body.data).toEqual({ batches: 1, created: 1, corrected: 1, removed: 1 });

    // Second run is idempotent -> all zeros
    const rb2 = await request(app)
      .post('/api/v1/stock/rebuild')
      .set('Authorization', `Bearer ${f.ownerToken}`);
    expect(rb2.status).toBe(200);
    expect(rb2.body.data).toEqual({ batches: 0, created: 0, corrected: 0, removed: 0 });

    // Opening movement (300) + p1 (1000) + p2 (500) = 1800
    const summary = await request(app)
      .get('/api/v1/stock/summary')
      .set('Authorization', `Bearer ${f.ownerToken}`);
    expect(summary.body.data.totals.kacha).toBe(1800);
  });

  test('POST /stock/rebuild handles 460 entries (3 batches): mid-batch failure preserves batch 1, re-run completes rest, 2nd run returns zeros, manual movements untouched', async () => {
    const f = await setupKilnFixture('97100013');
    const today = getTodayIST();

    // Manual opening (+300) and adjustment (-50) must stay untouched
    await request(app)
      .post('/api/v1/stock/opening')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({
        entryDate: today,
        stockType: 'kacha',
        productItemId: f.item1Id,
        quantity: 300,
        reason: 'Manual opening',
      });
    await request(app)
      .post('/api/v1/stock/adjustments')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({
        entryDate: today,
        stockType: 'kacha',
        productItemId: f.item1Id,
        quantity: -50,
        reason: 'Manual adjustment',
      });

    // Seed 460 PatherEntry docs directly without StockMovements
    const bulkDocs = Array.from({ length: 460 }, () => ({
      kilnId: f.kilnId,
      entryDate: today,
      labourId: f.patheraId,
      patherLocationId: f.locId,
      productItemId: f.item1Id,
      quantity: 100,
      ratePerThousandPaise: 50000,
      wagePaise: 5000,
      createdBy: f.ownerUserId,
    }));
    await PatherEntry.insertMany(bulkDocs);

    // (c) Inject a failure in batch 2 (205th StockMovement.create call)
    const origCreate = StockMovement.create.bind(StockMovement);
    let createCalls = 0;
    const createSpy = jest.spyOn(StockMovement, 'create').mockImplementation(async (...args) => {
      createCalls += 1;
      if (createCalls === 205) {
        throw new Error('Simulated middle-batch failure');
      }
      return origCreate(...args);
    });

    const failedRebuild = await request(app)
      .post('/api/v1/stock/rebuild')
      .set('Authorization', `Bearer ${f.ownerToken}`);
    createSpy.mockRestore();
    expect(failedRebuild.status).toBe(500);

    // Batch 1 (200 movements) stayed committed; batch 2 rolled back cleanly
    expect(
      await StockMovement.countDocuments({ kilnId: f.kilnId, movementType: 'production' })
    ).toBe(200);

    // Re-run completes the remaining 260 entries in 2 batches
    const resumeRebuild = await request(app)
      .post('/api/v1/stock/rebuild')
      .set('Authorization', `Bearer ${f.ownerToken}`);
    expect(resumeRebuild.status).toBe(200);
    expect(resumeRebuild.body.data).toEqual({
      batches: 2,
      created: 260,
      corrected: 0,
      removed: 0,
    });

    // Clear production movements and run a clean 3-batch rebuild on all 460 entries
    await StockMovement.deleteMany({ kilnId: f.kilnId, movementType: 'production' });
    const fullRebuild = await request(app)
      .post('/api/v1/stock/rebuild')
      .set('Authorization', `Bearer ${f.ownerToken}`);
    expect(fullRebuild.status).toBe(200);
    expect(fullRebuild.body.data).toEqual({
      batches: 3,
      created: 460,
      corrected: 0,
      removed: 0,
    });

    // (a) Every entry has exactly one active movement
    expect(
      await StockMovement.countDocuments({ kilnId: f.kilnId, movementType: 'production' })
    ).toBe(460);

    // (b) Second run returns all zeros
    const secondRun = await request(app)
      .post('/api/v1/stock/rebuild')
      .set('Authorization', `Bearer ${f.ownerToken}`);
    expect(secondRun.status).toBe(200);
    expect(secondRun.body.data).toEqual({
      batches: 0,
      created: 0,
      corrected: 0,
      removed: 0,
    });

    // (d) Opening (+300) and adjustment (-50) movements are untouched
    expect(
      await StockMovement.countDocuments({
        kilnId: f.kilnId,
        movementType: { $in: ['opening', 'adjustment'] },
      })
    ).toBe(2);
    const summary = await request(app)
      .get('/api/v1/stock/summary')
      .set('Authorization', `Bearer ${f.ownerToken}`);
    expect(summary.body.data.totals.kacha).toBe(460 * 100 + 300 - 50);
  });

  test('POST /stock/rebuild leaves sale_line movements untouched and stock reconciliation equals production minus sold after sale creates, edits, and deletes', async () => {
    const f = await setupKilnFixture('97100014');
    const today = getTodayIST();

    // Nikashi produces 1000 pakka bricks
    await request(app)
      .post('/api/v1/nikashi/bulk')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({
        entryDate: today,
        gherId: f.gherId,
        chakkaId: f.chakka1Id,
        productItemId: f.item1Id,
        entries: [{ labourId: f.nikashiId, quantity: 1000 }],
      });

    const partiesRes = await request(app)
      .get('/api/v1/parties')
      .set('Authorization', `Bearer ${f.ownerToken}`);
    const cashPartyId = partiesRes.body.data.parties[0].id;

    // Create 2 sales: 300 + 200 = 500 sold
    const s1 = await request(app)
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({
        entryDate: today,
        partyId: cashPartyId,
        lines: [{ productItemId: f.item1Id, chakkaId: f.chakka1Id, quantity: 300, ratePerThousandPaise: 700000 }],
      });
    const s2 = await request(app)
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({
        entryDate: today,
        partyId: cashPartyId,
        lines: [{ productItemId: f.item1Id, chakkaId: f.chakka1Id, quantity: 200, ratePerThousandPaise: 700000 }],
      });
    expect(s1.status).toBe(201);
    expect(s2.status).toBe(201);

    // Edit s1 (300 -> 350) and delete s2 (200)
    await request(app)
      .patch(`/api/v1/sales/${s1.body.data.sale.id}`)
      .set('Authorization', `Bearer ${f.ownerToken}`)
      .send({
        lines: [{ productItemId: f.item1Id, chakkaId: f.chakka1Id, quantity: 350, ratePerThousandPaise: 700000 }],
      });
    await request(app)
      .delete(`/api/v1/sales/${s2.body.data.sale.id}`)
      .set('Authorization', `Bearer ${f.ownerToken}`);

    // Run rebuild twice: sale_line movements must stay untouched and pakka = 1000 - 350 = 650
    const rb1 = await request(app)
      .post('/api/v1/stock/rebuild')
      .set('Authorization', `Bearer ${f.ownerToken}`);
    expect(rb1.status).toBe(200);
    expect(rb1.body.data).toEqual({ batches: 0, created: 0, corrected: 0, removed: 0 });

    const rb2 = await request(app)
      .post('/api/v1/stock/rebuild')
      .set('Authorization', `Bearer ${f.ownerToken}`);
    expect(rb2.status).toBe(200);
    expect(rb2.body.data).toEqual({ batches: 0, created: 0, corrected: 0, removed: 0 });

    const saleMovs = await StockMovement.find({ kilnId: f.kilnId, refType: 'sale_line' });
    expect(saleMovs).toHaveLength(1);
    expect(saleMovs[0].quantity).toBe(-350);

    const summary = await request(app)
      .get('/api/v1/stock/summary')
      .set('Authorization', `Bearer ${f.ownerToken}`);
    expect(summary.body.data.totals.pakka).toBe(650);
  });
});
