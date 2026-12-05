const AppError = require('../utils/AppError');

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.role || !allowedRoles.includes(req.role)) {
      return next(new AppError('Insufficient permissions for this action', 403, 'FORBIDDEN_ROLE'));
    }
    return next();
  };
}

module.exports = { requireRole };
