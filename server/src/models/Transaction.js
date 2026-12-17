const mongoose = require('mongoose');
const softDeletePlugin = require('../db/softDeletePlugin');
const { tenantPlugin } = require('../db/tenantPlugin');

const ACCOUNT_TYPES = ['labour', 'party'];
const LEDGER_ROLES = ['customer', 'supplier'];
const REF_TYPES = [
  'advance',
  'wage_payment',
  'advance_return',
  'settlement',
  'pather_entry',
  'kachi_bharayee_entry',
  'nikashi_entry',
  'sale',
  'party_payment',
  'purchase',
  'purchase_reversal',
];

const transactionSchema = new mongoose.Schema(
  {
    entryDate: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    accountType: {
      type: String,
      enum: ACCOUNT_TYPES,
      required: true,
    },
    ledgerRole: {
      type: String,
      enum: [...LEDGER_ROLES, null],
      default: null,
    },
    accountId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    debitPaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'debitPaise must be an integer',
      },
    },
    creditPaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'creditPaise must be an integer',
      },
    },
    refType: {
      type: String,
      enum: REF_TYPES,
      required: true,
    },
    refId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    narration: {
      type: String,
      trim: true,
      maxlength: 300,
      default: '',
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  { timestamps: true }
);

transactionSchema.plugin(softDeletePlugin);
transactionSchema.plugin(tenantPlugin);

transactionSchema.index({ kilnId: 1, accountType: 1, accountId: 1, ledgerRole: 1, entryDate: 1, createdAt: 1, _id: 1 });
transactionSchema.index({ kilnId: 1, refType: 1, refId: 1 });

const Transaction = mongoose.model('Transaction', transactionSchema);

module.exports = { Transaction, ACCOUNT_TYPES, LEDGER_ROLES, REF_TYPES };
