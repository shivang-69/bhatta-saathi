const mongoose = require('mongoose');
const softDeletePlugin = require('../db/softDeletePlugin');

const DISPLAY_MODES = ['bilingual', 'hi', 'en'];
const MAX_REFRESH_TOKENS = 5;

const refreshTokenSubSchema = new mongoose.Schema(
  {
    tokenHash: { type: String, required: true },
    familyId: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    mobile: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      match: /^[6-9]\d{9}$/,
    },
    pinHash: {
      type: String,
      required: true,
      select: false,
    },
    passwordHash: {
      type: String,
      default: null,
      select: false,
    },
    displayMode: {
      type: String,
      enum: DISPLAY_MODES,
      default: 'bilingual',
    },
    failedLoginAttempts: {
      type: Number,
      default: 0,
    },
    lockoutLevel: {
      type: Number,
      default: 0,
    },
    lockedUntil: {
      type: Date,
      default: null,
    },
    mustChangePin: {
      type: Boolean,
      default: false,
    },
    refreshTokens: {
      type: [refreshTokenSubSchema],
      default: [],
      select: false,
    },
  },
  {
    timestamps: true,
  }
);

userSchema.plugin(softDeletePlugin);

const User = mongoose.model('User', userSchema);

module.exports = { User, DISPLAY_MODES, MAX_REFRESH_TOKENS };
