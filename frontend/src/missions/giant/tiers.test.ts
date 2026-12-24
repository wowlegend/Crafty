import { describe, expect, it } from 'vitest';
import { boltAt, stormLen } from './moves.ts';
import { REST_NIGHTS, TRICKS, giantAwakens, giantTier } from './tiers.ts';
import { NAME_TO_ID } from '../../data/items.js';

const upTo = Array.from({ length: 41 }, (_, n) => giantTier(n));

describe('the giant\'s rematches', () => {
  it('the first is the story\'s fight, as it is', () => {
    expect(giantTier(0)).toMatchObject({ tier: 0, health: 1, damage: 1, speed: 1, tricks: [], name: { key: 'giant.name' } });
    for (const junk of [NaN, -3, Infinity, undefined as unknown as number]) expect(giantTier(junk).tier).toBe(0);
  });

  it('each is tougher than the last and pays at least as much, and what can kill a player stops growing', () => {
    for (let n = 1; n < upTo.length; n++) {
      const a = upTo[n - 1]!, b = upTo[n]!;
      for (const k of ['health', 'damage', 'speed'] as const) expect(b[k], `${k} at ${n}`).toBeGreaterThanOrEqual(a[k]);
      expect(b.reward.xp).toBeGreaterThanOrEqual(a.reward.xp);
      expect(b.reward.coins).toBeGreaterThanOrEqual(a.reward.coins);
    }
    const last = upTo.at(-1)!;
    expect(last.speed).toBeLessThanOrEqual(1.25);
    expect(last.damage).toBeLessThanOrEqual(1.6);
  });

  it('learns one trick a tier, keeps them, and ends knowing them all', () => {
    expect(upTo.slice(0, 7).map((t) => t.tricks.length)).toEqual([0, 1, 2, 3, 4, 5, 5]);
    expect(giantTier(9).tricks).toEqual(TRICKS);
  });

  it('is named with the numeral that counts its fights', () => {
    expect(giantTier(1).name).toEqual({ key: 'giant.nameN', vars: { roman: 'II', n: 2 } });
    expect(giantTier(30).name.vars?.roman).toBe('31');
  });

  it('pays only what a bag knows', () => {
    for (const t of upTo) for (const [item, n] of t.reward.items) { expect(NAME_TO_ID, item).toHaveProperty([item]); expect(n).toBeGreaterThan(0); }
  });

  it('sleeps one night, and never for good', () => {
    expect(giantAwakens({ beaten: 0, nightCount: 0 })).toBe(true);
    expect(giantAwakens({ beaten: 1, lastNight: 12, nightCount: 12 })).toBe(false);
    expect(giantAwakens({ beaten: 1, lastNight: 12, nightCount: 12 + REST_NIGHTS })).toBe(true);
    expect(giantAwakens({ beaten: 3, nightCount: 4 }), 'a record with no night').toBe(true);
    expect(giantAwakens({ beaten: 3, lastNight: 40, nightCount: 4 }), 'a night still to come').toBe(true);
  });
});

it('a storm of bolts lights the sands up less than three times in any second, at every size', () => {
  for (let n = 7; n <= 12; n++) {
    const at = [...new Set(Array.from({ length: n }, (_, i) => boltAt(i)))];
    for (const t of at) expect(at.filter((o) => o >= t && o < t + 1).length).toBeLessThanOrEqual(3);
    expect(Math.max(...at)).toBeLessThan(stormLen(n) - 0.5);
  }
});
