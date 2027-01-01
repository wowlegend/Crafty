import { describe, expect, it } from 'vitest';
import { missionHold } from '../missions/sites.ts';
import { seaAt } from '../sea/seaColumn.ts';
import { columnSurface } from './columnSurface.ts';
import { climateNoise, seedClimate } from './climate.ts';
import { landBeforeMissions, waveOf } from './heightAt.ts';
import { underLaw } from './law.ts';
import { SEA_LEVEL } from './oceanProfile.ts';
import { curlAt, fromWave, HALF, HIGH, SIZE, TALL, toWave, underWave, waveShape } from './standingWave.ts';
import { onWave, waveOver, waveStands } from './standingWaveHere.ts';
import { walkHere } from './wandererWalk.job.ts';
import { makeWorldNoise } from './worldNoise.ts';
import { WRECK_SQUARE_M, wreckIn } from './wrecks.ts';
import { FIRST_WORLD_SEED, FROZEN } from './worldSeed.ts';

const SEEDS = [FIRST_WORLD_SEED, ...Array.from({ length: 14 }, (_, i) => FIRST_WORLD_SEED - 12345 + (Math.imul(i + 31, 2654435761) >>> 0))], shape = waveShape();

describe('the wave that never fell', () => {
  it('stands in the water by the village and looks at it, clear of every mission', () => {
    let some = 0;
    for (const seed of SEEDS) {
      const { noise2D } = makeWorldNoise(seed), w = waveOf(noise2D), landAt = landBeforeMissions(noise2D);
      if (!w) continue;
      some++;
      const far = Math.hypot(w.x, w.z);
      expect(far).toBeGreaterThan(200);
      expect((-w.x * w.fx - w.z * w.fz) / far, 'it was going to the fire').toBeGreaterThan(0.75);
      let wet = 0, all = 0;
      for (let a = -80; a <= 80; a += 10) for (let b = -66; b <= 30; b += 8) {
        const [x, , z] = fromWave(w, [a, 0, b]).map(Math.round) as [number, number, number];
        all++; if (columnSurface(noise2D, x, z).groundY < SEA_LEVEL) wet++;
        expect(seaAt(noise2D, x, z, landAt)).toBeNull();
        expect(missionHold(noise2D, x, z, landAt)).toBeLessThan(0.5);
      }
      expect(wet / all).toBeGreaterThan(0.4);
    }
    expect(some).toBeGreaterThan(12);
    expect(waveOf(makeWorldNoise(underLaw(FIRST_WORLD_SEED, 'winter')).noise2D), 'it is home that it rose against').toBeNull();
  });

  it('has no rock in it, in a new world or in one from before', () => {
    let old = 0;
    for (const seed of SEEDS.slice(0, 6)) for (const from of [seed, seed - FROZEN]) {
      const { noise2D } = makeWorldNoise(from), w = waveOf(noise2D);
      if (w && from !== seed) old++;
      for (let a = -80; w && a <= 80; a += 5) for (let b = -40; b <= 30; b += 5) {
        const [x, , z] = fromWave(w, [a, 0, b]).map(Math.round) as [number, number, number];
        expect(columnSurface(noise2D, x, z).groundY - SEA_LEVEL, `${from}: ${a}, ${b}`).toBeLessThan(32);
      }
    }
    expect(old, 'worlds from before that have one').toBeGreaterThan(2);
  });

  it('is as high as a tower, hangs over in the middle and has a hall to walk through', () => {
    const { position, index, far, solid, normal, ice, drops } = shape;
    for (const a of [position, normal, ice]) expect(a.every(Number.isFinite)).toBe(true);
    let top = 0; for (let i = 1; i < position.length; i += 3) top = Math.max(top, position[i]!);
    expect(top).toBeGreaterThan((HIGH - 4) * TALL * SIZE); expect(top).toBeLessThan((HIGH + 8) * TALL * SIZE);
    expect([index.length / 3 < 42000, far.length / 3 < 3000, solid.length / 3 < 6000, drops < index.length]).toEqual([true, true, true, true]);
    expect([curlAt(-HALF), curlAt(-10), curlAt(40), curlAt(HALF)].map((c) => Math.round(c * 10) / 10)).toEqual([0, 0.5, 1, 0.1]);
    // Whoever stands in the hall has ice before and behind, and room over the head.
    const over = (a: number, b: number) => { let low = Infinity; for (let i = 0; i < position.length; i += 3) if (Math.hypot(position[i]! / SIZE - a, position[i + 2]! / SIZE - b) < 2.5 && position[i + 1]! > 1.5) low = Math.min(low, position[i + 1]!); return low; };
    expect(over(40, 18)).toBeGreaterThan(15); expect(over(40, 18)).toBeLessThan(HIGH * TALL * SIZE);
  });

  it('is shut all round down to the bed, so that nobody dives in under it', () => {
    const { position, solid, index, drops } = shape, key = (i: number) => [0, 1, 2].map((k) => Math.round(position[i * 3 + k]! * 100)).join();
    for (const faces of [solid, index.subarray(0, drops)]) {
      const open = new Map<string, number>();
      for (let t = 0; t < faces.length; t += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) { const i = faces[t + a]!, j = faces[t + b]!, name = [key(i), key(j)].sort().join(' '); open.set(name, (open.get(name) ?? 0) + 1); }
      const high = [...open].filter(([name, n]) => n === 1 && name.split(' ').some((p) => Number(p.split(',')[1]) > -2600 && Number(p.split(',')[1]) < -100));
      expect(high.length).toBeLessThan(6);
    }
  });

  it('has no wreck under it, and the giant goes round it', () => {
    for (const seed of SEEDS.slice(0, 5)) {
      seedClimate(seed);
      const w = waveOf(climateNoise())!, { path, long } = walkHere();
      for (let i = Math.floor((w.x - 200) / WRECK_SQUARE_M); i * WRECK_SQUARE_M < w.x + 200; i++) for (let j = Math.floor((w.z - 200) / WRECK_SQUARE_M); j * WRECK_SQUARE_M < w.z + 200; j++) { const ship = wreckIn(i, j, climateNoise()); if (ship) expect(underWave(w, ship.x, ship.z, 8)).toBe(false); }
      let least = Infinity;
      for (let m = 0; m < long; m++) { const x = path[m * 4]!, z = path[m * 4 + 1]!; least = Math.min(least, Math.hypot(x, z)); expect(underWave(w, x, z, 12), `${seed}: ${x}, ${z}`).toBe(false); }
      expect(least, 'nor does it tread on the village').toBeGreaterThan(115);
    }
  });

  it('lets no ship through, and none of the sea round it is shut', () => {
    const w = waveOf(makeWorldNoise(FIRST_WORLD_SEED).noise2D)!, at = (a: number, b: number) => { const [x, , z] = fromWave(w, [a, 0, b]); return onWave(x, z); };
    waveStands(w);
    expect([at(0, 0), at(60, -40), at(0, -74), at(0, -84), at(110, 0), at(0, 60)]).toEqual([true, true, true, false, false, false]);
    expect(waveOver(...(([x, , z]) => [x, z] as const)(fromWave(w, [0, 0, 47]))), 'nothing is set down through its floor').toBe(true);
    expect(toWave(w, ...(([x, , z]) => [x, z] as const)(fromWave(w, [12, 0, -7]))).a).toBeCloseTo(12);
    waveStands(null);
    expect(at(0, 0)).toBe(false);
  });
});
