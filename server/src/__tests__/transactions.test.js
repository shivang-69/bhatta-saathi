const mongoose = require('mongoose');
const request = require('supertest');
const { createApp } = require('../app');
const { runAtomic, getTodayIST } = require('../services/ledger.service');
const { ProductItem } = require('../models/ProductItem');
const { AuditLog } = require('../models/AuditLog');
const { Transaction } = require('../models/Transaction');
const { Advance } = require('../models/Advance');
const { LabourPayment } = require('../models/LabourPayment');
const { PatherEntry } = require('../models/PatherEntry');
const { KachiBharayeeEntry } = require('../models/KachiBharayeeEntry');
const { NikashiEntry } = require('../models/NikashiEntry');
const { MittiEntry } = require('../models/MittiEntry');
const { KharabaEntry } = require('../models/KharabaEntry');
const { JalayeeEntry } = require('../models/JalayeeEntry');
const { FuelType } = require('../models/FuelType');
const { Kiln } = require('../models/Kiln');
const { StockMovement } = require('../models/StockMovement');

const app = createApp();

describe('MongoDB Replica Set Transactions & Compensating Fallback', () => {
  test('registers a kiln, runs bulk pather, bulk kachi bharayee, and edit through real replica-set transactions', async () => {
    const startSessionSpy = jest.spyOn(mongoose, 'startSession');

    const reg = await request(app).post('/api/v1/auth/register').send({
      kilnName: 'Atlas ReplSet Bhatta',
      kilnType: 'zigzag',
      ownerName: 'Owner R',
      mobile: '9890000001',
      pin: '7913',
    });
    expect(reg.status).toBe(201);
    const token = reg.body.data.accessToken;
    const kilnId = reg.body.data.activeKiln.id;

    // Seeded 3 ProductItems inside the registration transaction
    const items = await ProductItem.find({ kilnId });
    expect(items).toHaveLength(3);
    const itemId = items[0].id;

    const locId = (
      await request(app)
        .post('/api/v1/pather-locations')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Pather 1' })
    ).body.data.location.id;

    const gherId = (
      await request(app)
        .post('/api/v1/ghers')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Gher 1' })
    ).body.data.gher.id;

    const patheraId = (
      await request(app)
        .post('/api/v1/labour')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Pathera R', labourType: 'pathera', wageType: 'per_thousand', defaultRatePaise: 65000 })
    ).body.data.labour.id;

    const kachiId = (
      await request(app)
        .post('/api/v1/labour')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Kachi R', labourType: 'kachi_bharayee', wageType: 'per_thousand', defaultRatePaise: 45000 })
    ).body.data.labour.id;

    const today = getTodayIST();

    // Bulk pather through real transaction
    const pRes = await request(app)
      .post('/api/v1/pather-entries/bulk')
      .set('Authorization', `Bearer ${token}`)
      .send({
        entryDate: today,
        patherLocationId: locId,
        productItemId: itemId,
        entries: [{ labourId: patheraId, quantity: 1000 }],
      });
    expect(pRes.status).toBe(201);

    // Bulk kachi bharayee through real transaction
    const kRes = await request(app)
      .post('/api/v1/kachi-bharayee/bulk')
      .set('Authorization', `Bearer ${token}`)
      .send({
        entryDate: today,
        gherId,
        productItemId: itemId,
        entries: [{ labourId: kachiId, quantity: 1000 }],
      });
    expect(kRes.status).toBe(201);

    // Edit through real transaction
    const editRes = await request(app)
      .patch(`/api/v1/pather-entries/${pRes.body.data.entries[0].id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ quantity: 1500 });
    expect(editRes.status).toBe(200);
    expect(editRes.body.data.entry.wagePaise).toBe(97500);

    expect(startSessionSpy).toHaveBeenCalled();
    startSessionSpy.mockRestore();
  });

  test('compensating fallback in runAtomic still runs when transactions are unsupported', async () => {
    const fakeSession = {
      withTransaction: jest.fn().mockRejectedValue({
        code: 20,
        codeName: 'IllegalOperation',
        message: 'Transaction numbers are only allowed on a replica set',
      }),
      endSession: jest.fn().mockResolvedValue(undefined),
    };
    const startSpy = jest.spyOn(mongoose, 'startSession').mockResolvedValueOnce(fakeSession);

    const compensate = jest.fn().mockResolvedValue(undefined);
    await expect(
      runAtomic(async (session) => {
        expect(session).toBeNull();
        throw new Error('Simulated mid-operation failure');
      }, compensate)
    ).rejects.toThrow('Simulated mid-operation failure');

    expect(compensate).toHaveBeenCalledTimes(1);
    startSpy.mockRestore();
  });

  test('bulk pather resets createdEntries on TransientTransactionError retry so PATCH never 404s on aborted ID', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      kilnName: 'Retry Regression Bhatta',
      kilnType: 'zigzag',
      ownerName: 'Owner Retry',
      mobile: '9890000002',
      pin: '7913',
    });
    expect(reg.status).toBe(201);
    const token = reg.body.data.accessToken;
    const kilnId = reg.body.data.activeKiln.id;
    const itemId = (await ProductItem.find({ kilnId }))[0].id;
    const locId = (
      await request(app)
        .post('/api/v1/pather-locations')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Pather Retry' })
    ).body.data.location.id;
    const patheraId = (
      await request(app)
        .post('/api/v1/labour')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Pathera Retry', labourType: 'pathera', wageType: 'per_thousand', defaultRatePaise: 60000 })
    ).body.data.labour.id;

    const realStartSession = mongoose.startSession.bind(mongoose);
    let attempts = 0;
    const spy = jest.spyOn(mongoose, 'startSession').mockImplementationOnce(async () => {
      const realSession = await realStartSession();
      const origWithTx = realSession.withTransaction.bind(realSession);
      realSession.withTransaction = async (fn) =>
        origWithTx(async () => {
          attempts += 1;
          await fn();
          if (attempts === 1) {
            const err = new mongoose.mongo.MongoError('Simulated TransientTransactionError');
            err.addErrorLabel('TransientTransactionError');
            throw err;
          }
        });
      return realSession;
    });

    const pRes = await request(app)
      .post('/api/v1/pather-entries/bulk')
      .set('Authorization', `Bearer ${token}`)
      .send({
        entryDate: getTodayIST(),
        patherLocationId: locId,
        productItemId: itemId,
        entries: [{ labourId: patheraId, quantity: 1000 }],
      });
    spy.mockRestore();

    expect(attempts).toBeGreaterThanOrEqual(2);
    expect(pRes.status).toBe(201);
    expect(pRes.body.data.entries).toHaveLength(1);

    const editRes = await request(app)
      .patch(`/api/v1/pather-entries/${pRes.body.data.entries[0].id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ quantity: 2000 });
    expect(editRes.status).toBe(200);
    expect(editRes.body.data.entry.wagePaise).toBe(120000);
  });

  test('TransientTransactionError retry across all route families leaves committed IDs valid and zero orphan AuditLog/Transaction rows', async () => {
    const realStartSession = mongoose.startSession.bind(mongoose);
    const withTransientRetryOnce = async (fn) => {
      let attempts = 0;
      const spy = jest.spyOn(mongoose, 'startSession').mockImplementationOnce(async () => {
        const realSession = await realStartSession();
        const origWithTx = realSession.withTransaction.bind(realSession);
        realSession.withTransaction = async (txFn) =>
          origWithTx(async () => {
            attempts += 1;
            await txFn();
            if (attempts === 1) {
              const err = new mongoose.mongo.MongoError('Simulated TransientTransactionError');
              err.addErrorLabel('TransientTransactionError');
              throw err;
            }
          });
        return realSession;
      });
      try {
        const res = await fn();
        expect(attempts).toBeGreaterThanOrEqual(2);
        return res;
      } finally {
        spy.mockRestore();
      }
    };

    // 1. Kiln register
    const reg = await withTransientRetryOnce(() =>
      request(app).post('/api/v1/auth/register').send({
        kilnName: 'Generic Retry Bhatta',
        kilnType: 'zigzag',
        ownerName: 'Owner Generic',
        mobile: '9890000099',
        pin: '7913',
      })
    );
    expect(reg.status).toBe(201);
    const token = reg.body.data.accessToken;
    const kilnId = reg.body.data.activeKiln.id;
    expect(await Kiln.findById(kilnId)).not.toBeNull();
    expect(await AuditLog.countDocuments({ kilnId, entity: 'Kiln', entityId: kilnId })).toBe(1);

    // Setup masters
    const today = getTodayIST();
    const itemId = (await ProductItem.find({ kilnId }))[0].id;
    const fuelTypeId = (await FuelType.find({ kilnId }))[0].id;
    const locId = (
      await request(app)
        .post('/api/v1/pather-locations')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Loc G' })
    ).body.data.location.id;
    const gherId = (
      await request(app)
        .post('/api/v1/ghers')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Gher G' })
    ).body.data.gher.id;
    const mittiSourceId = (
      await request(app)
        .post('/api/v1/mitti-sources')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Source G' })
    ).body.data.source.id;

    const mkLabour = async (name, labourType) =>
      (
        await request(app)
          .post('/api/v1/labour')
          .set('Authorization', `Bearer ${token}`)
          .send({ name, labourType, wageType: 'per_thousand', defaultRatePaise: 50000 })
      ).body.data.labour.id;

    const patheraId = await mkLabour('Pathera G', 'pathera');
    const kachiId = await mkLabour('Kachi G', 'kachi_bharayee');
    const nikashiId = await mkLabour('Nikashi G', 'nikashi');

    // 2. Advances (POST + PATCH)
    const advCreate = await withTransientRetryOnce(() =>
      request(app)
        .post('/api/v1/advances')
        .set('Authorization', `Bearer ${token}`)
        .send({ labourId: patheraId, amountPaise: 10000, entryDate: today, mode: 'cash' })
    );
    expect(advCreate.status).toBe(201);
    const advId = advCreate.body.data.advance.id || advCreate.body.data.advance._id;
    expect(await Advance.findOne({ _id: advId, kilnId })).not.toBeNull();
    expect(await Transaction.countDocuments({ kilnId, refType: 'advance', refId: advId })).toBe(1);
    expect(await AuditLog.countDocuments({ kilnId, entity: 'Advance', entityId: advId })).toBe(1);

    const advPatch = await withTransientRetryOnce(() =>
      request(app)
        .patch(`/api/v1/advances/${advId}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ amountPaise: 15000 })
    );
    expect(advPatch.status).toBe(200);
    expect(advPatch.body.data.advance.amountPaise).toBe(15000);
    expect(await Transaction.countDocuments({ kilnId, refType: 'advance', refId: advId })).toBe(1);

    // 3. Labour payments (POST + PATCH)
    const payCreate = await withTransientRetryOnce(() =>
      request(app)
        .post('/api/v1/labour-payments')
        .set('Authorization', `Bearer ${token}`)
        .send({
          labourId: patheraId,
          type: 'advance_return',
          amountPaise: 5000,
          entryDate: today,
          mode: 'cash',
        })
    );
    expect(payCreate.status).toBe(201);
    const payId = payCreate.body.data.payment.id || payCreate.body.data.payment._id;
    expect(await LabourPayment.findOne({ _id: payId, kilnId })).not.toBeNull();
    expect(
      await Transaction.countDocuments({ kilnId, refType: 'advance_return', refId: payId })
    ).toBe(1);

    const payPatch = await withTransientRetryOnce(() =>
      request(app)
        .patch(`/api/v1/labour-payments/${payId}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ amountPaise: 6000 })
    );
    expect(payPatch.status).toBe(200);
    expect(payPatch.body.data.payment.amountPaise).toBe(6000);
    expect(
      await Transaction.countDocuments({ kilnId, refType: 'advance_return', refId: payId })
    ).toBe(1);

    // 4. Labour settle (POST /:id/settle)
    const settleRes = await withTransientRetryOnce(() =>
      request(app)
        .post(`/api/v1/labour/${patheraId}/settle`)
        .set('Authorization', `Bearer ${token}`)
        .send({ entryDate: today, mode: 'cash' })
    );
    expect(settleRes.status).toBe(201);
    const settleId = settleRes.body.data.settlement.id || settleRes.body.data.settlement._id;
    expect(await LabourPayment.findOne({ _id: settleId, kilnId })).not.toBeNull();
    expect(
      await Transaction.countDocuments({ kilnId, refType: 'settlement', refId: settleId })
    ).toBe(1);

    // 5. Pather (bulk + PATCH)
    const patherBulk = await withTransientRetryOnce(() =>
      request(app)
        .post('/api/v1/pather-entries/bulk')
        .set('Authorization', `Bearer ${token}`)
        .send({
          entryDate: today,
          patherLocationId: locId,
          productItemId: itemId,
          entries: [{ labourId: patheraId, quantity: 1000 }],
        })
    );
    expect(patherBulk.status).toBe(201);
    const patherId = patherBulk.body.data.entries[0].id;
    expect(await PatherEntry.findOne({ _id: patherId, kilnId })).not.toBeNull();
    expect(
      await Transaction.countDocuments({ kilnId, refType: 'pather_entry', refId: patherId })
    ).toBe(1);
    expect(
      await StockMovement.countDocuments({
        kilnId,
        movementType: 'production',
        refType: 'pather_entry',
        refId: patherId,
      })
    ).toBe(1);
    expect((await request(app).patch(`/api/v1/pather-entries/${patherId}`).set('Authorization', `Bearer ${token}`).send({ quantity: 1200 })).status).toBe(200);
    expect(
      await StockMovement.countDocuments({
        kilnId,
        movementType: 'production',
        refType: 'pather_entry',
        refId: patherId,
      })
    ).toBe(1);

    // 6. Kachi Bharayee (bulk + PATCH)
    const kachiBulk = await withTransientRetryOnce(() =>
      request(app)
        .post('/api/v1/kachi-bharayee/bulk')
        .set('Authorization', `Bearer ${token}`)
        .send({
          entryDate: today,
          gherId,
          productItemId: itemId,
          entries: [{ labourId: kachiId, quantity: 1000 }],
        })
    );
    expect(kachiBulk.status).toBe(201);
    const kachiEntryId = kachiBulk.body.data.entries[0].id;
    expect(await KachiBharayeeEntry.findOne({ _id: kachiEntryId, kilnId })).not.toBeNull();
    expect(
      await Transaction.countDocuments({
        kilnId,
        refType: 'kachi_bharayee_entry',
        refId: kachiEntryId,
      })
    ).toBe(1);
    expect(
      await StockMovement.countDocuments({
        kilnId,
        movementType: 'production',
        refType: 'kachi_bharayee_entry',
        refId: kachiEntryId,
      })
    ).toBe(1);
    expect((await request(app).patch(`/api/v1/kachi-bharayee/${kachiEntryId}`).set('Authorization', `Bearer ${token}`).send({ quantity: 1100 })).status).toBe(200);

    // 7. Nikashi (bulk + PATCH)
    const nikashiBulk = await withTransientRetryOnce(() =>
      request(app)
        .post('/api/v1/nikashi/bulk')
        .set('Authorization', `Bearer ${token}`)
        .send({
          entryDate: today,
          gherId,
          productItemId: itemId,
          entries: [{ labourId: nikashiId, quantity: 1000 }],
        })
    );
    expect(nikashiBulk.status).toBe(201);
    const nikashiEntryId = nikashiBulk.body.data.entries[0].id;
    expect(await NikashiEntry.findOne({ _id: nikashiEntryId, kilnId })).not.toBeNull();
    expect(
      await Transaction.countDocuments({ kilnId, refType: 'nikashi_entry', refId: nikashiEntryId })
    ).toBe(1);
    expect(
      await StockMovement.countDocuments({
        kilnId,
        movementType: 'production',
        refType: 'nikashi_entry',
        refId: nikashiEntryId,
      })
    ).toBe(1);
    expect((await request(app).patch(`/api/v1/nikashi/${nikashiEntryId}`).set('Authorization', `Bearer ${token}`).send({ quantity: 1100 })).status).toBe(200);

    // 8. Mitti, Kharaba, Jalayee (POST + AuditLog count === 1)
    const mittiRes = await withTransientRetryOnce(() =>
      request(app)
        .post('/api/v1/mitti-entries')
        .set('Authorization', `Bearer ${token}`)
        .send({ entryDate: today, mittiSourceId, materialType: 'mitti', quantity: '2.5', unit: 'trolley' })
    );
    expect(mittiRes.status).toBe(201);
    const mittiId = mittiRes.body.data.entry.id;
    expect(await MittiEntry.findOne({ _id: mittiId, kilnId })).not.toBeNull();
    expect(await AuditLog.countDocuments({ kilnId, entity: 'MittiEntry', entityId: mittiId })).toBe(1);

    const kharabaRes = await withTransientRetryOnce(() =>
      request(app)
        .post('/api/v1/kharaba')
        .set('Authorization', `Bearer ${token}`)
        .send({ entryDate: today, stage: 'pather', reason: 'rain', productItemId: itemId, quantity: 50 })
    );
    expect(kharabaRes.status).toBe(201);
    const kharabaId = kharabaRes.body.data.entry.id;
    expect(await KharabaEntry.findOne({ _id: kharabaId, kilnId })).not.toBeNull();
    expect(await AuditLog.countDocuments({ kilnId, entity: 'KharabaEntry', entityId: kharabaId })).toBe(1);
    expect(
      await StockMovement.countDocuments({
        kilnId,
        movementType: 'production',
        refType: 'kharaba_entry',
        refId: kharabaId,
      })
    ).toBe(1);

    const jalayeeRes = await withTransientRetryOnce(() =>
      request(app)
        .post('/api/v1/jalayee')
        .set('Authorization', `Bearer ${token}`)
        .send({
          entryDate: today,
          gherId,
          fuelTypeId,
          fuelQuantity: '1.5',
          fuelUnit: 'tonne',
          stage: 'started',
        })
    );
    expect(jalayeeRes.status).toBe(201);
    const jalayeeId = jalayeeRes.body.data.entry.id;
    expect(await JalayeeEntry.findOne({ _id: jalayeeId, kilnId })).not.toBeNull();
    expect(await AuditLog.countDocuments({ kilnId, entity: 'JalayeeEntry', entityId: jalayeeId })).toBe(1);
  });
});
