import { describe, it, expect } from 'vitest';
import { rupeesToPaise, paiseToRupees, formatRupees, formatIndianNumber } from '../utils/money';

describe('money utility', () => {
  it('converts rupees to integer paise without floating-point drift', () => {
    expect(rupeesToPaise('500')).toBe(50000);
    expect(rupeesToPaise('19.99')).toBe(1999);
    expect(rupeesToPaise('100.5')).toBe(10050);
    expect(rupeesToPaise('0')).toBe(0);
    expect(rupeesToPaise('')).toBe(0);
    expect(rupeesToPaise('-250')).toBe(-25000);
  });

  it('rejects invalid rupee strings', () => {
    expect(() => rupeesToPaise('12.345')).toThrow();
    expect(() => rupeesToPaise('abc')).toThrow();
  });

  it('converts paise to rupees and formats Indian currency', () => {
    expect(paiseToRupees(50000)).toBe('500');
    expect(paiseToRupees(50050)).toBe('500.50');
    expect(paiseToRupees(-1999)).toBe('-19.99');

    expect(formatRupees(50000)).toBe('₹ 500');
    expect(formatRupees(125050)).toBe('₹ 1,250.50');
    expect(formatIndianNumber(120000)).toBe('1,20,000');
    expect(formatIndianNumber(5400)).toBe('5,400');
  });
});
