const mongoose = require('mongoose');
const softDeletePlugin = require('../db/softDeletePlugin');
const { tenantPlugin } = require('../db/tenantPlugin');
const { RAW_MATERIAL_UNITS, isWeightUnit } = require('../utils/unitConversion');

const RAW_MATERIAL_CATEGORIES = ['coal', 'wood', 'mitti', 'sand', 'other'];

const unitConversionRuleSchema = new mongoose.Schema(
  {
    fromUnit: {
      type: String,
      enum: RAW_MATERIAL_UNITS,
      required: true,
    },
    numerator: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: 'numerator must be a positive integer',
      },
    },
    denominator: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: 'denominator must be a positive integer',
      },
    },
  },
  { _id: false }
);

const rawMaterialSchema = new mongoose.Schema(
  {
    nameHi: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    nameEn: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    category: {
      type: String,
      enum: RAW_MATERIAL_CATEGORIES,
      required: true,
    },
    baseUnit: {
      type: String,
      enum: RAW_MATERIAL_UNITS,
      required: true,
      validate: {
        validator(val) {
          // Weight-based materials must use 'kg' as the canonical internal base unit
          return val === 'kg' || !isWeightUnit(val);
        },
        message: 'Weight-based materials must use kg as the canonical baseUnit',
      },
    },
    fuelTypeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'FuelType',
      default: null,
    },
    unitConversions: {
      type: [unitConversionRuleSchema],
      default: [],
      validate: {
        validator(rules) {
          if (!Array.isArray(rules)) return false;
          const seen = new Set();
          for (const r of rules) {
            if (r.fromUnit === this.baseUnit) return false;
            if (this.baseUnit === 'kg' && isWeightUnit(r.fromUnit)) return false;
            if (seen.has(r.fromUnit)) return false;
            seen.add(r.fromUnit);
          }
          return true;
        },
        message: 'unitConversions contains duplicate, self-referential, or built-in metric unit overrides',
      },
    },
    reorderLevelMilli: {
      type: Number,
      default: null,
      validate: {
        validator(val) {
          return val === null || val === undefined || (Number.isInteger(val) && val >= 0);
        },
        message: 'reorderLevelMilli must be null or a non-negative integer',
      },
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    stockRevision: {
      type: Number,
      default: 0,
      validate: {
        validator: Number.isInteger,
        message: 'stockRevision must be an integer',
      },
    },
  },
  { timestamps: true }
);

rawMaterialSchema.plugin(softDeletePlugin);
rawMaterialSchema.plugin(tenantPlugin);

rawMaterialSchema.index({ kilnId: 1, isActive: 1, category: 1 });
rawMaterialSchema.index(
  { kilnId: 1, fuelTypeId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      fuelTypeId: { $type: 'objectId' },
      isDeleted: false,
    },
  }
);

const RawMaterial = mongoose.model('RawMaterial', rawMaterialSchema);

module.exports = {
  RawMaterial,
  RAW_MATERIAL_CATEGORIES,
  RAW_MATERIAL_UNITS,
};
