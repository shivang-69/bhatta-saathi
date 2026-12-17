const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const mongoose = require('mongoose');
const AppError = require('./utils/AppError');
const { getEnv } = require('./config/env');
const { errorHandler } = require('./middleware/errorHandler');
const { requestLogger } = require('./middleware/requestLogger');
const { healthRateLimiter } = require('./middleware/rateLimit');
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
const rawMaterialRoutes = require('./routes/rawMaterial.routes');
const rawStockRoutes = require('./routes/rawStock.routes');
const purchaseRoutes = require('./routes/purchase.routes');
const brand = require('../../shared/brand.json');

function createApp({ isDbReady = () => mongoose.connection.readyState === 1 } = {}) {
  const app = express();
  const env = getEnv();

  app.set('trust proxy', env.trustProxy);
  app.use(requestLogger);

  if (env.nodeEnv === 'production') {
    app.use((req, res, next) => {
      if (req.path === '/healthz' || req.path === '/readyz') {
        return next();
      }
      const proto = req.headers['x-forwarded-proto'];
      if (proto && String(proto).split(',')[0].trim().toLowerCase() !== 'https') {
        if (req.method === 'GET' || req.method === 'HEAD') {
          return res.redirect(308, `https://${req.headers.host}${req.originalUrl}`);
        }
        return res.status(403).json({
          success: false,
          error: {
            code: 'HTTPS_REQUIRED',
            message: 'HTTPS is required in production',
          },
        });
      }
      return next();
    });
  }

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          fontSrc: ["'self'", 'data:'],
          imgSrc: ["'self'", 'data:', 'blob:'],
          connectSrc: ["'self'", ...env.clientOrigins],
          workerSrc: ["'self'"],
          manifestSrc: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
        },
      },
      hsts:
        env.nodeEnv === 'production'
          ? { maxAge: 300, includeSubDomains: false, preload: false }
          : false,
    })
  );

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || env.clientOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new AppError('Origin not allowed by CORS', 403, 'CORS_FORBIDDEN'));
      },
      credentials: true,
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Kiln-Id', 'X-CSRF-Token'],
      exposedHeaders: ['Content-Disposition'],
    })
  );

  app.use(cookieParser());
  app.use(express.json({ limit: env.maxBodySize }));

  app.get('/healthz', healthRateLimiter, (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.status(200).json({ status: 'ok' });
  });

  app.get('/readyz', healthRateLimiter, (req, res) => {
    res.set('Cache-Control', 'no-store');
    const ready = isDbReady();
    if (!ready) {
      return res.status(503).json({ status: 'not ok' });
    }
    return res.status(200).json({ status: 'ok' });
  });

  app.get('/api/v1/config/public', healthRateLimiter, (req, res) => {
    res.set('Cache-Control', 'no-store');
    return res.json({
      success: true,
      data: {
        registrationMode: getEnv().registrationMode,
      },
    });
  });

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
  app.use('/api/v1/raw-materials', rawMaterialRoutes);
  app.use('/api/v1/raw-stock', rawStockRoutes);
  app.use('/api/v1/purchases', purchaseRoutes);
  app.use('/api/v1', exportBackupRoutes);

  if (env.serveClient) {
    const clientDistDir = path.resolve(__dirname, '../../client/dist');
    app.use(
      '/assets',
      express.static(path.join(clientDistDir, 'assets'), {
        maxAge: '1y',
        immutable: true,
      })
    );
    app.use(
      express.static(clientDistDir, {
        index: false,
        setHeaders: (res, filePath) => {
          const base = path.basename(filePath);
          if (
            base === 'index.html' ||
            base === 'sw.js' ||
            base === 'manifest.webmanifest' ||
            /^workbox-.*\.js$/.test(base)
          ) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          }
        },
      })
    );
    app.get('*', (req, res, next) => {
      if (
        req.path.startsWith('/api') ||
        req.path === '/healthz' ||
        req.path === '/readyz'
      ) {
        return next();
      }
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      return res.sendFile(path.join(clientDistDir, 'index.html'));
    });
  }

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
