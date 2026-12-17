import { describe, it, expect } from 'vitest';
import { prologueEligible, PROLOGUE_FLAG_KEY, LEGACY_ONBOARDED_KEY } from './prologueFlags.js';

describe('prologueEligible (W3-A D2; first-minute D5)', () => {
  const flags = [null, 'started', 'done', 'x'];
  const legacies = [null, '1'];
  const probes = [false, true];
  const rows = [];
  for (const flag of flags) for (const legacyOnboarded of legacies) for (const perfProbe of probes) rows.push({ flag, legacyOnboarded, perfProbe });

  it('the table holds every combination: 4 flags x 2 legacy x 2 probe = 16 rows', () => {
    expect(rows.length).toBe(16);
  });

  for (const row of rows) {
    const want = row.flag === null && row.legacyOnboarded === null && row.perfProbe === false;
    it(`${JSON.stringify(row)} -> ${want}`, () => {
      expect(prologueEligible(row)).toBe(want);
    });
  }

  it('names the two storage keys the profile is read from', () => {
    expect(PROLOGUE_FLAG_KEY).toBe('crafty_prologue_v1');
    expect(LEGACY_ONBOARDED_KEY).toBe('crafty_onboarded');
  });
});
