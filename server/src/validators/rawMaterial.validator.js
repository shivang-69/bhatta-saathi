const { z } = require('zod');
const { RAW_MATERIAL_CATEGORIES } = require('../models/RawMaterial');
const { RAW_MATERIAL_UNITS, parseDecimalToMilli } = require('../utils/unitConversion');

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD');

const unitConversionRuleSchema = z.object({
  fromUnit: z.enum(RAW_MATERIAL_UNITS),
  numerator: z.number().int().min(1),
  denominator: z.number().int().min(1),
});

const positiveDecimalSchema = z
  .union([z.number(), z.string()])
  .refine((val) => {
    try {
      parseDecimalToMilli(val, { allowNegative: false, allowZero: false });
      return true;
    } catch {
      return false;
    }
  }, 'Quantity must be a positive number with up to 3 decimal places');

const nonNegativeDecimalSchema = z
  .union([z.number(), z.string()])
  .refine((val) => {
    try {
      parseDecimalToMilli(val, { allowNegative: false, allowZero: true });
      return true;
    } catch {
      return false;
    }
  }, 'Quantity must be a non-negative number with up to 3 decimal places');

const signedNonZeroDecimalSchema = z
  .union([z.number(), z.string()])
  .refine((val) => {
    try {
      parseDecimalToMilli(val, { allowNegative: true, allowZero: false });
      return true;
    } catch {
      return false;
    }
  }, 'Quantity must be a non-zero number with up to 3 decimal places');

const createRawMaterialSchema = z.object({
  nameHi: z.string().trim().min(1, 'Hindi name is required').max(100),
  nameEn: z.string().trim().min(1, 'English name is required').max(100),
  category: z.enum(RAW_MATERIAL_CATEGORIES),
  baseUnit: z.enum(RAW_MATERIAL_UNITS),
  fuelTypeId: z.string().trim().min(1).nullable().optional(),
  unitConversions: z.array(unitConversionRuleSchema).optional().default([]),
  reorderLevel: nonNegativeDecimalSchema.nullable().optional(),
});

const updateRawMaterialSchema = z.object({
  nameHi: z.string().trim().min(1).max(100).optional(),
  nameEn: z.string().trim().min(1).max(100).optional(),
  category: z.enum(RAW_MATERIAL_CATEGORIES).optional(),
  baseUnit: z.enum(RAW_MATERIAL_UNITS).optional(),
  fuelTypeId: z.string().trim().min(1).nullable().optional(),
  unitConversions: z.array(unitConversionRuleSchema).optional(),
  reorderLevel: nonNegativeDecimalSchema.nullable().optional(),
  isActive: z.boolean().optional(),
});

const openingRawStockSchema = z.object({
  rawMaterialId: z.string().trim().min(1, 'rawMaterialId is required'),
  entryDate: dateSchema.optional(),
  quantity: positiveDecimalSchema,
  unit: z.enum(RAW_MATERIAL_UNITS).optional(),
  reason: z.string().trim().min(1, 'Reason is required').max(300),
  clientRequestId: z.string().trim().min(1).max(100).optional(),
});

const adjustRawStockSchema = z.object({
  rawMaterialId: z.string().trim().min(1, 'rawMaterialId is required'),
  entryDate: dateSchema.optional(),
  quantity: signedNonZeroDecimalSchema,
  unit: z.enum(RAW_MATERIAL_UNITS).optional(),
  reason: z.string().trim().min(1, 'Reason is required').max(300),
  clientRequestId: z.string().trim().min(1).max(100).optional(),
});

const consumeRawStockSchema = z.object({
  rawMaterialId: z.string().trim().min(1, 'rawMaterialId is required'),
  entryDate: dateSchema.optional(),
  quantity: positiveDecimalSchema,
  unit: z.enum(RAW_MATERIAL_UNITS).optional(),
  gherId: z.string().trim().min(1).nullable().optional(),
  movementType: z.enum(['production_consumption', 'fuel_consumption']).optional().default('production_consumption'),
  reason: z.string().trim().max(300).optional().default(''),
  clientRequestId: z.string().trim().min(1).max(100).optional(),
});

const reconcileRawStockSchema = z.object({
  rawMaterialId: z.string().trim().min(1, 'rawMaterialId is required'),
  entryDate: dateSchema.optional(),
  actualQuantity: nonNegativeDecimalSchema,
  reason: z.string().trim().min(1, 'Reason is required').max(300),
  clientRequestId: z.string().trim().min(1).max(100).optional(),
});

module.exports = {
  createRawMaterialSchema,
  updateRawMaterialSchema,
  openingRawStockSchema,
  adjustRawStockSchema,
  consumeRawStockSchema,
  reconcileRawStockSchema,
};
