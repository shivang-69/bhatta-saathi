const mongoose = require('mongoose');
const softDeletePlugin = require('../db/softDeletePlugin');
const { tenantPlugin } = require('../db/tenantPlugin');

const patherLocationSchema = new mongoose.Schema(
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

patherLocationSchema.plugin(softDeletePlugin);
patherLocationSchema.plugin(tenantPlugin);

patherLocationSchema.index({ kilnId: 1, isActive: 1 });

const PatherLocation = mongoose.model('PatherLocation', patherLocationSchema);

module.exports = { PatherLocation };
