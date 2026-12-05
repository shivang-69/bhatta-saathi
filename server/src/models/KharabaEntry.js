const mongoose = require('mongoose');
const softDeletePlugin = require('../db/softDeletePlugin');
const { tenantPlugin } = require('../db/tenantPlugin');

const KHARABA_STAGES = ['pather', 'kachi_bharayee', 'jalayee', 'nikashi', 'other'];
const KHARABA_REASONS = ['rain', 'broken', 'overburnt', 'underburnt', 'other'];

const kharabaEntrySchema = new mongoose.Schema(
  {
    entryDate: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    stage: {
      type: String,
      enum: KHARABA_STAGES,
      required: true,
    },
    reason: {
      type: String,
      enum: KHARABA_REASONS,
      required: true,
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
    gherId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Gher',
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

kharabaEntrySchema.plugin(softDeletePlugin);
kharabaEntrySchema.plugin(tenantPlugin);

kharabaEntrySchema.index(
  { kilnId: 1, clientRequestId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      clientRequestId: { $type: 'string' },
      isDeleted: false,
    },
  }
);
kharabaEntrySchema.index({ kilnId: 1, entryDate: 1, stage: 1, reason: 1 });

const KharabaEntry = mongoose.model('KharabaEntry', kharabaEntrySchema);

module.exports = { KharabaEntry, KHARABA_STAGES, KHARABA_REASONS };
