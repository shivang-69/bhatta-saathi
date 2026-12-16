const mongoose = require('mongoose');
const { tenantPlugin } = require('../db/tenantPlugin');

const AUDIT_ACTIONS = [
  'create',
  'update',
  'soft_delete',
  'login',
  'logout',
  'role_change',
  'lockout',
  'export',
];

function isCliInviteEntry(doc) {
  return doc.entity === 'Invite' && doc.actorLabel === 'cli';
}

const auditLogSchema = new mongoose.Schema(
  {
    kilnId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Kiln',
      default: null,
      required: function () {
        return !isCliInviteEntry(this);
      },
      index: true,
      immutable: true,
    },
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      required: function () {
        return !isCliInviteEntry(this);
      },
      immutable: true,
    },
    actorLabel: {
      type: String,
      enum: ['cli', null],
      default: null,
      immutable: true,
    },
    action: {
      type: String,
      enum: AUDIT_ACTIONS,
      required: true,
      immutable: true,
    },
    entity: {
      type: String,
      required: true,
      trim: true,
      immutable: true,
    },
    entityId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
      immutable: true,
    },
    before: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
      immutable: true,
    },
    after: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
      immutable: true,
    },
    meta: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
      immutable: true,
    },
    createdAt: {
      type: Date,
      default: Date.now,
      immutable: true,
    },
  },
  {
    versionKey: false,
  }
);

auditLogSchema.plugin(tenantPlugin);

function blockMutation(next) {
  return next(new Error('AuditLog is append-only and cannot be modified or deleted'));
}

auditLogSchema.pre('updateOne', blockMutation);
auditLogSchema.pre('updateMany', blockMutation);
auditLogSchema.pre('findOneAndUpdate', blockMutation);
auditLogSchema.pre('deleteOne', blockMutation);
auditLogSchema.pre('deleteMany', blockMutation);
auditLogSchema.pre('findOneAndDelete', blockMutation);

const AuditLog = mongoose.model('AuditLog', auditLogSchema);

module.exports = { AuditLog, AUDIT_ACTIONS };
