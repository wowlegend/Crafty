import { describe, it, expect } from 'vitest';
import { HOLD, shrineWaves, waveSpawnPoints, canStartHold, createHold, stepHold, holdProgress } from './shrineHold.ts';
import { MOB_TYPES } from '../game/mobTypes.ts';

const SITE = { key: '2_-6', x: 40, z: -88, tier: 0 };
const run = (ev, steps) => {
  let cur = ev;
  const seen = [];
  for (const s of steps) {
    const r = stepHold(cur, { alive: true, x: SITE.x, z: SITE.z, ...s });
    seen.push(r);
    if (r.outcome) return { cur: r.ev, seen, last: r };
    cur = r.ev;
  }
  return { cur, seen, last: seen[seen.length - 1] };
};
const ticks = (from, to, extra = {}) => { const out = []; for (let t = from; t <= to; t += 250) out.push({ now: t, ...extra }); return out; };

describe('holding the light', () => {
  it('inside the ring for the whole hold lights the shrine, at its end and not before', () => {
    const { seen, last } = run(createHold(SITE, 0), ticks(0, 45000));
    expect(last.outcome).toBe('lit');
    expect(seen.slice(0, -1).every((r) => r.outcome === null)).toBe(true);
    expect(seen.length).toBe(181);
  });

  it('wave 1 walks in at the start and wave 2 at 44% of the hold, each once', () => {
    const { seen } = run(createHold(SITE, 0), ticks(0, 45000));
    const due = seen.flatMap((r, i) => r.waves.map((w) => [w, i * 250]));
    expect(due).toEqual([[0, 0], [1, 20000]]);
    const ev = run(createHold(SITE, 0), [{ now: 0 }]).cur;
    expect(stepHold(ev, { now: 19799, x: SITE.x, z: SITE.z, alive: true }).waves).toEqual([]);
    expect(stepHold(ev, { now: 19800, x: SITE.x, z: SITE.z, alive: true }).waves).toEqual([1]);
  });

  it('2.9 s outside then back in holds; 3.0 s outside fails as left', () => {
    const out = { x: SITE.x + 13, z: SITE.z };
    const back = run(createHold(SITE, 0), [{ now: 1000, ...out }, { now: 3900, ...out }, { now: 4000 }, { now: 4100, ...out }, { now: 7000, ...out }]);
    expect(back.last.outcome).toBe(null);
    const gone = run(createHold(SITE, 0), [{ now: 1000, ...out }, { now: 4000, ...out }]);
    expect(gone.last).toMatchObject({ outcome: 'failed', reason: 'left' });
  });

  it('the ring is 12 m: 11.9 m out is inside, 12.1 m is outside', () => {
    expect(run(createHold(SITE, 0), [{ now: 0, x: SITE.x + 11.9 }, { now: 5000, x: SITE.x + 11.9 }]).last.outcome).toBe(null);
    expect(run(createHold(SITE, 0), [{ now: 0, x: SITE.x + 12.1 }, { now: 5000, x: SITE.x + 12.1 }]).last.outcome).toBe('failed');
  });

  it('a fallen player fails the hold, at the very end too', () => {
    const ev = createHold(SITE, 0);
    expect(stepHold(ev, { now: 10, x: SITE.x, z: SITE.z, alive: false })).toMatchObject({ outcome: 'failed', reason: 'fell' });
    expect(stepHold(ev, { now: 45000, x: SITE.x, z: SITE.z, alive: false })).toMatchObject({ outcome: 'failed', reason: 'fell' });
  });

  it('a hold that ends while the player is still within the grace is lit', () => {
    const { last } = run(createHold(SITE, 0), [{ now: 43000 }, { now: 44000, x: SITE.x + 15 }, { now: 45000, x: SITE.x + 15 }]);
    expect(last.outcome).toBe('lit');
  });

  it('never changes the hold it is handed', () => {
    const ev = createHold(SITE, 0);
    expect(Object.isFrozen(ev)).toBe(true);
    expect(() => stepHold(ev, { now: 2000, x: SITE.x + 20, z: SITE.z, alive: true })).not.toThrow();
    expect(ev.outsideSince).toBe(null);
    expect(ev.wavesSent).toBe(0);
  });

  it('the bar reads the share done', () => {
    const ev = createHold(SITE, 1000);
    expect(holdProgress(ev, 1000)).toBe(0);
    expect(holdProgress(ev, 23500)).toBe(0.5);
    expect(holdProgress(ev, 99999)).toBe(1);
  });
});

describe('the waves', () => {
  it('every tier 0..4 sends two waves of at most 4 hostile registry types', () => {
    let tiers = 0;
    for (let t = 0; t <= 4; t++) {
      const w = shrineWaves(t);
      expect(w).toHaveLength(2);
      for (const wave of w) {
        expect(wave.length).toBeGreaterThan(0);
        expect(wave.length).toBeLessThanOrEqual(4);
        for (const type of wave) expect(MOB_TYPES[type] && !MOB_TYPES[type].passive, type).toBe(true);
      }
      tiers += 1;
    }
    expect(tiers).toBe(5);
  });

  it('a farther tier sends a harder wave', () => {
    expect(shrineWaves(2)[1]).toContain('moss_brute');
    expect(shrineWaves(0)[1]).not.toContain('moss_brute');
  });

  it('arrival points are the same every hold, 16 to 20 m out, and apart', () => {
    const a = waveSpawnPoints(SITE.key, 1, 4, SITE.x, SITE.z);
    expect(waveSpawnPoints(SITE.key, 1, 4, SITE.x, SITE.z)).toEqual(a);
    for (const p of a) {
      const d = Math.hypot(p.x - SITE.x, p.z - SITE.z);
      expect(d).toBeGreaterThanOrEqual(16 - 1e-9);
      expect(d).toBeLessThanOrEqual(20 + 1e-9);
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
