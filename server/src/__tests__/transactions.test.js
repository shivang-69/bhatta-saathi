const mongoose = require('mongoose');
const request = require('supertest');
const { createApp } = require('../app');
const { runAtomic, getTodayIST } = require('../services/ledger.service');
const { ProductItem } = require('../models/ProductItem');

const app = createApp();

describe('MongoDB Replica Set Transactions & Compensating Fallback', () => {
  test('registers a kiln, runs bulk pather, bulk kachi bharayee, and edit through real replica-set transactions', async () => {
    const startSessionSpy = jest.spyOn(mongoose, 'startSession');

    const reg = await request(app).post('/api/v1/auth/register').send({
      kilnName: 'Atlas ReplSet Bhatta',
      kilnType: 'zigzag',
      ownerName: 'Owner R',
      mobile: '9890000001',
      pin: '1111',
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
      pin: '1111',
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

    expect(attempts).toBe(2);
    expect(pRes.status).toBe(201);
    expect(pRes.body.data.entries).toHaveLength(1);

    const editRes = await request(app)
      .patch(`/api/v1/pather-entries/${pRes.body.data.entries[0].id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ quantity: 2000 });
    expect(editRes.status).toBe(200);
    expect(editRes.body.data.entry.wagePaise).toBe(120000);
  });
});
