const { paiseToRupeesString } = require('../utils/money');

describe('paiseToRupeesString (integer-only BigInt)', () => {
  test.each([
    [0, '0.00'],
    [5, '0.05'],
    [100, '1.00'],
    [45546, '455.46'],
    [99999999, '999999.99'],
    [-5, '-0.05'],
    [-100, '-1.00'],
    [-45546, '-455.46'],
    [-99999999, '-999999.99'],
  ])('formats %i paise as %s', (input, expected) => {
    expect(paiseToRupeesString(input)).toBe(expected);
  });

  test('rejects non-integer numbers', () => {
    expect(() => paiseToRupeesString(12.34)).toThrow(TypeError);
    expect(() => paiseToRupeesString(NaN)).toThrow(TypeError);
  });
});
