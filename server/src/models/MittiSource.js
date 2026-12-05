const mongoose = require('mongoose');
const softDeletePlugin = require('../db/softDeletePlugin');
const { tenantPlugin } = require('../db/tenantPlugin');

const mittiSourceSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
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

mittiSourceSchema.plugin(softDeletePlugin);
mittiSourceSchema.plugin(tenantPlugin);

mittiSourceSchema.index({ kilnId: 1, isActive: 1 });

const MittiSource = mongoose.model('MittiSource', mittiSourceSchema);

module.exports = { MittiSource };
