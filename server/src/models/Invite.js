const crypto = require('crypto');
const mongoose = require('mongoose');

const INVITE_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const INVITE_CODE_LENGTH = 16;
const DEFAULT_INVITE_DAYS = 7;

function generateInviteCode(length = INVITE_CODE_LENGTH) {
  let code = '';
  for (let i = 0; i < length; i += 1) {
    code += INVITE_CODE_ALPHABET[crypto.randomInt(0, INVITE_CODE_ALPHABET.length)];
  }
  return code;
}

function hashInviteCode(rawCode) {
  const normalized = String(rawCode || '').trim().toUpperCase();
  return crypto.createHash('sha256').update(normalized, 'utf8').digest('hex');
}

const inviteSchema = new mongoose.Schema(
  {
    codeHash: {
      type: String,
      required: true,
      unique: true,
      index: true,
      match: /^[a-f0-9]{64}$/,
    },
    lockedMobile: {
      type: String,
      default: null,
      trim: true,
      validate: {
        validator: (v) => v === null || v === undefined || /^[6-9]\d{9}$/.test(v),
        message: 'lockedMobile must be a valid 10-digit Indian mobile number',
      },
    },
    expiresAt: {
      type: Date,
      required: true,
      default: () => new Date(Date.now() + DEFAULT_INVITE_DAYS * 24 * 60 * 60 * 1000),
      index: true,
    },
    maxUses: {
      type: Number,
      required: true,
      default: 1,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: 'maxUses must be an integer',
      },
    },
    usedAt: {
      type: Date,
      default: null,
    },
    usedByKilnId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Kiln',
      default: null,
    },
    note: {
      type: String,
      trim: true,
      maxlength: 200,
      default: '',
    },
    createdBy: {
      type: String,
      trim: true,
      default: 'cli',
    },
  },
  {
    timestamps: true,
  }
);

const Invite = mongoose.model('Invite', inviteSchema);

module.exports = {
  Invite,
  INVITE_CODE_ALPHABET,
  INVITE_CODE_LENGTH,
  DEFAULT_INVITE_DAYS,
  generateInviteCode,
  hashInviteCode,
};
