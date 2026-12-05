const AppError = require('../utils/AppError');

function scopeToKiln(req, res, next) {
  if (!req.kilnId) {
    return next(new AppError('Kiln context is required', 403, 'NO_ACTIVE_KILN'));
  }

  // Never trust kilnId from client body or query
  if (req.body && typeof req.body === 'object' && 'kilnId' in req.body) {
    delete req.body.kilnId;
  }
  if (req.query && typeof req.query === 'object' && 'kilnId' in req.query) {
    delete req.query.kilnId;
  }

  return next();
}

module.exports = { scopeToKiln };
