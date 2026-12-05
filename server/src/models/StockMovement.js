const mongoose = require('mongoose');
const softDeletePlugin = require('../db/softDeletePlugin');
const { tenantPlugin } = require('../db/tenantPlugin');

const STOCK_TYPES = ['kacha', 'pakka'];
const MOVEMENT_TYPES = ['production', 'adjustment', 'opening', 'sale'];
const REF_TYPES = [
  'pather_entry',
  'kachi_bharayee_entry',
  'nikashi_entry',
  'kharaba_entry',
  'sale_line',
];

const stockMovementSchema = new mongoose.Schema(
  {
    entryDate: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    stockType: {
      type: String,
      enum: STOCK_TYPES,
      required: true,
    },
    productItemId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ProductItem',
      required: true,
    },
    chakkaId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Chakka',
      default: null,
      validate: {
        validator(val) {
          if (this.stockType === 'kacha' && val !== null && val !== undefined) {
            return false;
          }
          return true;
        },
        message: 'chakkaId is only allowed for pakka stock movements',
      },
    },
    quantity: {
      type: Number,
      required: true,
      validate: {
        validator(val) {
          return Number.isInteger(val) && val !== 0;
        },
        message: 'quantity must be a non-zero integer',
      },
    },
    movementType: {
      type: String,
      enum: MOVEMENT_TYPES,
      required: true,
    },
    refType: {
      type: String,
      enum: [...REF_TYPES, null],
      default: null,
    },
    refId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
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

stockMovementSchema.plugin(softDeletePlugin);
stockMovementSchema.plugin(tenantPlugin);

stockMovementSchema.index({
  kilnId: 1,
  stockType: 1,
  productItemId: 1,
  chakkaId: 1,
  entryDate: 1,
});

stockMovementSchema.index(
  { kilnId: 1, clientRequestId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      clientRequestId: { $type: 'string' },
      isDeleted: false,
    },
  }
);

stockMovementSchema.index(
  { kilnId: 1, refType: 1, refId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      refType: { $type: 'string' },
      isDeleted: false,
    },
  }
);

const StockMovement = mongoose.model('StockMovement', stockMovementSchema);

module.exports = { StockMovement, STOCK_TYPES, MOVEMENT_TYPES, REF_TYPES };
