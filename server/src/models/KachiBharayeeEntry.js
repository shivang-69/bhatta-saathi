const mongoose = require('mongoose');
const softDeletePlugin = require('../db/softDeletePlugin');
const { tenantPlugin } = require('../db/tenantPlugin');

const kachiBharayeeEntrySchema = new mongoose.Schema(
  {
    entryDate: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    labourId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Labour',
      required: true,
      index: true,
    },
    agentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Labour',
      default: null,
      index: true,
    },
    gherId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Gher',
      required: true,
      index: true,
    },
    productItemId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ProductItem',
      required: true,
      index: true,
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
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'ratePerThousandPaise must be a non-negative integer',
      },
    },
    wagePaise: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'wagePaise must be a non-negative integer',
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

kachiBharayeeEntrySchema.plugin(softDeletePlugin);
kachiBharayeeEntrySchema.plugin(tenantPlugin);

kachiBharayeeEntrySchema.index(
  { kilnId: 1, clientRequestId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      clientRequestId: { $type: 'string' },
      isDeleted: false,
    },
  }
);
kachiBharayeeEntrySchema.index({ kilnId: 1, entryDate: 1, labourId: 1 });
kachiBharayeeEntrySchema.index({ kilnId: 1, entryDate: 1, gherId: 1, productItemId: 1 });

const KachiBharayeeEntry = mongoose.model('KachiBharayeeEntry', kachiBharayeeEntrySchema);

module.exports = { KachiBharayeeEntry };
