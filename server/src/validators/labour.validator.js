const { z } = require('zod');
const { LABOUR_TYPES, WAGE_TYPES } = require('../models/Labour');
const { PAYMENT_MODES } = require('../models/Advance');
const { LABOUR_PAYMENT_TYPES } = require('../models/LabourPayment');

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD');

const positivePaiseSchema = z
  .number({ invalid_type_error: 'Amount must be a number in paise' })
  .int('Amount must be an integer in paise')
  .positive('Amount must be positive');

const createLabourSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(100),
  mobile: z
    .string()
    .trim()
    .regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit mobile number')
    .optional()
    .or(z.literal('')),
  village: z.string().trim().max(120).optional().default(''),
  labourType: z.enum(LABOUR_TYPES),
  wageType: z.enum(WAGE_TYPES).default('per_thousand'),
  defaultRatePaise: z.number().int().min(0).default(0),
  agentId: z.string().trim().nullable().optional(),
  openingBalancePaise: z.number().int().default(0),
});

const updateLabourSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  mobile: z
    .string()
    .trim()
    .regex(/^[6-9]\d{9}$/)
    .optional()
    .or(z.literal('')),
  village: z.string().trim().max(120).optional(),
  labourType: z.enum(LABOUR_TYPES).optional(),
  wageType: z.enum(WAGE_TYPES).optional(),
  defaultRatePaise: z.number().int().min(0).optional(),
  agentId: z.string().trim().nullable().optional(),
  isActive: z.boolean().optional(),
});

const defaulterSchema = z.object({
  isDefaulter: z.boolean(),
  defaulterNote: z.string().trim().max(300).optional().default(''),
});

const settleSchema = z.object({
  entryDate: dateSchema.optional(),
  mode: z.enum(PAYMENT_MODES).default('cash'),
  note: z.string().trim().max(300).optional().default(''),
  clientRequestId: z.string().trim().min(1).max(100).optional(),
});

const createAdvanceSchema = z.object({
  labourId: z.string().trim().min(1, 'Labour is required'),
  amountPaise: positivePaiseSchema,
  entryDate: dateSchema.optional(),
  mode: z.enum(PAYMENT_MODES).default('cash'),
  note: z.string().trim().max(300).optional().default(''),
  clientRequestId: z.string().trim().min(1).max(100).optional(),
});

const updateAdvanceSchema = z.object({
  amountPaise: positivePaiseSchema.optional(),
  entryDate: dateSchema.optional(),
  mode: z.enum(PAYMENT_MODES).optional(),
  note: z.string().trim().max(300).optional(),
});

const createLabourPaymentSchema = z.object({
  labourId: z.string().trim().min(1, 'Labour is required'),
  type: z.enum(['wage_payment', 'advance_return']),
  amountPaise: positivePaiseSchema,
  entryDate: dateSchema.optional(),
  mode: z.enum(PAYMENT_MODES).default('cash'),
  note: z.string().trim().max(300).optional().default(''),
  clientRequestId: z.string().trim().min(1).max(100).optional(),
});

const updateLabourPaymentSchema = z.object({
  type: z.enum(['wage_payment', 'advance_return']).optional(),
  amountPaise: positivePaiseSchema.optional(),
  entryDate: dateSchema.optional(),
  mode: z.enum(PAYMENT_MODES).optional(),
  note: z.string().trim().max(300).optional(),
});

module.exports = {
  createLabourSchema,
  updateLabourSchema,
  defaulterSchema,
  settleSchema,
  createAdvanceSchema,
  updateAdvanceSchema,
  createLabourPaymentSchema,
  updateLabourPaymentSchema,
  LABOUR_PAYMENT_TYPES,
};
