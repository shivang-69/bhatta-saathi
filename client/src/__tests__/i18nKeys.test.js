import { describe, it, expect } from 'vitest';
import hi from '../i18n/hi.json';
import en from '../i18n/en.json';

function collectKeys(obj, prefix = '') {
  const keys = [];
  for (const key of Object.keys(obj).sort()) {
    const full = prefix ? `${prefix}.${key}` : key;
    if (obj[key] && typeof obj[key] === 'object' && !Array.isArray(obj[key])) {
      keys.push(...collectKeys(obj[key], full));
    } else {
      keys.push(full);
    }
  }
  return keys;
}

describe('i18n translation parity', () => {
  it('hi.json and en.json have the exact same keys', () => {
    const hiKeys = collectKeys(hi);
    const enKeys = collectKeys(en);
    expect(hiKeys).toEqual(enKeys);
  });

  it('roles.* keys match approved bilingual labels', () => {
    expect(hi.roles).toEqual({
      owner: 'मालिक',
      munshi: 'मुंशी',
      accountant: 'लेखाकार',
    });
    expect(en.roles).toEqual({
      owner: 'Owner',
      munshi: 'Supervisor',
      accountant: 'Accountant',
    });
  });
});
