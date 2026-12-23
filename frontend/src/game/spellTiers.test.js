import { describe, it, expect } from 'vitest';
import { SPELL_TIERS, spellStatsAt } from './spellTiers.js';

describe('spellStatsAt', () => {
  it('stands at the highest row the level has reached', () => {
    const [one, two, three] = SPELL_TIERS.lightning;
    expect([1, 2, 3, 4, 5, 30].map((level) => spellStatsAt('lightning', level))).toEqual([one, one, two, two, three, three]);
  });

  it('reads a non-finite level as level 1, and a name that is no spell (a corrupt save) as null', () => {
    expect(spellStatsAt('fireball', NaN)).toBe(SPELL_TIERS.fireball[0]);
    for (const name of ['shield', 'constructor', 'toString', '__proto__', 'hasOwnProperty']) expect(spellStatsAt(name, 5), name).toBeNull();
  });
});
