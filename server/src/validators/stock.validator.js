const { z } = require('zod');
const { STOCK_TYPES } = require('../models/StockMovement');

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

const manualStockMovementSchema = z
  .object({
    entryDate: z.string().regex(dateRegex, 'Invalid entryDate').optional(),
    stockType: z.enum(STOCK_TYPES),
    productItemId: z.string().min(1),
    chakkaId: z.string().min(1).nullable().optional(),
    quantity: z
      .number()
      .int('Quantity must be an integer')
      .refine((v) => v !== 0, 'Quantity cannot be zero'),
    reason: z.string().trim().min(2, 'Reason is required').max(300),
    clientRequestId: z.string().trim().min(1).max(120).optional(),
  })
  .strict();

module.exports = {
  manualStockMovementSchema,
};
