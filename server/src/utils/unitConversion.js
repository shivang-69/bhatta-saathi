const AppError = require('./AppError');

const RAW_MATERIAL_UNITS = ['kg', 'quintal', 'tonne', 'trolley', 'truck', 'tractor', 'bag', 'other'];
const WEIGHT_UNITS = ['kg', 'quintal', 'tonne'];

// Canonical weight base unit is 'kg'
const WEIGHT_TO_KG_NUMERATOR = {
  kg: 1n,
  quintal: 100n,
  tonne: 1000n,
};

function isWeightUnit(unit) {
  return WEIGHT_UNITS.includes(unit);
}

/**
 * Parse a positive or signed decimal quantity (up to 3 decimal places) into integer milli-units.
 * Never uses floating-point arithmetic.
 */
function parseDecimalToMilli(val, { allowNegative = false, allowZero = false } = {}) {
  const raw = String(val ?? '').trim();
  if (!/^-?\d+(\.\d{1,3})?$/.test(raw)) {
    throw new AppError(
      'Quantity must be a valid number with up to 3 decimal places',
      400,
      'INVALID_QUANTITY'
    );
  }
  const negative = raw.startsWith('-');
  if (negative && !allowNegative) {
    throw new AppError('Quantity cannot be negative', 400, 'INVALID_QUANTITY');
  }
  const unsigned = negative ? raw.slice(1) : raw;
  const [whole, frac = ''] = unsigned.split('.');
  const absMilli = BigInt(whole) * 1000n + BigInt((frac + '000').slice(0, 3));
  const signedMilli = negative ? -absMilli : absMilli;

  if (signedMilli === 0n && !allowZero) {
    throw new AppError('Quantity must not be zero', 400, 'INVALID_QUANTITY');
  }
  if (signedMilli > BigInt(Number.MAX_SAFE_INTEGER) || signedMilli < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new AppError('Quantity exceeds safe integer range', 400, 'INVALID_QUANTITY');
  }
  return Number(signedMilli);
}

/**
 * Resolve exact rational factor (numerator / denominator) to convert 1 `fromUnit` into `baseUnit`.
 */
function resolveConversionFactor({ fromUnit, baseUnit, unitConversions = [] }) {
  if (!RAW_MATERIAL_UNITS.includes(fromUnit) || !RAW_MATERIAL_UNITS.includes(baseUnit)) {
    throw new AppError('Unsupported material unit', 400, 'INVALID_UNIT');
  }

  if (fromUnit === baseUnit) {
    return { numerator: 1n, denominator: 1n };
  }

  if (isWeightUnit(fromUnit) && isWeightUnit(baseUnit)) {
    return {
      numerator: WEIGHT_TO_KG_NUMERATOR[fromUnit],
      denominator: WEIGHT_TO_KG_NUMERATOR[baseUnit],
    };
  }

  const rule = (unitConversions || []).find((c) => c.fromUnit === fromUnit);
  if (!rule) {
    throw new AppError(
      `Unit conversion from ${fromUnit} to ${baseUnit} is not configured`,
      400,
      'UNIT_CONVERSION_NOT_CONFIGURED'
    );
  }

  const num = BigInt(rule.numerator);
  const den = BigInt(rule.denominator);
  if (num <= 0n || den <= 0n) {
    throw new AppError('Invalid unit conversion factor', 400, 'INVALID_UNIT_CONVERSION');
  }
  return { numerator: num, denominator: den };
}

/**
 * Convert an integer milli-unit quantity from `fromUnit` to `baseUnit` using exact BigInt rational math.
 * Rejects conversions that cannot be represented exactly in integer milli-units.
 */
function convertQuantityMilliToBase({ quantityMilli, fromUnit, baseUnit, unitConversions = [] }) {
  if (!Number.isInteger(quantityMilli) || quantityMilli === 0) {
    throw new AppError('quantityMilli must be a non-zero integer', 400, 'INVALID_QUANTITY');
  }

  const { numerator, denominator } = resolveConversionFactor({
    fromUnit,
    baseUnit,
    unitConversions,
  });

  const product = BigInt(quantityMilli) * numerator;
  if (product % denominator !== 0n) {
    throw new AppError(
      `Quantity cannot be converted exactly from ${fromUnit} to ${baseUnit} milli-units`,
      400,
      'INEXACT_UNIT_CONVERSION'
    );
  }

  const converted = product / denominator;
  if (converted === 0n) {
    throw new AppError('Converted quantity cannot be zero', 400, 'INVALID_QUANTITY');
  }
  if (converted > BigInt(Number.MAX_SAFE_INTEGER) || converted < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new AppError('Converted quantity exceeds safe integer range', 400, 'INVALID_QUANTITY');
  }

  return Number(converted);
}

module.exports = {
  RAW_MATERIAL_UNITS,
  WEIGHT_UNITS,
  isWeightUnit,
  parseDecimalToMilli,
  resolveConversionFactor,
  convertQuantityMilliToBase,
};
