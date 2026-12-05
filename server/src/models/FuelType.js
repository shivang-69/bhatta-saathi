const mongoose = require('mongoose');
const softDeletePlugin = require('../db/softDeletePlugin');
const { tenantPlugin } = require('../db/tenantPlugin');

const FUEL_UNITS = ['kg', 'quintal', 'tonne', 'other'];

const fuelTypeSchema = new mongoose.Schema(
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
    defaultUnit: {
      type: String,
      enum: FUEL_UNITS,
      default: 'kg',
      required: true,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true }
);

fuelTypeSchema.plugin(softDeletePlugin);
fuelTypeSchema.plugin(tenantPlugin);

fuelTypeSchema.index({ kilnId: 1, isActive: 1 });

const FuelType = mongoose.model('FuelType', fuelTypeSchema);

const DEFAULT_FUEL_TYPES = [
  { nameHi: 'कोयला', nameEn: 'Coal', defaultUnit: 'tonne' },
  { nameHi: 'लकड़ी', nameEn: 'Wood', defaultUnit: 'quintal' },
  { nameHi: 'अन्य ईंधन', nameEn: 'Other Fuel', defaultUnit: 'kg' },
];

async function seedDefaultFuelTypes(kilnId, session = null) {
  const existingCount = await FuelType.countDocuments({ kilnId }).session(session || null);
  if (existingCount > 0) return { seededCount: 0, alreadySeeded: true };

  const docs = DEFAULT_FUEL_TYPES.map((item) => ({
    ...item,
    kilnId,
    isActive: true,
  }));

  if (session) {
    await FuelType.create(docs, { session, ordered: true });
  } else {
    await FuelType.create(docs);
  }
  return { seededCount: docs.length, alreadySeeded: false };
}

module.exports = { FuelType, FUEL_UNITS, DEFAULT_FUEL_TYPES, seedDefaultFuelTypes };
