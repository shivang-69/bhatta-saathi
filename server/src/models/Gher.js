const mongoose = require('mongoose');
const softDeletePlugin = require('../db/softDeletePlugin');
const { tenantPlugin } = require('../db/tenantPlugin');

const gherSchema = new mongoose.Schema(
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

gherSchema.plugin(softDeletePlugin);
gherSchema.plugin(tenantPlugin);

gherSchema.index({ kilnId: 1, isActive: 1 });

const Gher = mongoose.model('Gher', gherSchema);

module.exports = { Gher };
