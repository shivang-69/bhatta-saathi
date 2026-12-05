const mongoose = require('mongoose');
const softDeletePlugin = require('../db/softDeletePlugin');

const ROLES = ['owner', 'munshi', 'accountant'];

const membershipSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    kilnId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Kiln',
      required: true,
      index: true,
    },
    role: {
      type: String,
      enum: ROLES,
      required: true,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

membershipSchema.index(
  { userId: 1, kilnId: 1 },
  { unique: true, partialFilterExpression: { isDeleted: false } }
);

membershipSchema.plugin(softDeletePlugin);

const Membership = mongoose.model('Membership', membershipSchema);

module.exports = { Membership, ROLES };
