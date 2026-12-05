const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { getEnv } = require('./config/env');
const { errorHandler } = require('./middleware/errorHandler');
const authRoutes = require('./routes/auth.routes');
const userRoutes = require('./routes/user.routes');
const kilnRoutes = require('./routes/kiln.routes');
const auditRoutes = require('./routes/audit.routes');
const labourRoutes = require('./routes/labour.routes');
const advanceRoutes = require('./routes/advance.routes');
const labourPaymentRoutes = require('./routes/labourPayment.routes');
const brand = require('../../shared/brand.json');

function createApp() {
  const app = express();
  const env = getEnv();

  app.use(helmet());
  app.use(
    cors({
      origin: env.clientOrigin,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/v1/health', (req, res) => {
    res.json({
      success: true,
      data: {
        status: 'ok',
        app: brand.name,
      },
    });
  });

  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/users', userRoutes);
  app.use('/api/v1/kiln', kilnRoutes);
  app.use('/api/v1/audit-logs', auditRoutes);
  app.use('/api/v1/labour', labourRoutes);
  app.use('/api/v1/advances', advanceRoutes);
  app.use('/api/v1/labour-payments', labourPaymentRoutes);

  app.use((req, res) => {
    res.status(404).json({
      success: false,
      error: {
        code: 'NOT_FOUND',
        message: 'Route not found',
      },
    });
  });

  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
