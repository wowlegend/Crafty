import { describe, it, expect } from 'vitest';
import { HOLD, shrineWaves, waveSpawnPoints, canStartHold, createHold, stepHold, keeperOf } from './shrineHold.js';
import { MOB_TYPES } from '../game/mobTypes.js';

const SITE = { key: '2_-6', x: 40, z: -88, tier: 0 };
const run = (ev, steps) => {
  let cur = ev;
  const seen = [];
  for (const s of steps) {
    const r = stepHold(cur, { alive: true, x: SITE.x, z: SITE.z, standing: 3, keeper: false, ...s });
    seen.push(r);
    if (r.outcome) return { cur: r.ev, seen, last: r };
    cur = r.ev;
  }
  return { cur, seen, last: seen[seen.length - 1] };
};
/** A hold with its last wave standing. */
const atLast = () => run(createHold(SITE, 0), [{ now: 0 }, { now: 100, standing: 0 }, { now: 1700, standing: 0 }, { now: 1800, standing: 0 }, { now: 3400, standing: 0 }]).cur;

describe('holding the light', () => {
  it('a wave comes a breath after the one before is all but down, and the last to an empty ring', () => {
    const r = run(createHold(SITE, 0), [
      { now: 0 }, { now: 5000, standing: 2 }, { now: 9000, standing: 1 }, { now: 10599, standing: 1 }, { now: 10600, standing: 1 },
      { now: 15000, standing: 1 }, { now: 18000, standing: 1 }, { now: 19000, standing: 0 }, { now: 20600, standing: 0 },
    ]);
    expect(r.seen.map((s) => s.waves)).toEqual([[0], [], [], [], [1], [], [], [], [2]]);
  });

  it('and whoever is left, once the one before has had its time', () => {
    const r = run(createHold(SITE, 0), [{ now: 0 }, { now: HOLD.longestMs - 1 }, { now: HOLD.longestMs }, { now: 2 * HOLD.longestMs }]);
    expect(r.seen.map((s) => s.waves)).toEqual([[0], [], [1], [2]]);
  });

  it('is lit the moment its keeper falls, whoever else stands, and never by waiting', () => {
    const ev = atLast();
    expect(ev.wave).toBe(HOLD.waves);
    expect(run(ev, [{ now: 500000, keeper: true, standing: 1 }]).last.outcome).toBe(null);
    expect(run(ev, [{ now: 5000, keeper: false, standing: 2 }]).last.outcome).toBe('lit');
  });

  it('outside for less than the grace holds; the whole of it fails as left', () => {
    const out = { x: SITE.x + HOLD.defendRadius + 1, z: SITE.z }, g = HOLD.graceMs;
    const back = run(createHold(SITE, 0), [{ now: 1000, ...out }, { now: 900 + g, ...out }, { now: 1000 + g }, { now: 1100 + g, ...out }, { now: 1000 + 2 * g, ...out }]);
    expect(back.last.outcome).toBe(null);
    const gone = run(createHold(SITE, 0), [{ now: 1000, ...out }, { now: 1000 + g, ...out }]);
    expect(gone.last).toMatchObject({ outcome: 'failed', reason: 'left' });
  });

  it('a fallen player fails the hold, at the very end too', () => {
    expect(run(createHold(SITE, 0), [{ now: 10, alive: false }]).last).toMatchObject({ outcome: 'failed', reason: 'fell' });
    expect(run(atLast(), [{ now: 45000, alive: false }]).last).toMatchObject({ outcome: 'failed', reason: 'fell' });
  });

  it('never changes the hold it is handed', () => {
    const ev = createHold(SITE, 0);
    expect(Object.isFrozen(ev)).toBe(true);
    expect(() => run(ev, [{ now: 2000, x: SITE.x + 20 }])).not.toThrow();
    expect(ev).toMatchObject({ outsideSince: null, wave: 0 });
  });
});

describe('the waves', () => {
  it('every tier 0..4 sends three waves of at most 4 hostile registry types, and a keeper of a hostile one', () => {
    for (let t = 0; t <= 4; t++) {
      const w = shrineWaves(t);
      expect(w).toHaveLength(HOLD.waves);
      for (const wave of [...w, [keeperOf(SITE.key, t).type]]) {
        expect(wave.length).toBeGreaterThan(0);
        expect(wave.length).toBeLessThanOrEqual(4);
        for (const type of wave) expect(MOB_TYPES[type] && !MOB_TYPES[type].passive, type).toBe(true);
      }
    }
  });

  it('a farther tier sends a harder wave, and a shrine has the same keeper every time', () => {
    expect(shrineWaves(2)[1]).toContain('moss_brute');
    expect(shrineWaves(0)[1]).not.toContain('moss_brute');
    expect(keeperOf(SITE.key, 1)).toBe(keeperOf(SITE.key, 1));
  });

  it('arrival points are the same every hold, past the ring, and apart', () => {
    const a = waveSpawnPoints(SITE.key, 1, 4, SITE.x, SITE.z);
    expect(waveSpawnPoints(SITE.key, 1, 4, SITE.x, SITE.z)).toEqual(a);
    for (const p of a) {
      const d = Math.hypot(p.x - SITE.x, p.z - SITE.z);
      expect(d).toBeGreaterThanOrEqual(HOLD.spawnRing[0] - 1e-9);
      expect(d).toBeLessThanOrEqual(HOLD.spawnRing[1] + 1e-9);
      expect(d).toBeGreaterThan(HOLD.defendRadius);
    }
    for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) {
      expect(Math.hypot(a[i].x - a[j].x, a[i].z - a[j].z)).toBeGreaterThan(8);
    }
    expect(waveSpawnPoints(SITE.key, 0, 4, SITE.x, SITE.z)).not.toEqual(a);
  });
});

describe('starting a hold', () => {
  const ok = { isAlive: true, shrineHold: null, litShrines: [], bossActive: false };
  it('starts within the start radius of an unlit shrine', () => {
    expect(canStartHold(ok, SITE, SITE.x + HOLD.startRadius - 0.1, SITE.z)).toEqual({ ok: true });
  });
  it.each([
    ['dead', { isAlive: false }, 0],
    ['busy', { shrineHold: { key: '0_0' } }, 0],
    ['lit', { litShrines: [SITE.key] }, 0],
    ['dragon', { bossActive: true }, 0],
    ['far', {}, HOLD.startRadius + 0.1],
  ])('refuses as %s', (reason, patch, dx) => {
    expect(canStartHold({ ...ok, ...patch }, SITE, SITE.x + dx, SITE.z)).toEqual({ ok: false, reason });
  });
});
