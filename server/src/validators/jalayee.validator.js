const { z } = require('zod');
const { FUEL_UNITS } = require('../models/FuelType');
const { JALAYEE_STAGES } = require('../models/JalayeeEntry');
const { parseQuantityToMilli } = require('./kachiMitti.validator');

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD');

const fuelQuantitySchema = z
  .union([z.number(), z.string()])
  .refine((val) => {
    try {
      parseQuantityToMilli(val);
      return true;
    } catch {
      return false;
    }
  }, 'Fuel quantity must be a positive number with up to 3 decimal places');

const createFuelTypeSchema = z.object({
  nameHi: z.string().trim().min(1, 'Hindi name is required').max(100),
  nameEn: z.string().trim().min(1, 'English name is required').max(100),
  defaultUnit: z.enum(FUEL_UNITS).default('kg'),
});

const updateFuelTypeSchema = z.object({
  nameHi: z.string().trim().min(1).max(100).optional(),
  nameEn: z.string().trim().min(1).max(100).optional(),
  defaultUnit: z.enum(FUEL_UNITS).optional(),
  isActive: z.boolean().optional(),
});

const createJalayeeSchema = z.object({
  entryDate: dateSchema.optional(),
  gherId: z.string().trim().min(1, 'Gher is required'),
  labourId: z.string().trim().nullable().optional(),
  fuelTypeId: z.string().trim().min(1, 'Fuel type is required'),
  fuelQuantity: fuelQuantitySchema,
  fuelUnit: z.enum(FUEL_UNITS),
  fuelCostPaise: z.number().int().min(0).nullable().optional(),
  stage: z.enum(JALAYEE_STAGES).default('ongoing'),
  note: z.string().trim().max(300).optional().default(''),
  clientRequestId: z.string().trim().min(1).max(100).optional(),
});

const updateJalayeeSchema = z.object({
  entryDate: dateSchema.optional(),
  gherId: z.string().trim().min(1).optional(),
  labourId: z.string().trim().nullable().optional(),
  fuelTypeId: z.string().trim().min(1).optional(),
  fuelQuantity: fuelQuantitySchema.optional(),
  fuelUnit: z.enum(FUEL_UNITS).optional(),
  fuelCostPaise: z.number().int().min(0).nullable().optional(),
  stage: z.enum(JALAYEE_STAGES).optional(),
  note: z.string().trim().max(300).optional(),
});

module.exports = {
  createFuelTypeSchema,
  updateFuelTypeSchema,
  createJalayeeSchema,
  updateJalayeeSchema,
};
