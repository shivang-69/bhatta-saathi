/**
 * Integer-only round-half-up calculation for per-thousand brick wages.
 * wagePaise = roundHalfUp(quantity * ratePerThousandPaise / 1000)
 */
function computePerThousandWagePaise(quantity, ratePerThousandPaise) {
  if (!Number.isInteger(quantity) || quantity < 0) {
    throw new Error('quantity must be a non-negative integer');
  }
  if (!Number.isInteger(ratePerThousandPaise) || ratePerThousandPaise < 0) {
    throw new Error('ratePerThousandPaise must be a non-negative integer');
  }
  if (quantity === 0 || ratePerThousandPaise === 0) {
    return 0;
  }
  const result = (BigInt(quantity) * BigInt(ratePerThousandPaise) + 500n) / 1000n;
  return Number(result);
}

module.exports = { computePerThousandWagePaise };
