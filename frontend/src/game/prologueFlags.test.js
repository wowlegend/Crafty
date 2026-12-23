import { describe, it, expect } from 'vitest';
import { prologueEligible } from './prologueFlags.ts';

describe('prologueEligible: who meets the cold Hearth', () => {
  it('a profile with no prologue flag and no old onboarding key, and nobody else', () => {
    expect(prologueEligible({ flag: null, legacyOnboarded: null })).toBe(true);
    for (const flag of ['started', 'done', 'x']) expect(prologueEligible({ flag, legacyOnboarded: null })).toBe(false);
    expect(prologueEligible({ flag: null, legacyOnboarded: '1' })).toBe(false);
  });
});
