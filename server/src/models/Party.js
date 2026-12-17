const mongoose = require('mongoose');
const softDeletePlugin = require('../db/softDeletePlugin');
const { tenantPlugin } = require('../db/tenantPlugin');

const PARTY_TYPES = ['customer', 'supplier', 'both'];
const DEFAULT_CASH_CUSTOMER_NAME = 'नकद ग्राहक / Cash customer';

const partySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    mobile: {
      type: String,
      trim: true,
      maxlength: 20,
      default: '',
    },
    village: {
      type: String,
      trim: true,
      maxlength: 120,
      default: '',
    },
    partyType: {
      type: String,
      enum: PARTY_TYPES,
      default: 'customer',
    },
    openingBalancePaise: {
      type: Number,
      default: 0,
      validate: {
        validator: Number.isInteger,
        message: 'openingBalancePaise must be an integer',
      },
    },
    supplierOpeningBalancePaise: {
      type: Number,
      default: 0,
      validate: {
        validator: Number.isInteger,
        message: 'supplierOpeningBalancePaise must be an integer',
      },
    },
    creditLimitPaise: {
      type: Number,
      default: null,
      validate: {
        validator(val) {
          return val === null || (Number.isInteger(val) && val >= 0);
        },
        message: 'creditLimitPaise must be null or a non-negative integer',
      },
    },
    isCashCustomer: {
      type: Boolean,
      default: false,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    note: {
      type: String,
      trim: true,
      maxlength: 300,
      default: '',
    },
  },
  { timestamps: true }
);

partySchema.plugin(softDeletePlugin);
partySchema.plugin(tenantPlugin);
partySchema.index({ kilnId: 1, name: 1 });
partySchema.index({ kilnId: 1, isCashCustomer: 1 });

const Party = mongoose.model('Party', partySchema);

async function seedDefaultParty(kilnId, session = null) {
  const existing = await Party.findOne({
    kilnId,
    isCashCustomer: true,
  })
    .setOptions({ includeDeleted: true })
    .session(session || null);

  if (existing) {
    return { party: existing, created: false };
  }

  const createOpts = session ? { session, ordered: true } : {};
  const [created] = await Party.create(
    [
      {
        kilnId,
        name: DEFAULT_CASH_CUSTOMER_NAME,
        partyType: 'customer',
        openingBalancePaise: 0,
        creditLimitPaise: null,
        isCashCustomer: true,
        isActive: true,
      },
    ],
    createOpts
  );
  return { party: created, created: true };
}

module.exports = {
  Party,
  PARTY_TYPES,
  DEFAULT_CASH_CUSTOMER_NAME,
  seedDefaultParty,
};
