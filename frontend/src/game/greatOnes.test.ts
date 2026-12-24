import { describe, expect, it } from 'vitest';
import { BALANCE, MOMENT_MS, PLATES, answered, eased, isDown, throughPlate, tips, type Plated } from './greatOnes.ts';
import { madeFor } from '../night/might.ts';
import { deriveMaxStats, levelAttributes } from './progression.ts';

/** Blows of `share` of its health each, one every `everyMs`, till it falls: how long that takes and the most that went in any one moment. */
function fight(share: number, everyMs: number) {
  const e: Plated = {}, log: [at: number, took: number][] = [];
  let left = 1, now = 1000;
  while (left > 1e-6 && now < 1e7) {
    const through = Math.min(left, throughPlate(e, share, left, now).through);
    left -= through; log.push([now, through]); now += everyMs;
  }
  // Its last plate has nothing behind it and may go at once.
  let most = 0;
  for (const [at] of log) { let n = 0, before = 1; for (const [t, d] of log) { if (t < at) before -= d; if (t >= at && t < at + 200) n += d; } if (before > 0.16) most = Math.max(most, n); }
  return { ms: now - everyMs - 1000, most };
}

describe('the hide of a great one', () => {
  it('no moment of blows takes more than about a tenth of it, however strong', () => {
    for (const share of [0.15, 0.6, 5]) expect(fight(share, 60).most, `blows of ${share}`).toBeLessThan(1.6 / PLATES);
    expect(fight(5, 60).ms, 'the strongest burst there is ends it at once').toBeGreaterThan(MOMENT_MS * (PLATES - 3));
  });
  it('takes nothing off steady blows of a fair blade', () => {
    const e: Plated = {};
    for (let i = 0; i < 40; i++) expect(throughPlate(e, 0.012, 1 - i * 0.012, 1000 + i * 320)).toMatchObject({ rang: 0, through: 0.012 });
  });
});

describe('its balance', () => {
  it('a handful of parries brings it down, it stands firm after, and it steadies when left alone', () => {
    const e: Parameters<typeof tips>[0] = { great: 'x', health: 1 } as never;
    let n = 0, now = 1000;
    while (!isDown(e, now) || n === 0 || (e.balance ?? 0) > 0) { n += 1; now += 1200; if (answered(e, 'parry', now)) break; if (n > 20) break; }
    expect(n).toBeGreaterThan(2);
    expect(n).toBeLessThan(7);
    const up = now + BALANCE.downMs + 1;
    expect(isDown(e, up)).toBe(false);
    expect(tips(e, 1, up), 'down again at once').toBe(false);
  });
  it('one that has beaten them is gentler each time, and never by half', () => {
    expect([undefined, 0].map(eased)).toEqual([1, 1]);
    expect(eased(1)).toBeLessThan(1);
    expect(eased(2)).toBeLessThan(eased(1));
    expect(eased(99)).toBeGreaterThan(0.5);
  });
});

describe('a great one made for who is there', () => {
  const hero = (level: number, weapon: string) => {
    const own = levelAttributes(level);
    return { level, equipment: { weapon }, weaponTemper: {}, getEffectiveAttributes: () => own, maxHealth: deriveMaxStats(level, own).maxHealth, fellTo: {} } as never;
  };
  it('is longer lived before a better sword, but not by all of it, and hits a hardier hero harder', () => {
    const spec = { blows: 100, share: 0.12 }, new_ = madeFor(hero(1, 'Wooden Sword'), [], spec, 'k'), old = madeFor(hero(14, 'Diamond Sword'), [], spec, 'k');
    expect(old.health).toBeGreaterThan(new_.health * 1.8);
    expect(old.damage).toBeGreaterThan(new_.damage);
  });
});
