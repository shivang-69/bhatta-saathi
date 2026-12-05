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
});
