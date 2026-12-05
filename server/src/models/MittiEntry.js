const mongoose = require('mongoose');
const softDeletePlugin = require('../db/softDeletePlugin');
const { tenantPlugin } = require('../db/tenantPlugin');

const MATERIAL_TYPES = ['mitti', 'sand', 'other'];
const MITTI_UNITS = ['trolley', 'truck', 'tonne', 'other'];

const mittiEntrySchema = new mongoose.Schema(
  {
    entryDate: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    mittiSourceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MittiSource',
      required: true,
      index: true,
    },
    materialType: {
      type: String,
      enum: MATERIAL_TYPES,
      required: true,
      default: 'mitti',
    },
    // Stored in milli-units (1 unit = 1000) so up to 3 decimals are exact integers
    quantityMilli: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: 'quantityMilli must be a positive integer',
      },
    },
    unit: {
      type: String,
      enum: MITTI_UNITS,
      required: true,
      default: 'trolley',
    },
    costPaise: {
      type: Number,
      default: null,
      min: 0,
      validate: {
        validator: (v) => v === null || v === undefined || Number.isInteger(v),
        message: 'costPaise must be a non-negative integer',
      },
    },
    note: {
      type: String,
      trim: true,
      maxlength: 300,
      default: '',
    },
    clientRequestId: {
      type: String,
      trim: true,
      default: undefined,
    },
    clientRequestHash: {
      type: String,
      default: undefined,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  { timestamps: true }
);

mittiEntrySchema.plugin(softDeletePlugin);
mittiEntrySchema.plugin(tenantPlugin);

mittiEntrySchema.index(
  { kilnId: 1, clientRequestId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      clientRequestId: { $type: 'string' },
      isDeleted: false,
    },
  }
);
mittiEntrySchema.index({ kilnId: 1, entryDate: 1, mittiSourceId: 1 });

const MittiEntry = mongoose.model('MittiEntry', mittiEntrySchema);

module.exports = { MittiEntry, MATERIAL_TYPES, MITTI_UNITS };
