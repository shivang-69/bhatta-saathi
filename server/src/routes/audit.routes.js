const express = require('express');
const { AuditLog } = require('../models/AuditLog');
const { authenticate } = require('../middleware/auth');
const { scopeToKiln } = require('../middleware/tenantScope');
const { requireRole } = require('../middleware/roles');

const router = express.Router();

router.use(authenticate, scopeToKiln, requireRole('owner', 'accountant'));

router.get('/', async (req, res, next) => {
  try {
    const logs = await AuditLog.find({ kilnId: req.kilnId })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    return res.json({
      success: true,
      data: { logs },
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
