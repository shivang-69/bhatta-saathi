const mongoose = require('mongoose');
const softDeletePlugin = require('../db/softDeletePlugin');
const { tenantPlugin } = require('../db/tenantPlugin');

const PARTY_PAYMENT_TYPES = ['receipt', 'refund', 'supplier_payment', 'supplier_refund'];
const PAYMENT_MODES = ['cash', 'upi', 'bank', 'other'];

const partyPaymentSchema = new mongoose.Schema(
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
    type: {
      type: String,
      enum: PARTY_PAYMENT_TYPES,
      required: true,
    },
    ledgerRole: {
      type: String,
      enum: ['customer', 'supplier'],
      default: 'customer',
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
    mode: {
      type: String,
      enum: PAYMENT_MODES,
      default: 'cash',
    },
    saleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Sale',
      default: null,
      index: true,
    },
    purchaseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Purchase',
      default: null,
      index: true,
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

partyPaymentSchema.plugin(softDeletePlugin);
partyPaymentSchema.plugin(tenantPlugin);

partyPaymentSchema.index({ kilnId: 1, partyId: 1, entryDate: 1 });
partyPaymentSchema.index(
  { kilnId: 1, clientRequestId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      clientRequestId: { $type: 'string' },
      isDeleted: false,
    },
  }
);

const PartyPayment = mongoose.model('PartyPayment', partyPaymentSchema);

module.exports = { PartyPayment, PARTY_PAYMENT_TYPES, PAYMENT_MODES };
