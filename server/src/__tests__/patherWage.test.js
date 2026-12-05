const { computePatherWagePaise } = require('../utils/patherWage');

describe('computePatherWagePaise', () => {
  test('computes exact integer half-up wages for edge quantities', () => {
    expect(computePatherWagePaise(0, 65000)).toBe(0);
    expect(computePatherWagePaise(1000, 0)).toBe(0);
    expect(computePatherWagePaise(1000, 65000)).toBe(65000);
    expect(computePatherWagePaise(1, 65000)).toBe(65);
    expect(computePatherWagePaise(999, 65000)).toBe(64935);
    expect(computePatherWagePaise(1001, 65000)).toBe(65065);
    // Half-up rounding: 1 * 500 / 1000 = 0.5 -> 1; 1 * 499 / 1000 = 0.499 -> 0
    expect(computePatherWagePaise(1, 500)).toBe(1);
    expect(computePatherWagePaise(1, 499)).toBe(0);
    // Large quantity without float precision loss
    expect(computePatherWagePaise(500000, 75000)).toBe(37500000);
  });

  test('rejects non-integer or negative inputs', () => {
    expect(() => computePatherWagePaise(-1, 65000)).toThrow();
    expect(() => computePatherWagePaise(10.5, 65000)).toThrow();
    expect(() => computePatherWagePaise(1000, -10)).toThrow();
    expect(() => computePatherWagePaise(1000, 650.5)).toThrow();
  });
});
