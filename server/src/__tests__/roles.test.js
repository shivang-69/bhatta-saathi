const request = require('supertest');
const { createApp } = require('../app');

const app = createApp();

describe('Role-based Access Control', () => {
  let ownerToken;
  let munshiToken;
  let accountantToken;

  beforeEach(async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      kilnName: 'Kisan Bhatta',
      kilnType: 'BTK',
      ownerName: 'Suresh',
      mobile: '9811111111',
      pin: '7913',
    });
    ownerToken = reg.body.data.accessToken;

    await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Mohan Munshi', mobile: '9822222222', pin: '2468', role: 'munshi' });

    await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Anita Acc', mobile: '9833333333', pin: '3691', role: 'accountant' });

    const mLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ mobile: '9822222222', pin: '2468' });
    munshiToken = mLogin.body.data.accessToken;
    await request(app)
      .post('/api/v1/auth/change-pin')
      .set('Authorization', `Bearer ${munshiToken}`)
      .set('Cookie', mLogin.headers['set-cookie'])
      .send({ currentPin: '2468', newPin: '8426' });

    const aLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ mobile: '9833333333', pin: '3691' });
    accountantToken = aLogin.body.data.accessToken;
    await request(app)
      .post('/api/v1/auth/change-pin')
      .set('Authorization', `Bearer ${accountantToken}`)
      .set('Cookie', aLogin.headers['set-cookie'])
      .send({ currentPin: '3691', newPin: '9517' });
  });

  test('owner can list users, update kiln, and view audit logs', async () => {
    const usersRes = await request(app)
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(usersRes.status).toBe(200);
    expect(usersRes.body.data.users).toHaveLength(3);

    const kilnRes = await request(app)
      .patch('/api/v1/kiln')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ kilnType: 'high_draft' });
    expect(kilnRes.status).toBe(200);
    expect(kilnRes.body.data.kiln.kilnType).toBe('high_draft');

    const auditRes = await request(app)
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(auditRes.status).toBe(200);
    expect(auditRes.body.data.logs.length).toBeGreaterThan(0);
  });

  test('munshi cannot add users, update kiln, or view audit logs', async () => {
    const addRes = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${munshiToken}`)
      .send({ name: 'Test', mobile: '9844444444', pin: '4682', role: 'munshi' });
    expect(addRes.status).toBe(403);

    const kilnRes = await request(app)
      .patch('/api/v1/kiln')
      .set('Authorization', `Bearer ${munshiToken}`)
      .send({ name: 'Hacked' });
    expect(kilnRes.status).toBe(403);

    const auditRes = await request(app)
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${munshiToken}`);
    expect(auditRes.status).toBe(403);
  });

  test('accountant can view audit logs but cannot add users or update kiln', async () => {
    const auditRes = await request(app)
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${accountantToken}`);
    expect(auditRes.status).toBe(200);

    const addRes = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({ name: 'Test', mobile: '9855555555', pin: '5793', role: 'munshi' });
    expect(addRes.status).toBe(403);

    const kilnRes = await request(app)
      .patch('/api/v1/kiln')
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({ kilnType: 'hoffman' });
    expect(kilnRes.status).toBe(403);
  });
});
