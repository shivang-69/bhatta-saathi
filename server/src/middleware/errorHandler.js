const AppError = require('../utils/AppError');
const { logJson } = require('./requestLogger');

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
    });
  }

  if (err.type === 'entity.too.large') {
    return res.status(413).json({
      success: false,
      error: {
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Request body too large',
      },
    });
  }

  if (err.name === 'TenantScopeError') {
    return res.status(500).json({
      success: false,
      error: {
        code: 'TENANT_SCOPE_ERROR',
        message: err.message,
      },
    });
  }

  if (err.code === 11000) {
    const fields = Object.keys(err.keyPattern || {});
    return res.status(409).json({
      success: false,
      error: {
        code: 'DUPLICATE_KEY',
        message: `Duplicate value for ${fields.join(', ') || 'unique field'}`,
      },
    });
  }

  if (err.name === 'ValidationError') {
    return res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: err.message,
      },
    });
  }

  const isProd = process.env.NODE_ENV === 'production';
  logJson('error', {
    requestId: req?.id,
    code: err?.code || 'INTERNAL_ERROR',
    message: err?.message || 'Internal server error',
  });
  return res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: isProd ? 'Internal server error' : err.message || 'Internal server error',
    },
  });
}

module.exports = { errorHandler };
