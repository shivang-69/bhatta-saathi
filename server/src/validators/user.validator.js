const { z } = require('zod');

const createStaffSchema = z.object({
  name: z.string().trim().min(2, 'Name is required').max(100),
  mobile: z
    .string()
    .trim()
    .regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number'),
  pin: z
    .string()
    .trim()
    .regex(/^\d{4}$/, 'PIN must be exactly 4 digits'),
  password: z.string().min(6).max(128).optional(),
  role: z.enum(['munshi', 'accountant']),
});

module.exports = { createStaffSchema };
