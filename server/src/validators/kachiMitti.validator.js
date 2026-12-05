const { z } = require('zod');
const { MATERIAL_TYPES, MITTI_UNITS } = require('../models/MittiEntry');

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD');

const createMasterSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(120),
  note: z.string().trim().max(200).optional().default(''),
});

const updateMasterSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  note: z.string().trim().max(200).optional(),
  isActive: z.boolean().optional(),
});

function parseQuantityToMilli(val) {
  const raw = String(val ?? '').trim();
  if (!/^\d+(\.\d{1,3})?$/.test(raw)) {
    throw new Error('Quantity must be a positive number with up to 3 decimals');
  }
  const [whole, frac = ''] = raw.split('.');
  const milli = parseInt(whole, 10) * 1000 + parseInt((frac + '000').slice(0, 3), 10);
  if (!Number.isInteger(milli) || milli <= 0) {
    throw new Error('Quantity must be greater than 0');
  }
  return milli;
}

const quantityInputSchema = z
  .union([z.number(), z.string()])
  .refine((val) => {
    try {
      parseQuantityToMilli(val);
      return true;
    } catch {
      return false;
    }
  }, 'Quantity must be a positive number with up to 3 decimal places');

const createMittiEntrySchema = z.object({
  entryDate: dateSchema.optional(),
  mittiSourceId: z.string().trim().min(1, 'Source is required'),
  materialType: z.enum(MATERIAL_TYPES).default('mitti'),
  quantity: quantityInputSchema,
  unit: z.enum(MITTI_UNITS).default('trolley'),
  costPaise: z.number().int().min(0).nullable().optional(),
  note: z.string().trim().max(300).optional().default(''),
  clientRequestId: z.string().trim().min(1).max(100).optional(),
});

const updateMittiEntrySchema = z.object({
  entryDate: dateSchema.optional(),
  mittiSourceId: z.string().trim().min(1).optional(),
  materialType: z.enum(MATERIAL_TYPES).optional(),
  quantity: quantityInputSchema.optional(),
  unit: z.enum(MITTI_UNITS).optional(),
  costPaise: z.number().int().min(0).nullable().optional(),
  note: z.string().trim().max(300).optional(),
});

const kachiBulkRowSchema = z.object({
  labourId: z.string().trim().min(1, 'Labour is required'),
  quantity: z
    .union([
      z.literal(''),
      z.null(),
      z.undefined(),
      z.number().int('Quantity must be an integer').min(0, 'Quantity cannot be negative'),
    ])
    .optional(),
  ratePerThousandPaise: z.number().int().min(0).optional(),
  note: z.string().trim().max(300).optional().default(''),
  clientRequestId: z.string().trim().min(1).max(100).optional(),
});

const bulkKachiEntrySchema = z.object({
  entryDate: dateSchema.optional(),
  gherId: z.string().trim().min(1, 'Gher is required'),
  productItemId: z.string().trim().min(1, 'Product item is required'),
  entries: z.array(kachiBulkRowSchema).min(1, 'At least one entry row is required'),
});

const updateKachiEntrySchema = z.object({
  entryDate: dateSchema.optional(),
  labourId: z.string().trim().min(1).optional(),
  gherId: z.string().trim().min(1).optional(),
  productItemId: z.string().trim().min(1).optional(),
  quantity: z.number().int().positive('Quantity must be positive').optional(),
  ratePerThousandPaise: z.number().int().min(0).optional(),
  note: z.string().trim().max(300).optional(),
});

module.exports = {
  parseQuantityToMilli,
  createMasterSchema,
  updateMasterSchema,
  createMittiEntrySchema,
  updateMittiEntrySchema,
  bulkKachiEntrySchema,
  updateKachiEntrySchema,
};
