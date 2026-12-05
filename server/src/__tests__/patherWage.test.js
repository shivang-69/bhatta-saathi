const { computePerThousandWagePaise } = require('../utils/wage');

describe('computePerThousandWagePaise', () => {
  test('computes exact integer half-up wages for edge quantities', () => {
    expect(computePerThousandWagePaise(0, 65000)).toBe(0);
    expect(computePerThousandWagePaise(1000, 0)).toBe(0);
    expect(computePerThousandWagePaise(1000, 65000)).toBe(65000);
    expect(computePerThousandWagePaise(1, 65000)).toBe(65);
    expect(computePerThousandWagePaise(999, 65000)).toBe(64935);
    expect(computePerThousandWagePaise(1001, 65000)).toBe(65065);
    // Half-up rounding: 1 * 500 / 1000 = 0.5 -> 1; 1 * 499 / 1000 = 0.499 -> 0
    expect(computePerThousandWagePaise(1, 500)).toBe(1);
    expect(computePerThousandWagePaise(1, 499)).toBe(0);
    // Large quantity without float precision loss
    expect(computePerThousandWagePaise(500000, 75000)).toBe(37500000);
  });

  test('rejects non-integer or negative inputs', () => {
    expect(() => computePerThousandWagePaise(-1, 65000)).toThrow();
    expect(() => computePerThousandWagePaise(10.5, 65000)).toThrow();
    expect(() => computePerThousandWagePaise(1000, -10)).toThrow();
    expect(() => computePerThousandWagePaise(1000, 650.5)).toThrow();
  });
});
