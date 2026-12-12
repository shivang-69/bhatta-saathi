const mongoose = require('mongoose');
const { getEnv } = require('./config/env');
const { connectDB } = require('./db/connect');
const { createApp } = require('./app');
const { logJson } = require('./middleware/requestLogger');

async function gracefulShutdown({ server, timeoutMs = 10000, signal = 'SIGTERM' }) {
  logJson('info', { event: 'shutdown_start', signal });

  await new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };

    const timer = setTimeout(() => {
      server?.closeAllConnections?.();
      finish();
    }, timeoutMs);
    timer.unref?.();

    if (server && server.listening) {
      server.close(() => {
        clearTimeout(timer);
        finish();
      });
    } else {
      clearTimeout(timer);
      finish();
    }
  });

  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  logJson('info', { event: 'shutdown_complete', signal });
}

async function startServer() {
  const env = getEnv();
  await connectDB(env.mongoUri);
  const app = createApp();
  const server = app.listen(env.port, () => {
    logJson('info', { event: 'server_listening', port: env.port, nodeEnv: env.nodeEnv });
  });

  let shuttingDown = false;
  const onSignal = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    gracefulShutdown({ server, signal })
      .then(() => process.exit(0))
      .catch((err) => {
        logJson('error', { event: 'shutdown_error', message: err?.message });
        process.exit(1);
      });
  };

  process.on('SIGTERM', () => onSignal('SIGTERM'));
  process.on('SIGINT', () => onSignal('SIGINT'));

  return { app, server };
}

if (require.main === module) {
  startServer().catch((err) => {
    logJson('fatal', { event: 'startup_failed', message: err?.message || String(err) });
    process.exit(1);
  });
}

module.exports = { startServer, gracefulShutdown };
