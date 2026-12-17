const { z } = require('zod');
const { PARTY_TYPES } = require('../models/Party');
const { PARTY_PAYMENT_TYPES, PAYMENT_MODES } = require('../models/PartyPayment');

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

const createPartySchema = z
  .object({
    name: z.string().trim().min(1, 'Party name is required').max(120),
    mobile: z.string().trim().max(20).optional().default(''),
    village: z.string().trim().max(120).optional().default(''),
    partyType: z.enum(PARTY_TYPES).optional().default('customer'),
    openingBalancePaise: z.number().int().optional().default(0),
    supplierOpeningBalancePaise: z.number().int().optional().default(0),
    creditLimitPaise: z.number().int().min(0).nullable().optional().default(null),
    note: z.string().trim().max(300).optional().default(''),
  })
  .strict();

const updatePartySchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    mobile: z.string().trim().max(20).optional(),
    village: z.string().trim().max(120).optional(),
    partyType: z.enum(PARTY_TYPES).optional(),
    openingBalancePaise: z.number().int().optional(),
    supplierOpeningBalancePaise: z.number().int().optional(),
    creditLimitPaise: z.number().int().min(0).nullable().optional(),
    isActive: z.boolean().optional(),
    note: z.string().trim().max(300).optional(),
  })
  .strict();

const saleLineInputSchema = z
  .object({
    productItemId: z.string().min(1),
    chakkaId: z.string().min(1).nullable().optional(),
    quantity: z.number().int().min(1, 'Quantity must be a positive integer'),
    ratePerThousandPaise: z.number().int().min(1, 'Rate per thousand must be positive'),
  })
  .strict();

const createSaleSchema = z
  .object({
    entryDate: z.string().regex(dateRegex, 'Invalid entryDate').optional(),
    partyId: z.string().min(1),
    vehicleNo: z.string().trim().max(40).optional().default(''),
    note: z.string().trim().max(300).optional().default(''),
    lines: z.array(saleLineInputSchema).min(1, 'At least one sale line is required'),
    discountPaise: z.number().int().min(0).optional().default(0),
    receivedNowPaise: z.number().int().min(0).optional().default(0),
    clientRequestId: z.string().trim().min(1).max(120).optional(),
  })
  .strict();

const updateSaleSchema = z
  .object({
    entryDate: z.string().regex(dateRegex, 'Invalid entryDate').optional(),
    partyId: z.string().min(1).optional(),
    vehicleNo: z.string().trim().max(40).optional(),
    note: z.string().trim().max(300).optional(),
    lines: z.array(saleLineInputSchema).min(1).optional(),
    discountPaise: z.number().int().min(0).optional(),
    receivedNowPaise: z.number().int().min(0).optional(),
  })
  .strict();

const createPartyPaymentSchema = z
  .object({
    entryDate: z.string().regex(dateRegex, 'Invalid entryDate').optional(),
    partyId: z.string().min(1),
    type: z.enum(PARTY_PAYMENT_TYPES),
    amountPaise: z.number().int().min(1, 'amountPaise must be positive'),
    mode: z.enum(PAYMENT_MODES).optional().default('cash'),
    purchaseId: z.string().min(1).nullable().optional(),
    note: z.string().trim().max(300).optional().default(''),
    clientRequestId: z.string().trim().min(1).max(120).optional(),
  })
  .strict();

const updatePartyPaymentSchema = z
  .object({
    entryDate: z.string().regex(dateRegex, 'Invalid entryDate').optional(),
    partyId: z.string().min(1).optional(),
    type: z.enum(PARTY_PAYMENT_TYPES).optional(),
    amountPaise: z.number().int().min(1).optional(),
    mode: z.enum(PAYMENT_MODES).optional(),
    note: z.string().trim().max(300).optional(),
  })
  .strict();

module.exports = {
  createPartySchema,
  updatePartySchema,
  createSaleSchema,
  updateSaleSchema,
  createPartyPaymentSchema,
  updatePartyPaymentSchema,
};
