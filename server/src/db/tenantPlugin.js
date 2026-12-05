const mongoose = require('mongoose');

class TenantScopeError extends Error {
  constructor(message) {
    super(message);
    this.name = 'TenantScopeError';
    this.statusCode = 500;
  }
}

function hasValidKilnId(value) {
  if (!value) return false;
  if (value instanceof mongoose.Types.ObjectId) return true;
  if (typeof value === 'string' && mongoose.Types.ObjectId.isValid(value)) return true;
  if (typeof value === 'object' && value.$eq && hasValidKilnId(value.$eq)) return true;
  return false;
}

function tenantPlugin(schema) {
  if (!schema.path('kilnId')) {
    schema.add({
      kilnId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Kiln',
        required: true,
        index: true,
      },
    });
  }

  function requireKilnIdInQuery(next) {
    const options = this.getOptions ? this.getOptions() : {};
    if (options.skipTenantCheck) {
      return next();
    }
    const filter = this.getFilter();
    if (!hasValidKilnId(filter.kilnId)) {
      const modelName = this.model ? this.model.modelName : 'TenantModel';
      return next(
        new TenantScopeError(`Tenant scope violation: query on ${modelName} requires a valid kilnId`)
      );
    }
    return next();
  }

  schema.pre('find', requireKilnIdInQuery);
  schema.pre('findOne', requireKilnIdInQuery);
  schema.pre('countDocuments', requireKilnIdInQuery);
  schema.pre('findOneAndUpdate', requireKilnIdInQuery);
  schema.pre('updateOne', requireKilnIdInQuery);
  schema.pre('updateMany', requireKilnIdInQuery);

  schema.pre('aggregate', function (next) {
    if (this.options && this.options.skipTenantCheck) {
      return next();
    }
    const pipeline = this.pipeline();
    let hasLeadingKilnMatch = false;
    for (const stage of pipeline) {
      if (!stage.$match) {
        break;
      }
      if (hasValidKilnId(stage.$match.kilnId)) {
        hasLeadingKilnMatch = true;
        break;
      }
    }
    if (!hasLeadingKilnMatch) {
      const modelName = this._model ? this._model.modelName : 'TenantModel';
      return next(
        new TenantScopeError(
          `Tenant scope violation: aggregate on ${modelName} must start with a $match containing kilnId`
        )
      );
    }
    return next();
  });
}

module.exports = { tenantPlugin, TenantScopeError };
