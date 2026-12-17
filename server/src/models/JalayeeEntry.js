const mongoose = require('mongoose');
const softDeletePlugin = require('../db/softDeletePlugin');
const { tenantPlugin } = require('../db/tenantPlugin');
const { FUEL_UNITS } = require('./FuelType');

const JALAYEE_STAGES = ['started', 'ongoing', 'completed'];

const jalayeeEntrySchema = new mongoose.Schema(
  {
    entryDate: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    gherId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Gher',
      required: true,
      index: true,
    },
    labourId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Labour',
      default: null,
      index: true,
    },
    fuelTypeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'FuelType',
      required: true,
      index: true,
    },
    fuelQuantityMilli: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: 'fuelQuantityMilli must be a positive integer',
      },
    },
    fuelUnit: {
      type: String,
      enum: FUEL_UNITS,
      required: true,
    },
    fuelCostPaise: {
      type: Number,
      default: null,
      min: 0,
      validate: {
        validator: (v) => v === null || v === undefined || Number.isInteger(v),
        message: 'fuelCostPaise must be a non-negative integer',
      },
    },
    stage: {
      type: String,
      enum: JALAYEE_STAGES,
      required: true,
      default: 'ongoing',
    },
    note: {
      type: String,
      trim: true,
      maxlength: 300,
      default: '',
    },
    stockManaged: {
      type: Boolean,
      default: false,
    },
    rawMaterialId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'RawMaterial',
      default: null,
    },
    stockRevision: {
      type: Number,
      default: 0,
      validate: {
        validator: Number.isInteger,
        message: 'stockRevision must be an integer',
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

jalayeeEntrySchema.plugin(softDeletePlugin);
jalayeeEntrySchema.plugin(tenantPlugin);

jalayeeEntrySchema.index(
  { kilnId: 1, clientRequestId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      clientRequestId: { $type: 'string' },
      isDeleted: false,
    },
  }
);
jalayeeEntrySchema.index({ kilnId: 1, entryDate: 1, gherId: 1, fuelTypeId: 1 });

const JalayeeEntry = mongoose.model('JalayeeEntry', jalayeeEntrySchema);

module.exports = { JalayeeEntry, JALAYEE_STAGES };
