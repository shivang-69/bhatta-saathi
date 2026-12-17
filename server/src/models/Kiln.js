const mongoose = require('mongoose');
const softDeletePlugin = require('../db/softDeletePlugin');

const KILN_TYPES = ['BTK', 'zigzag', 'high_draft', 'vertical_shaft', 'hoffman', 'other'];

const kilnSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    kilnType: {
      type: String,
      enum: KILN_TYPES,
      default: 'BTK',
      required: true,
    },
    location: {
      type: String,
      trim: true,
      maxlength: 200,
      default: '',
    },
    ownerUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    settings: {
      currency: { type: String, default: 'INR' },
      timezone: { type: String, default: 'Asia/Kolkata' },
      advanceLimitPaise: {
        type: Number,
        default: null,
        min: 1,
        validate: {
          validator: (v) => v === null || v === undefined || Number.isInteger(v),
          message: 'advanceLimitPaise must be an integer',
        },
      },
      maxPatherQuantityPerEntry: {
        type: Number,
        default: 100000,
        min: 1,
        validate: {
          validator: Number.isInteger,
          message: 'maxPatherQuantityPerEntry must be an integer',
        },
      },
      allowJamadarPather: {
        type: Boolean,
        default: false,
      },
      staleEntryDays: {
        type: Number,
        default: 30,
        min: 1,
        validate: {
          validator: Number.isInteger,
          message: 'staleEntryDays must be an integer',
        },
      },
      maxKachiQuantityPerEntry: {
        type: Number,
        default: 100000,
        min: 1,
        validate: {
          validator: Number.isInteger,
          message: 'maxKachiQuantityPerEntry must be an integer',
        },
      },
      allowJamadarKachi: {
        type: Boolean,
        default: false,
      },
      maxNikashiQuantityPerEntry: {
        type: Number,
        default: 100000,
        min: 1,
        validate: {
          validator: Number.isInteger,
          message: 'maxNikashiQuantityPerEntry must be an integer',
        },
      },
      allowJamadarNikashi: {
        type: Boolean,
        default: false,
      },
      maxKharabaQuantityPerEntry: {
        type: Number,
        default: 100000,
        min: 1,
        validate: {
          validator: Number.isInteger,
          message: 'maxKharabaQuantityPerEntry must be an integer',
        },
      },
      maxReportRangeDays: {
        type: Number,
        default: 366,
        min: 1,
        validate: {
          validator: Number.isInteger,
          message: 'maxReportRangeDays must be an integer',
        },
      },
      allowJamadarJalayee: {
        type: Boolean,
        default: false,
      },
      autoDeductJalayeeFuel: {
        type: Boolean,
        default: false,
      },
      maxFuelQuantityMilliPerEntryByUnit: {
        kg: { type: Number, default: 50000000, min: 1 },
        quintal: { type: Number, default: 500000, min: 1 },
        tonne: { type: Number, default: 50000, min: 1 },
        other: { type: Number, default: 100000000, min: 1 },
      },
    },
  },
  {
    timestamps: true,
  }
);

kilnSchema.plugin(softDeletePlugin);

const Kiln = mongoose.model('Kiln', kilnSchema);

module.exports = { Kiln, KILN_TYPES };
