const { z } = require('zod');

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD');

const createProductItemSchema = z.object({
  nameHi: z.string().trim().min(1, 'Hindi name is required').max(100),
  nameEn: z.string().trim().min(1, 'English name is required').max(100),
  note: z.string().trim().max(200).optional().default(''),
});

const updateProductItemSchema = z.object({
  nameHi: z.string().trim().min(1).max(100).optional(),
  nameEn: z.string().trim().min(1).max(100).optional(),
  note: z.string().trim().max(200).optional(),
  isActive: z.boolean().optional(),
});

const createPatherLocationSchema = z.object({
  name: z.string().trim().min(1, 'Location name is required').max(100),
  note: z.string().trim().max(200).optional().default(''),
});

const updatePatherLocationSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  note: z.string().trim().max(200).optional(),
  isActive: z.boolean().optional(),
});

const bulkRowSchema = z.object({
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

const bulkPatherEntrySchema = z.object({
  entryDate: dateSchema.optional(),
  patherLocationId: z.string().trim().min(1, 'Location is required'),
  productItemId: z.string().trim().min(1, 'Product item is required'),
  entries: z.array(bulkRowSchema).min(1, 'At least one entry row is required'),
});

const updatePatherEntrySchema = z.object({
  entryDate: dateSchema.optional(),
  labourId: z.string().trim().min(1).optional(),
  patherLocationId: z.string().trim().min(1).optional(),
  productItemId: z.string().trim().min(1).optional(),
  quantity: z.number().int().positive('Quantity must be positive').optional(),
  ratePerThousandPaise: z.number().int().min(0).optional(),
  note: z.string().trim().max(300).optional(),
});

module.exports = {
  createProductItemSchema,
  updateProductItemSchema,
  createPatherLocationSchema,
  updatePatherLocationSchema,
  bulkPatherEntrySchema,
  updatePatherEntrySchema,
};
