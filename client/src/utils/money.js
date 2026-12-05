/**
 * Integer-safe currency conversion between Rupees (UI) and Paise (API).
 * Never uses floating point multiplication for money.
 */

export function rupeesToPaise(input) {
  if (input === null || input === undefined) return 0;
  const raw = String(input).trim().replace(/,/g, '');
  if (!raw) return 0;
  if (!/^-?\d+(\.\d{1,2})?$/.test(raw)) {
    throw new Error('Invalid rupee amount');
  }
  const negative = raw.startsWith('-');
  const unsigned = negative ? raw.slice(1) : raw;
  const [wholePart, fracPart = ''] = unsigned.split('.');
  const paddedFrac = (fracPart + '00').slice(0, 2);
  const paise = parseInt(wholePart, 10) * 100 + parseInt(paddedFrac, 10);
  return negative ? -paise : paise;
}

export function paiseToRupees(paise) {
  const intPaise = Number.isInteger(paise) ? paise : Math.trunc(Number(paise) || 0);
  const negative = intPaise < 0;
  const abs = Math.abs(intPaise);
  const whole = Math.floor(abs / 100);
  const rem = abs % 100;
  const sign = negative ? '-' : '';
  if (rem === 0) return `${sign}${whole}`;
  return `${sign}${whole}.${String(rem).padStart(2, '0')}`;
}

export function formatIndianNumber(value) {
  const num = Number.isInteger(value) ? value : Math.trunc(Number(value) || 0);
  return num.toLocaleString('en-IN');
}

export function formatRupees(paise) {
  const intPaise = Number.isInteger(paise) ? paise : Math.trunc(Number(paise) || 0);
  const negative = intPaise < 0;
  const abs = Math.abs(intPaise);
  const whole = Math.floor(abs / 100);
  const rem = abs % 100;
  const formattedWhole = whole.toLocaleString('en-IN');
  const suffix = rem === 0 ? '' : `.${String(rem).padStart(2, '0')}`;
  return `${negative ? '-' : ''}₹ ${formattedWhole}${suffix}`;
}

export function computePerThousandPaise(quantity, ratePerThousandPaise) {
  const q = BigInt(Math.trunc(Number(quantity) || 0));
  const r = BigInt(Math.trunc(Number(ratePerThousandPaise) || 0));
  if (q <= 0n || r <= 0n) return 0;
  return Number((q * r + 500n) / 1000n);
}
