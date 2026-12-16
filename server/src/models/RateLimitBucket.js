const mongoose = require('mongoose');

const rateLimitBucketSchema = new mongoose.Schema({
  key: {
    type: String,
    required: true,
    unique: true,
  },
  count: {
    type: Number,
    required: true,
    default: 0,
  },
  expiresAt: {
    type: Date,
    required: true,
    index: { expireAfterSeconds: 0 },
  },
});

const RateLimitBucket = mongoose.model('RateLimitBucket', rateLimitBucketSchema);

/**
 * Atomically increments a shared DB-backed rate-limit bucket across instances.
 * Returns { count, expiresAt }.
 */
async function incrementRateLimitBucket(key, windowMs) {
  const now = new Date();
  const nextExpiry = new Date(now.getTime() + windowMs);

  // Fast path: increment active non-expired bucket
  let doc = await RateLimitBucket.findOneAndUpdate(
    { key, expiresAt: { $gt: now } },
    { $inc: { count: 1 } },
    { new: true }
  ).lean();
  if (doc) return doc;

  // Reset expired bucket or insert new bucket
  try {
    doc = await RateLimitBucket.findOneAndUpdate(
      { key, $or: [{ expiresAt: { $lte: now } }, { expiresAt: { $exists: false } }] },
      { $set: { count: 1, expiresAt: nextExpiry } },
      { upsert: true, new: true }
    ).lean();
    return doc;
  } catch (err) {
    if (err?.code === 11000) {
      // Another instance created the bucket concurrently; increment it now
      doc = await RateLimitBucket.findOneAndUpdate(
        { key, expiresAt: { $gt: now } },
        { $inc: { count: 1 } },
        { new: true }
      ).lean();
      if (doc) return doc;
    }
    throw err;
  }
}

module.exports = { RateLimitBucket, incrementRateLimitBucket };
