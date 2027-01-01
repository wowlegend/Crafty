import { BufferAttribute, BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { missionHold } from '../missions/sites.ts';
import { seaAt } from '../sea/seaColumn.ts';
import { columnSurface } from './columnSurface.ts';
import { climateNoise, seedClimate, surfaceBlockAt, surfaceBlockUnderfoot } from './climate.ts';
import { chunkTrees, FAR_TREE_STRIDE, tileTrees, TREE_TILE, without } from './farTrees.ts';
import { bayIn } from './frozenBays.ts';
import { grottoIn } from './grottos.ts';
import { landBeforeMissions, waveOf } from './heightAt.ts';
import { underLaw } from './law.ts';
import { SEA_LEVEL } from './oceanProfile.ts';
import { curlAt, fromWave, HALF, HIGH, inWave, SIZE, TALL, toWave, underWave, WAVE_REACH, waveShape, type Wave } from './standingWave.ts';
import { job, type FoundWave } from './standingWave.job.ts';
import { onWave, waveOver, waveStands } from './standingWaveHere.ts';
import { inStone } from './structureColliders.ts';
import { walkHere } from './wandererWalk.job.ts';
import { makeWorldNoise } from './worldNoise.ts';
import { WRECK_SQUARE_M, wreckIn } from './wrecks.ts';
import { FIRST_WORLD_SEED, FROZEN, TERRACED } from './worldSeed.ts';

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

  it('knows what is in its ice: what is solid there, and not the air under its lip', () => {
    const w: Wave = { x: 100, z: -50, fx: 0.6, fz: -0.8 }, solid = new BufferGeometry();
    solid.setAttribute('position', new BufferAttribute(shape.position, 3)); solid.setIndex(new BufferAttribute(shape.solid, 1));
    let inIt = 0, out = 0, wrong = 0;
    for (let a = -92; a < 93; a += 5.3) for (let b = -70; b < 52; b += 4.7) for (let y = -10; y < 50; y += 5.1) {
      const [x, h, z] = fromWave(w, [a, y, b]), is = inWave(w, x, h, z);
      if (is !== (underWave(w, x, z) && inStone(solid, [w.x, SEA_LEVEL, w.z], Math.atan2(w.fx, w.fz), { x, y: h, z }))) wrong++; else if (is) inIt++; else out++;
    }
    expect(inIt).toBeGreaterThan(1500); expect(out).toBeGreaterThan(1500); expect(wrong / (inIt + out)).toBeLessThan(0.01);
  });

  it('has no grotto and no frozen bay shut in it', () => {
    let some = 0;
    for (const seed of [203467118785, 31337652686, 32846741074]) { // where each would stand in it
      seedClimate(seed);
      const w = waveOf(climateNoise())!;
      for (let i = -2; i < 2; i++) for (let j = -2; j < 2; j++) for (const it of [grottoIn(i, j, surfaceBlockUnderfoot, climateNoise()), bayIn(i, j, surfaceBlockUnderfoot, w)]) if (it) { some++; expect(underWave(w, it.x, it.z, 10), `${seed}: ${it.x}, ${it.z}`).toBe(false); }
    }
    expect(some).toBeGreaterThan(2);
  });

  it('gives way to the trail of the lost pup', () => {
    const found = (seed: number) => { let it: FoundWave | null = null; job({ seed }, (told) => { it = told as FoundWave; }); return it!.wave; };
    expect(found(FIRST_WORLD_SEED)).not.toBeNull();
    for (const seed of [32830257696, 204258155997, 203008044997]) expect(found(seed), `${seed}`).toBeNull();
  });

  it('has no tree in it in a world that was made since there is one, and moves none in one from before', () => {
    const shut = (seed: number) => {
      const { noise2D } = makeWorldNoise(seed), w = waveOf(noise2D)!, from = (v: number) => Math.floor((v - WAVE_REACH) / 16), to = (v: number) => Math.floor((v + WAVE_REACH) / 16);
      let n = 0;
      for (let cx = from(w.x); cx <= to(w.x); cx++) for (let cz = from(w.z); cz <= to(w.z); cz++) chunkTrees(noise2D, seed, cx, cz, (x, y, z) => { if (inWave(w, x, y + 0.15, z)) n++; });
      return n;
    };
    expect(shut(FIRST_WORLD_SEED)).toBe(0); expect(shut(FIRST_WORLD_SEED - FROZEN - TERRACED)).toBeGreaterThan(0);
  });

  it('leaves those that stand in it in an old world out of the far woods', () => {
    const seed = FIRST_WORLD_SEED - FROZEN - TERRACED, { noise2D } = makeWorldNoise(seed), w = waveOf(noise2D)!, inIt = (x: number, y: number, z: number) => inWave(w, x, y, z);
    let gone = 0;
    for (let tx = -4; tx < 0; tx++) for (let tz = -3; tz < 1; tz++) {
      if (Math.hypot((tx + 0.5) * TREE_TILE - w.x, (tz + 0.5) * TREE_TILE - w.z) > WAVE_REACH) continue;
      const all = tileTrees(noise2D, seed, tx, tz), left = without(all, inIt);
      gone += all.count - left.count;
      expect(left.data).toHaveLength(left.count * FAR_TREE_STRIDE); expect(all.kept - left.kept).toBeLessThanOrEqual(all.count - left.count); expect(without(left, inIt)).toBe(left);
    }
    expect(gone).toBeGreaterThan(0);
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
    expect(toWave(w, ...(([x, , z]) => [x, z] as const)(fromWave(w, [12, 0, -7]))).a).toBeCloseTo(12);
    waveStands(null);
    expect(at(0, 0)).toBe(false);
  });

  it('has nothing set down or dug in it or through it, and leaves the land that comes up beside it', () => {
    seedClimate(FIRST_WORLD_SEED);
    const w = waveOf(climateNoise())!, near = (b: number, dry: number) => { for (let a = -80; a <= 80; a++) { const [x, , z] = fromWave(w, [a, 0, b]).map(Math.floor) as [number, number, number], y = surfaceBlockAt(x, z).surfaceY; if (dry ? y > SEA_LEVEL + dry : y < SEA_LEVEL - 4) return { x, y, z }; } throw new Error('no such place'); };
    waveStands(w);
    const sea = near(0, 0), hill = near(44, 3);
    expect([sea.y, sea.y + 1, SEA_LEVEL + 20, 120].map((y) => waveOver(sea.x, y, sea.z))).toEqual([true, true, true, true]);
    expect([hill.y, hill.y + 1, SEA_LEVEL - 6].map((y) => waveOver(hill.x, y, hill.z)), 'but what is deeper in that hill than the ice is under it').toEqual([false, false, true]);
    waveStands(null);
    expect(waveOver(sea.x, sea.y, sea.z)).toBe(false);
  });
});
