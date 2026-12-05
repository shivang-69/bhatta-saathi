const mongoose = require('mongoose');
const softDeletePlugin = require('../db/softDeletePlugin');
const { tenantPlugin } = require('../db/tenantPlugin');
const { PAYMENT_MODES } = require('./Advance');

const LABOUR_PAYMENT_TYPES = ['wage_payment', 'advance_return', 'settlement'];

const labourPaymentSchema = new mongoose.Schema(
  {
    labourId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Labour',
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: LABOUR_PAYMENT_TYPES,
      required: true,
      default: 'wage_payment',
    },
    amountPaise: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: 'amountPaise must be a positive integer',
      },
    },
    entryDate: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    mode: {
      type: String,
      enum: PAYMENT_MODES,
      default: 'cash',
      required: true,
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

labourPaymentSchema.plugin(softDeletePlugin);
labourPaymentSchema.plugin(tenantPlugin);

labourPaymentSchema.index(
  { kilnId: 1, clientRequestId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      clientRequestId: { $type: 'string' },
      isDeleted: false,
    },
  }
);
labourPaymentSchema.index({ kilnId: 1, labourId: 1, entryDate: 1 });

const LabourPayment = mongoose.model('LabourPayment', labourPaymentSchema);

module.exports = { LabourPayment, LABOUR_PAYMENT_TYPES };
