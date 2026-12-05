const mongoose = require('mongoose');
const softDeletePlugin = require('../db/softDeletePlugin');
const { tenantPlugin } = require('../db/tenantPlugin');

const LABOUR_TYPES = [
  'pathera',
  'jamadar',
  'kachi_bharayee',
  'jalayee',
  'nikashi',
  'other',
];

const WAGE_TYPES = ['per_thousand', 'daily', 'monthly'];

const labourSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    mobile: {
      type: String,
      trim: true,
      default: '',
    },
    village: {
      type: String,
      trim: true,
      maxlength: 120,
      default: '',
    },
    labourType: {
      type: String,
      enum: LABOUR_TYPES,
      required: true,
    },
    wageType: {
      type: String,
      enum: WAGE_TYPES,
      default: 'per_thousand',
      required: true,
    },
    defaultRatePaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'defaultRatePaise must be an integer',
      },
    },
    agentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Labour',
      default: null,
    },
    isDefaulter: {
      type: Boolean,
      default: false,
    },
    defaulterNote: {
      type: String,
      trim: true,
      maxlength: 300,
      default: '',
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    openingBalancePaise: {
      type: Number,
      default: 0,
      validate: {
        validator: Number.isInteger,
        message: 'openingBalancePaise must be an integer',
      },
    },
    lastSettledAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

labourSchema.plugin(softDeletePlugin);
labourSchema.plugin(tenantPlugin);

labourSchema.index({ kilnId: 1, labourType: 1, isActive: 1 });
labourSchema.index({ kilnId: 1, agentId: 1 });

const Labour = mongoose.model('Labour', labourSchema);

module.exports = { Labour, LABOUR_TYPES, WAGE_TYPES };
