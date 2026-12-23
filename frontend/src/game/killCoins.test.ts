import { describe, it, expect } from 'vitest';
import { killCoins } from './killCoins.ts';
import { killXP } from './killReward.ts';
import { MOB_TYPES } from './mobTypes.ts';
import { CRATE_PRICE } from './crates.ts';
import type { EliteRank } from './eliteRank.ts';

// What a night's kills are worth, in crates, over the types a night draws from by their own weights. A lord is a big one:
// the two that lead.
const HOSTILE = Object.keys(MOB_TYPES).filter((t) => !MOB_TYPES[t].passive && t !== 'moss_brute');
const mean = (types: string[], rank: EliteRank | null) => {
  const w = (t: string) => MOB_TYPES[t].weight ?? 1;
  return types.reduce((s, t) => s + killCoins(t, rank) * w(t), 0) / types.reduce((s, t) => s + w(t), 0);
};
const LEADERS = ['emberhusk', 'moss_brute'];

describe('what a night pays in coins', () => {
  it('an ordinary early night\'s kills pay about one crate, a blood moon\'s about three', () => {
    const ordinary = 12 * mean(HOSTILE, null) + killCoins('emberhusk', 'captain');
    expect(ordinary / CRATE_PRICE).toBeGreaterThan(0.8);
    expect(ordinary / CRATE_PRICE).toBeLessThan(1.3);
    for (const pack of [10, 14]) {
      const lords = LEADERS.map((t) => killCoins(t, 'bloodlord'));
      for (const lord of [Math.min(...lords), Math.max(...lords)]) {
        const blood = (pack * mean(HOSTILE, 'blood') + 3 * lord) / CRATE_PRICE;
        expect(blood, `${pack} and three lords at ${lord}`).toBeGreaterThan(2.3);
        expect(blood, `${pack} and three lords at ${lord}`).toBeLessThan(4.2);
      }
    }
  });

  it('every hostile the blood moon brings pays more than its plain kind, and a lord more than its followers', () => {
    for (const t of [...HOSTILE, 'moss_brute']) {
      expect(killCoins(t, 'blood'), t).toBeGreaterThan(killCoins(t));
      expect(killCoins(t, 'bloodlord'), t).toBeGreaterThan(killCoins(t, 'blood'));
    }
  });

  it('an animal and a Settler pay nothing at any rank, and the other ranks still follow their XP', () => {
    for (const t of ['pig', 'cow', 'villager']) for (const rank of [null, 'blood', 'bloodlord'] as const) expect(killCoins(t, rank)).toBe(0);
    expect(killCoins('zombie', 'captain')).toBe(Math.round(killXP('zombie', 'captain') / 9));
  });
});
