function paiseToRupeesString(paise) {
  if (typeof paise !== 'number' && typeof paise !== 'bigint') {
    throw new TypeError('paise must be a finite integer or bigint');
  }
  if (typeof paise === 'number' && !Number.isInteger(paise)) {
    throw new TypeError('paise must be an integer');
  }
  const big = typeof paise === 'bigint' ? paise : BigInt(paise);
  const negative = big < 0n;
  const abs = negative ? -big : big;
  const rupees = abs / 100n;
  const rem = abs % 100n;
  const remStr = rem < 10n ? `0${rem}` : String(rem);
  return `${negative ? '-' : ''}${rupees}.${remStr}`;
}

module.exports = {
  paiseToRupeesString,
};
