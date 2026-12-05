const mongoose = require('mongoose');
const softDeletePlugin = require('../db/softDeletePlugin');
const { tenantPlugin } = require('../db/tenantPlugin');

const chakkaSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    note: {
      type: String,
      trim: true,
      maxlength: 200,
      default: '',
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true }
);

chakkaSchema.plugin(softDeletePlugin);
chakkaSchema.plugin(tenantPlugin);

chakkaSchema.index({ kilnId: 1, isActive: 1 });

const Chakka = mongoose.model('Chakka', chakkaSchema);

module.exports = { Chakka };
