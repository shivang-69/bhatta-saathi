const crypto = require('crypto');

const TRIVIAL_PATTERNS = new Set(['1212', '2121', '1122', '2580', '0852']);

function isTrivialPin(pin) {
  if (typeof pin !== 'string' || !/^\d{4}$/.test(pin)) return true;
  if (/^(\d)\1{3}$/.test(pin)) return true; // 0000, 1111, ...
  if (/^(\d{2})\1$/.test(pin)) return true; // 1212, 2121, 0101, ...
  if (TRIVIAL_PATTERNS.has(pin)) return true; // 1122, 2580, 0852, etc.
  const digits = pin.split('').map(Number);
  const inc = digits.every((d, i) => i === 0 || d === digits[i - 1] + 1);
  const dec = digits.every((d, i) => i === 0 || d === digits[i - 1] - 1);
  return inc || dec;
}

function generateSecurePin() {
  let pin;
  do {
    pin = String(crypto.randomInt(0, 10000)).padStart(4, '0');
  } while (isTrivialPin(pin));
  return pin;
}

module.exports = {
  isTrivialPin,
  generateSecurePin,
};
