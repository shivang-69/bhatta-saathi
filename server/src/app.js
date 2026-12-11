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
const productItemRoutes = require('./routes/productItem.routes');
const patherLocationRoutes = require('./routes/patherLocation.routes');
const patherEntryRoutes = require('./routes/patherEntry.routes');
const patherReportRoutes = require('./routes/patherReport.routes');
const mittiSourceRoutes = require('./routes/mittiSource.routes');
const gherRoutes = require('./routes/gher.routes');
const mittiEntryRoutes = require('./routes/mittiEntry.routes');
const kachiBharayeeRoutes = require('./routes/kachiBharayee.routes');
const kachiMittiReportRoutes = require('./routes/kachiMittiReport.routes');
const chakkaRoutes = require('./routes/chakka.routes');
const nikashiRoutes = require('./routes/nikashi.routes');
const kharabaRoutes = require('./routes/kharaba.routes');
const nikashiKharabaReportRoutes = require('./routes/nikashiKharabaReport.routes');
const fuelTypeRoutes = require('./routes/fuelType.routes');
const jalayeeRoutes = require('./routes/jalayee.routes');
const jalayeeReportRoutes = require('./routes/jalayeeReport.routes');
const stockRoutes = require('./routes/stock.routes');
const exportBackupRoutes = require('./routes/exportBackup.routes');
const partyRoutes = require('./routes/party.routes');
const saleRoutes = require('./routes/sale.routes');
const partyPaymentRoutes = require('./routes/partyPayment.routes');
const saleReportRoutes = require('./routes/saleReport.routes');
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
  app.use('/api/v1/product-items', productItemRoutes);
  app.use('/api/v1/pather-locations', patherLocationRoutes);
  app.use('/api/v1/pather-entries', patherEntryRoutes);
  app.use('/api/v1/reports/pather', patherReportRoutes);
  app.use('/api/v1/mitti-sources', mittiSourceRoutes);
  app.use('/api/v1/ghers', gherRoutes);
  app.use('/api/v1/mitti-entries', mittiEntryRoutes);
  app.use('/api/v1/kachi-bharayee', kachiBharayeeRoutes);
  app.use('/api/v1/reports', kachiMittiReportRoutes);
  app.use('/api/v1/chakkas', chakkaRoutes);
  app.use('/api/v1/nikashi', nikashiRoutes);
  app.use('/api/v1/kharaba', kharabaRoutes);
  app.use('/api/v1/reports', nikashiKharabaReportRoutes);
  app.use('/api/v1/fuel-types', fuelTypeRoutes);
  app.use('/api/v1/jalayee', jalayeeRoutes);
  app.use('/api/v1/reports/jalayee', jalayeeReportRoutes);
  app.use('/api/v1/stock', stockRoutes);
  app.use('/api/v1/parties', partyRoutes);
  app.use('/api/v1/sales', saleRoutes);
  app.use('/api/v1/party-payments', partyPaymentRoutes);
  app.use('/api/v1/reports', saleReportRoutes);
  app.use('/api/v1', exportBackupRoutes);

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
