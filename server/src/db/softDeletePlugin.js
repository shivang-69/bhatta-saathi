const mongoose = require('mongoose');

function softDeletePlugin(schema) {
  schema.add({
    isDeleted: {
      type: Boolean,
      default: false,
      index: true,
    },
    deletedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    deletedAt: {
      type: Date,
      default: null,
    },
  });

  function applyNotDeletedFilter(next) {
    const options = this.getOptions ? this.getOptions() : {};
    if (options.includeDeleted) {
      return next();
    }
    const filter = this.getFilter();
    if (filter.isDeleted === undefined) {
      this.where({ isDeleted: false });
    }
    return next();
  }

  schema.pre('find', applyNotDeletedFilter);
  schema.pre('findOne', applyNotDeletedFilter);
  schema.pre('countDocuments', applyNotDeletedFilter);
  schema.pre('findOneAndUpdate', applyNotDeletedFilter);
  schema.pre('updateOne', applyNotDeletedFilter);
  schema.pre('updateMany', applyNotDeletedFilter);

  schema.pre('aggregate', function (next) {
    if (this.options && this.options.includeDeleted) {
      return next();
    }
    const pipeline = this.pipeline();
    const firstStage = pipeline[0];
    if (firstStage && firstStage.$match && firstStage.$match.isDeleted !== undefined) {
      return next();
    }
    pipeline.unshift({ $match: { isDeleted: false } });
    return next();
  });

  schema.methods.softDelete = async function (actorId) {
    this.isDeleted = true;
    this.deletedBy = actorId || null;
    this.deletedAt = new Date();
    return this.save();
  };

  schema.statics.softDeleteOne = async function (filter, actorId) {
    return this.findOneAndUpdate(
      filter,
      {
        $set: {
          isDeleted: true,
          deletedBy: actorId || null,
          deletedAt: new Date(),
        },
      },
      { new: true }
    );
  };
}

module.exports = softDeletePlugin;
