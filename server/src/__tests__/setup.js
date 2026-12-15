const mongoose = require('mongoose');

process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-key-32-chars-minimum';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-key-32-chars-minimum';
process.env.PIN_PEPPER = 'test-pin-pepper-secret';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/bhatta_saathi_test';
process.env.REGISTRATION_MODE = 'open';

beforeAll(async () => {
  const uri = process.env.__MONGO_URI__;
  if (!uri) {
    throw new Error('Missing __MONGO_URI__ from globalSetup');
  }
  const workerId = process.env.JEST_WORKER_ID || '1';
  const dbName = `bhatta_test_w${workerId}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  await mongoose.connect(uri, { dbName });
});

afterEach(async () => {
  const collections = mongoose.connection.collections;
  for (const key of Object.keys(collections)) {
    await collections[key].deleteMany({});
  }
});

afterAll(async () => {
  if (mongoose.connection.readyState === 1) {
    await mongoose.connection.dropDatabase();
  }
  await mongoose.disconnect();
});
