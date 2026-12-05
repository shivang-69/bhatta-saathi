const { MongoMemoryReplSet } = require('mongodb-memory-server');

module.exports = async function globalSetup() {
  const mongoServer = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: 'wiredTiger' },
  });
  process.env.__MONGO_URI__ = mongoServer.getUri();
  globalThis.__MONGOD__ = mongoServer;
};
