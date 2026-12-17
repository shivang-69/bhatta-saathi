const { z } = require('zod');
const { RAW_MATERIAL_UNITS, parseDecimalToMilli } = require('../utils/unitConversion');
const { PAYMENT_MODES } = require('../models/PartyPayment');

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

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

const purchaseLineInputSchema = z
  .object({
    rawMaterialId: z.string().trim().min(1, 'rawMaterialId is required'),
    quantity: positiveDecimalSchema,
    unit: z.enum(RAW_MATERIAL_UNITS).optional(),
    ratePerUnitPaise: z.number().int().min(1, 'ratePerUnitPaise must be a positive integer'),
  })
  .strict();

const createPurchaseSchema = z
  .object({
    entryDate: z.string().regex(dateRegex, 'Invalid entryDate').optional(),
    supplierId: z.string().trim().min(1, 'supplierId is required'),
    billNumber: z.string().trim().max(60).optional().default(''),
    lines: z.array(purchaseLineInputSchema).min(1, 'At least one purchase line is required'),
    otherChargesPaise: z.number().int().min(0).optional().default(0),
    paidNowPaise: z.number().int().min(0).optional().default(0),
    paymentMode: z.enum(PAYMENT_MODES).optional().default('cash'),
    notes: z.string().trim().max(300).optional().default(''),
    clientRequestId: z.string().trim().min(1).max(120).optional(),
  })
  .strict();

const reversePurchaseSchema = z
  .object({
    reason: z.string().trim().min(1, 'Reversal reason is required').max(300),
  })
  .strict();

module.exports = {
  createPurchaseSchema,
  reversePurchaseSchema,
};
