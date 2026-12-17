const mongoose = require('mongoose');
const softDeletePlugin = require('../db/softDeletePlugin');
const { tenantPlugin } = require('../db/tenantPlugin');
const { RAW_MATERIAL_UNITS } = require('../utils/unitConversion');

const RAW_MOVEMENT_TYPES = [
  'opening',
  'purchase',
  'production_consumption',
  'fuel_consumption',
  'supplier_return',
  'adjustment',
  'reversal',
];

const RAW_REF_TYPES = [
  'purchase_line',
  'jalayee_entry',
  'jalayee_reversal',
  'purchase_reversal',
  'manual',
];

const rawMaterialMovementSchema = new mongoose.Schema(
  {
    entryDate: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    rawMaterialId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'RawMaterial',
      required: true,
      index: true,
    },
    movementType: {
      type: String,
      enum: RAW_MOVEMENT_TYPES,
      required: true,
    },
    // Signed non-zero integer in material's canonical baseUnit milli-units (1 unit = 1000)
    quantityMilli: {
      type: Number,
      required: true,
      validate: {
        validator(val) {
          return Number.isInteger(val) && val !== 0;
        },
        message: 'quantityMilli must be a non-zero integer',
      },
    },
    originalQuantityMilli: {
      type: Number,
      required: true,
      validate: {
        validator(val) {
          return Number.isInteger(val) && val !== 0;
        },
        message: 'originalQuantityMilli must be a non-zero integer',
      },
    },
    originalUnit: {
      type: String,
      enum: RAW_MATERIAL_UNITS,
      required: true,
    },
    gherId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Gher',
      default: null,
    },
    refType: {
      type: String,
      enum: [...RAW_REF_TYPES, null],
      default: null,
    },
    refId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    refRevision: {
      type: Number,
      default: 0,
      validate: {
        validator: Number.isInteger,
        message: 'refRevision must be an integer',
      },
    },
    reason: {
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

rawMaterialMovementSchema.plugin(softDeletePlugin);
rawMaterialMovementSchema.plugin(tenantPlugin);

rawMaterialMovementSchema.index({
  kilnId: 1,
  rawMaterialId: 1,
  entryDate: 1,
  createdAt: 1,
  _id: 1,
});

rawMaterialMovementSchema.index(
  { kilnId: 1, clientRequestId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      clientRequestId: { $type: 'string' },
      isDeleted: false,
    },
  }
);

rawMaterialMovementSchema.index(
  { kilnId: 1, refType: 1, refId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      refType: { $in: ['purchase_line', 'purchase_reversal'] },
      refId: { $type: 'objectId' },
      isDeleted: false,
    },
  }
);

rawMaterialMovementSchema.index(
  { kilnId: 1, refType: 1, refId: 1, refRevision: 1 },
  {
    unique: true,
    partialFilterExpression: {
      refType: { $in: ['jalayee_entry', 'jalayee_reversal'] },
      refId: { $type: 'objectId' },
      isDeleted: false,
    },
  }
);

const RawMaterialMovement = mongoose.model('RawMaterialMovement', rawMaterialMovementSchema);

module.exports = {
  RawMaterialMovement,
  RAW_MOVEMENT_TYPES,
  RAW_REF_TYPES,
};
