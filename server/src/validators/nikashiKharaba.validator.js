const { z } = require('zod');
const { KHARABA_STAGES, KHARABA_REASONS } = require('../models/KharabaEntry');

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD');

const nikashiBulkRowSchema = z.object({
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

const bulkNikashiSchema = z.object({
  entryDate: dateSchema.optional(),
  gherId: z.string().trim().min(1, 'Gher is required'),
  chakkaId: z.string().trim().nullable().optional(),
  productItemId: z.string().trim().min(1, 'Grade / Product item is required'),
  entries: z.array(nikashiBulkRowSchema).min(1, 'At least one entry row is required'),
});

const updateNikashiSchema = z.object({
  entryDate: dateSchema.optional(),
  labourId: z.string().trim().min(1).optional(),
  gherId: z.string().trim().min(1).optional(),
  chakkaId: z.string().trim().nullable().optional(),
  productItemId: z.string().trim().min(1).optional(),
  quantity: z.number().int().positive('Quantity must be positive').optional(),
  ratePerThousandPaise: z.number().int().min(0).optional(),
  note: z.string().trim().max(300).optional(),
});

const createKharabaSchema = z.object({
  entryDate: dateSchema.optional(),
  stage: z.enum(KHARABA_STAGES),
  reason: z.enum(KHARABA_REASONS),
  productItemId: z.string().trim().min(1, 'Product item is required'),
  quantity: z.number().int('Quantity must be an integer').positive('Quantity must be positive'),
  gherId: z.string().trim().nullable().optional(),
  note: z.string().trim().max(300).optional().default(''),
  clientRequestId: z.string().trim().min(1).max(100).optional(),
});

const updateKharabaSchema = z.object({
  entryDate: dateSchema.optional(),
  stage: z.enum(KHARABA_STAGES).optional(),
  reason: z.enum(KHARABA_REASONS).optional(),
  productItemId: z.string().trim().min(1).optional(),
  quantity: z.number().int().positive().optional(),
  gherId: z.string().trim().nullable().optional(),
  note: z.string().trim().max(300).optional(),
});

module.exports = {
  bulkNikashiSchema,
  updateNikashiSchema,
  createKharabaSchema,
  updateKharabaSchema,
};
