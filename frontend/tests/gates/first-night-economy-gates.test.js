import { describe, it, expect } from 'vitest';
import { ECONOMY_FIELDS, makeEconomy, economyReport, tickBeats } from '../../scripts/visual/_firstNight.mjs';

/**
 * THE FIRST HOUR'S ECONOMY, MEASURED (W3-A E1; scripts/visual/first-night.mjs --until level5 through _firstNight.mjs).
 * The runner reads the seam's night() each tick; what it keeps is pure, so it is driven here on readings whose answer is
 * known: each field its first reading, at the beat or the level it names; a field never reached is null and said so; a
 * field the seam never gave (undefined) fails the report, since the runner would then be measuring nothing.
 *
 * Mutation-Proof: via scripts/dev/mutate.sh; the mutants and their reds are in the commit that adds this file.
 * NOT CHECKED HERE: whether the seam's values are the store's (render/lookbookSeam.js night() reads them; one it lacks
 * reaches this report as undefined, which fails it), and the numbers themselves (the run, recorded in DECISIONS).
 */
const night = (o = {}) => ({ isDay: true, nightCount: 0, ember: 0, level: 1, coins: 0, forgeAffordable: [], siege: null, hearthLit: true, ...o });

function run(readings) {
  const e = makeEconomy();
  let prev = null;
  for (const [t, n, horns = 0] of readings) {
    const cur = { t, n, horns };
    e.tick(cur, tickBeats(prev, cur));
    prev = cur;
  }
  return e.close();
}

describe('the economy a run measures', () => {
  it('each field is its first reading, at the moment it names', () => {
    const f = run([
      [0, night({ forgeAffordable: [] })],
      [40, night({ level: 2, ember: 10, forgeAffordable: ['goods:chest', 'goods:glass'] })],
      [60, night({ level: 2, ember: 20, forgeAffordable: ['goods:glass'] })],
      [240, night({ level: 2, ember: 35, isDay: false, nightCount: 1 }), 1],
      [250, night({ level: 3, ember: 60, isDay: false, nightCount: 1, siege: { wave: 2 } }), 1],
      [300, night({ level: 3, ember: 72, isDay: false, nightCount: 1, siege: { wave: 3 } }), 1],
      [310, night({ level: 3, ember: 90, isDay: false, nightCount: 1, siege: { wave: 3 } }), 1],
      [480, night({ level: 4, coins: 55, nightCount: 1 }), 1],
      [700, night({ level: 5, coins: 80, nightCount: 1 }), 1],
      [720, night({ level: 6, coins: 99, nightCount: 1 }), 1],
    ]);
    expect(f).toEqual({
      emberAtHorn: 35, emberAtWave3: 72, secToLevel2: 40, secToLevel5: 700, coinsAtDawn: 55, coinsAtLevel5: 80,
      firstForgeOffer: { id: 'goods:chest', t: 40 },
    });
    expect(economyReport(f).ok).toBe(true);
  });

  it('a field never reached is null, said so, and still a measurement', () => {
    const f = run([[0, night()], [30, night({ level: 2 })]]);
    expect(f.secToLevel2).toBe(30);
    for (const k of ECONOMY_FIELDS.filter((x) => x !== 'secToLevel2')) expect(f[k], k).toBeNull();
    const r = economyReport(f);
    expect(r.ok).toBe(true);
    expect(r.lines.find((l) => l.includes('secToLevel5'))).toMatch(/not reached/);
  });

  it('a field the seam never gave fails the report, by name', () => {
    const f = run([
      [0, night({ coins: undefined })],
      [240, night({ isDay: false, nightCount: 1, coins: undefined }), 1],
      [480, night({ nightCount: 1, coins: undefined }), 1],
    ]);
    const r = economyReport(f);
    expect(r.ok, 'a dawn read with no coins passed').toBe(false);
    expect(r.missing).toEqual(['coinsAtDawn']);
    expect(r.lines[0]).toMatch(/^ok/);
    expect(r.lines.find((l) => l.includes('coinsAtDawn'))).toMatch(/^MISS .*never measured/);
    expect(economyReport({}).missing).toEqual([...ECONOMY_FIELDS]);
    expect(economyReport(null).ok).toBe(false);
  });
});
