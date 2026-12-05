const mongoose = require('mongoose');
const softDeletePlugin = require('../db/softDeletePlugin');
const { tenantPlugin } = require('../db/tenantPlugin');

const saleLineSchema = new mongoose.Schema({
  productItemId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'ProductItem',
    required: true,
  },
  chakkaId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Chakka',
    default: null,
  },
  quantity: {
    type: Number,
    required: true,
    min: 1,
    validate: {
      validator: Number.isInteger,
      message: 'quantity must be a positive integer',
    },
  },
  ratePerThousandPaise: {
    type: Number,
    required: true,
    min: 1,
    validate: {
      validator: Number.isInteger,
      message: 'ratePerThousandPaise must be a positive integer',
    },
  },
  lineAmountPaise: {
    type: Number,
    required: true,
    min: 0,
    validate: {
      validator: Number.isInteger,
      message: 'lineAmountPaise must be a non-negative integer',
    },
  },
});

const saleSchema = new mongoose.Schema(
  {
    entryDate: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    partyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Party',
      required: true,
      index: true,
    },
    vehicleNo: {
      type: String,
      trim: true,
      maxlength: 40,
      default: '',
    },
    note: {
      type: String,
      trim: true,
      maxlength: 300,
      default: '',
    },
    lines: {
      type: [saleLineSchema],
      validate: {
        validator(arr) {
          return Array.isArray(arr) && arr.length > 0;
        },
        message: 'Sale must have at least one line',
      },
    },
    discountPaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'discountPaise must be a non-negative integer',
      },
    },
    totalPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'totalPaise must be a non-negative integer',
      },
    },
    receivedNowPaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'receivedNowPaise must be a non-negative integer',
      },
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

saleSchema.plugin(softDeletePlugin);
saleSchema.plugin(tenantPlugin);

saleSchema.index({ kilnId: 1, entryDate: 1, partyId: 1 });
saleSchema.index(
  { kilnId: 1, clientRequestId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      clientRequestId: { $type: 'string' },
      isDeleted: false,
    },
  }
);

const Sale = mongoose.model('Sale', saleSchema);

module.exports = { Sale };
