const mongoose = require('mongoose');
const softDeletePlugin = require('../db/softDeletePlugin');
const { tenantPlugin } = require('../db/tenantPlugin');
const { RAW_MATERIAL_UNITS } = require('../utils/unitConversion');
const { PAYMENT_MODES } = require('./PartyPayment');

const PURCHASE_STATUSES = ['posted', 'reversed'];

const purchaseLineSchema = new mongoose.Schema({
  rawMaterialId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'RawMaterial',
    required: true,
  },
  originalQuantityMilli: {
    type: Number,
    required: true,
    min: 1,
    validate: {
      validator: Number.isInteger,
      message: 'originalQuantityMilli must be a positive integer',
    },
  },
  originalUnit: {
    type: String,
    enum: RAW_MATERIAL_UNITS,
    required: true,
  },
  baseQuantityMilli: {
    type: Number,
    required: true,
    min: 1,
    validate: {
      validator: Number.isInteger,
      message: 'baseQuantityMilli must be a positive integer',
    },
  },
  baseUnit: {
    type: String,
    enum: RAW_MATERIAL_UNITS,
    required: true,
  },
  ratePerUnitPaise: {
    type: Number,
    required: true,
    min: 1,
    validate: {
      validator: Number.isInteger,
      message: 'ratePerUnitPaise must be a positive integer',
    },
  },
  lineTotalPaise: {
    type: Number,
    required: true,
    min: 1,
    validate: {
      validator: Number.isInteger,
      message: 'lineTotalPaise must be a positive integer',
    },
  },
});

const purchaseSchema = new mongoose.Schema(
  {
    entryDate: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    supplierId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Party',
      required: true,
      index: true,
    },
    billNumber: {
      type: String,
      trim: true,
      maxlength: 60,
      default: '',
    },
    lines: {
      type: [purchaseLineSchema],
      validate: {
        validator(arr) {
          return Array.isArray(arr) && arr.length > 0;
        },
        message: 'Purchase must have at least one line',
      },
    },
    otherChargesPaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'otherChargesPaise must be a non-negative integer',
      },
    },
    totalPaise: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: 'totalPaise must be a positive integer',
      },
    },
    paidNowPaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'paidNowPaise must be a non-negative integer',
      },
    },
    paymentMode: {
      type: String,
      enum: PAYMENT_MODES,
      default: 'cash',
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 300,
      default: '',
    },
    status: {
      type: String,
      enum: PURCHASE_STATUSES,
      default: 'posted',
      index: true,
    },
    reversedAt: {
      type: Date,
      default: null,
    },
    reversedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    reversalReason: {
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

purchaseSchema.plugin(softDeletePlugin);
purchaseSchema.plugin(tenantPlugin);

purchaseSchema.index({ kilnId: 1, entryDate: -1, createdAt: -1, _id: -1 });
purchaseSchema.index({ kilnId: 1, supplierId: 1, entryDate: -1 });
purchaseSchema.index(
  { kilnId: 1, clientRequestId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      clientRequestId: { $type: 'string' },
      isDeleted: false,
    },
  }
);

const Purchase = mongoose.model('Purchase', purchaseSchema);

module.exports = { Purchase, PURCHASE_STATUSES };
