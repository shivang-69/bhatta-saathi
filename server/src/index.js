const { getEnv } = require('./config/env');
const { connectDB } = require('./db/connect');
const { createApp } = require('./app');

async function start() {
  const env = getEnv();
  await connectDB(env.mongoUri);
  const app = createApp();
  app.listen(env.port, () => {
    // eslint-disable-next-line no-console
    console.log(`Bhatta Saathi server listening on port ${env.port}`);
  });
}

start().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('Failed to start server:', err);
  process.exit(1);
});
