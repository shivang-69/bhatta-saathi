const { z } = require('zod');
const { KILN_TYPES } = require('../models/Kiln');
const { DISPLAY_MODES } = require('../models/User');

const mobileSchema = z
  .string()
  .trim()
  .regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number');

const pinSchema = z
  .string()
  .trim()
  .regex(/^\d{4}$/, 'PIN must be exactly 4 digits');

const passwordSchema = z.string().min(6, 'Password must be at least 6 characters').max(128);

const registerSchema = z.object({
  kilnName: z.string().trim().min(2, 'Kiln name is required').max(120),
  kilnType: z.enum(KILN_TYPES).default('BTK'),
  location: z.string().trim().max(200).optional().default(''),
  ownerName: z.string().trim().min(2, 'Owner name is required').max(100),
  mobile: mobileSchema,
  pin: pinSchema,
  password: passwordSchema.optional(),
  displayMode: z.enum(DISPLAY_MODES).optional().default('bilingual'),
});

const loginSchema = z
  .object({
    mobile: mobileSchema,
    pin: pinSchema.optional(),
    password: z.string().min(1).max(128).optional(),
    kilnId: z.string().trim().optional(),
  })
  .refine((data) => Boolean(data.pin || data.password), {
    message: 'Either 4-digit PIN or password is required',
  });

const refreshSchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token is required'),
  kilnId: z.string().trim().optional(),
});

const logoutSchema = z.object({
  refreshToken: z.string().min(1).optional(),
});

const preferencesSchema = z.object({
  displayMode: z.enum(DISPLAY_MODES),
});

const changePinSchema = z.object({
  currentPin: pinSchema,
  newPin: pinSchema,
  refreshToken: z.string().optional(),
});

module.exports = {
  registerSchema,
  loginSchema,
  refreshSchema,
  logoutSchema,
  preferencesSchema,
  changePinSchema,
};
