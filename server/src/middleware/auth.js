const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const { verifyAccessToken } = require('../services/token.service');
const { User } = require('../models/User');
const { Membership } = require('../models/Membership');

async function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      throw new AppError('Authentication required', 401, 'UNAUTHORIZED');
    }
    const token = authHeader.slice(7).trim();
    if (!token) {
      throw new AppError('Authentication required', 401, 'UNAUTHORIZED');
    }

    let payload;
    try {
      payload = verifyAccessToken(token);
    } catch {
      throw new AppError('Invalid or expired access token', 401, 'INVALID_TOKEN');
    }

    if (payload.type !== 'access' || !payload.sub) {
      throw new AppError('Invalid token type', 401, 'INVALID_TOKEN');
    }

    const user = await User.findById(payload.sub);
    if (!user) {
      throw new AppError('User not found', 401, 'UNAUTHORIZED');
    }

    const requestedKilnId = req.headers['x-kiln-id'] || payload.kilnId;
    if (!requestedKilnId || !mongoose.Types.ObjectId.isValid(requestedKilnId)) {
      throw new AppError('Active kiln selection required', 403, 'NO_ACTIVE_KILN');
    }

    const membership = await Membership.findOne({
      userId: user._id,
      kilnId: requestedKilnId,
      isActive: true,
    });

    if (!membership) {
      throw new AppError('No active membership for this kiln', 403, 'FORBIDDEN_KILN');
    }

    req.user = user;
    req.membership = membership;
    req.kilnId = membership.kilnId;
    req.role = membership.role;

    if (user.mustChangePin) {
      const normalizedPath = `${req.baseUrl || ''}${req.path || ''}`.replace(/\/+$/, '');
      const isAllowed =
        (req.method === 'POST' && normalizedPath === '/api/v1/auth/change-pin') ||
        (req.method === 'GET' && normalizedPath === '/api/v1/auth/me') ||
        (req.method === 'POST' && normalizedPath === '/api/v1/auth/logout') ||
        (req.method === 'POST' && normalizedPath === '/api/v1/auth/refresh');
      if (!isAllowed) {
        throw new AppError('You must change your PIN before continuing', 403, 'MUST_CHANGE_PIN');
      }
    }

    return next();
  } catch (err) {
    return next(err);
  }
}

module.exports = { authenticate };
