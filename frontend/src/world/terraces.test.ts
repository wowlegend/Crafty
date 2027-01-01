import { describe, expect, it } from 'vitest';
import { BLOCK_ID } from './blockIds.ts';
import { columnSurface } from './columnSurface.ts';
import { waterOf } from './fields.job.ts';
import { seedClimate } from './climate.ts';
import { computeHeight, fieldsAbout, fieldsWithin, landBeforeMissions } from './heightAt.ts';
import { underLaw } from './law.ts';
import { fieldAt, REACH, spillsOf, type Terrace } from './terraces.ts';
import { treelessAt } from './treeless.ts';
import { makeWorldNoise } from './worldNoise.ts';
import { CARVED, FIRST_WORLD_SEED, FROZEN, SPRINGS, STACKED, TERRACED } from './worldSeed.ts';
import { savedSeed } from './worldMint.ts';
import { missionHold } from '../missions/sites.ts';
import { seaAt } from '../sea/seaColumn.ts';
import { seaClearHere } from '../sea/seaClear.ts';

const first = makeWorldNoise(FIRST_WORLD_SEED).noise2D;
const home = (noise: typeof first) => fieldsWithin(noise, 0, 0, 560)[0];
const here = home(first)!;
/** Every column of a hillside of fields. */
function* columns(t: Terrace, m = 130) { for (let x = t.x - m; x <= t.x + m; x++) for (let z = t.z - m; z <= t.z + m; z++) yield [x, z] as const; }

const SEEDS = Array.from({ length: 40 }, (_, i) => CARVED + SPRINGS + STACKED + FROZEN + TERRACED + (Math.imul(i + 31, 2654435761) >>> 0));

describe('terraced fields', () => {
  it('lie a few minutes from the Hearth in four new worlds of five, and in none from before', () => {
    const found = SEEDS.map((seed) => home(makeWorldNoise(seed).noise2D));
    expect(found.filter(Boolean).length).toBeGreaterThan(29);
    for (const t of [here, ...found]) if (t) expect(Math.hypot(t.x, t.z)).toBeGreaterThan(260);
    const old = makeWorldNoise(FIRST_WORLD_SEED - TERRACED).noise2D;
    expect(fieldsWithin(old, 0, 0, 2000)).toEqual([]);
    expect(computeHeight(old, here.x, here.z + 60).baseHeight).not.toBe(computeHeight(first, here.x, here.z + 60).baseHeight);
  });

  it('hold their water: round each field there is a bank, but where it runs over into the next', () => {
    const spills = spillsOf(first, here), water = new Map<string, number>(), ground = new Map<string, number>();
    for (const [x, z] of columns(here)) { const { y, water: w } = fieldAt(first, here, x, z, computeHeight(first, x, z).baseHeight); ground.set(`${x} ${z}`, y); if (w) water.set(`${x} ${z}`, w); }
    expect(water.size).toBeGreaterThan(7000);
    expect(new Set(water.values()).size).toBeGreaterThan(8);
    expect(spills.length).toBeGreaterThan(20);
    let leaks = 0;
    for (const [at, high] of water) {
      const [x, z] = at.split(' ').map(Number) as [number, number];
      if (spills.some((s) => Math.hypot(s.x - x, s.z - z) < 5)) continue;
      // Three metres on in any direction there is more of the same water, or something has stood higher on the way.
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const way = [1, 2, 3].map((k) => `${x + a * k} ${z + b * k}`);
        if (!way.some((k) => water.get(k) === high || (ground.get(k) ?? 99) > high)) leaks++;
      }
    }
    expect(leaks).toBe(0);
  });

  it('are one thing to whoever asks for a column: its ground, its block, its water; and no tree and no shrine stands in them', () => {
    let wet = 0, sown = 0, trees = 0;
    seedClimate(FIRST_WORLD_SEED);
    for (const [x, z] of columns(here, 100)) {
      if ((x + z) % 7) continue;
      const s = columnSurface(first, x, z), { y, water, kind, much } = fieldAt(first, here, x, z, 50);
      if (!water || much < 1) continue;
      wet++;
      expect(Math.abs(s.groundY - y)).toBeLessThan(0.01);
      if (kind === 1) { sown++; expect(s.surfaceBlock).toBe(s.biome.surfaceBlock); } else expect(s.surfaceBlock).toBe(BLOCK_ID.dirt);
      if (treelessAt(first, x, z)) trees++;
    }
    expect(sown).toBeGreaterThan(50);
    expect(trees).toBe(wet);
    expect(seaClearHere(here.x + 40, here.z)).toBe(true);
    expect(fieldsAbout(first, 0, 0)).toBeNull();
  });

  it('draw their water and their walls in two small shapes', () => {
    seedClimate(FIRST_WORLD_SEED);
    const { index, own, position, walls } = waterOf(here);
    expect(index.length / 3).toBeLessThan(9000);
    expect(walls.index.length / 3).toBeLessThan(30000);
    for (const a of [own, position, walls.position, walls.normal, walls.own]) expect(a.every(Number.isFinite)).toBe(true);
    // The first strip of water looks up, and so does the first stone one walks on.
    const up = (p: Float32Array, i: Uint32Array, tri: number) => { const [a, b, c] = [0, 1, 2].map((k) => i[tri * 3 + k]! * 3) as [number, number, number]; return (p[b + 2]! - p[a + 2]!) * (p[c]! - p[a]!) - (p[b]! - p[a]!) * (p[c + 2]! - p[a + 2]!); };
    for (let tri = 0; tri < 400; tri++) expect(up(position, index, tri)).toBeGreaterThan(0);
    for (let tri = 2; tri < 400; tri += 8) expect(up(walls.position, walls.index, tri)).toBeGreaterThan(0);
    // Afar they are a fraction of that, and go as far: whatever the near ones stand on, the far ones pass within a few steps.
    expect(walls.far.length).toBeLessThan(walls.index.length / 4);
    const posts = new Set(walls.far), stands = [...new Set(walls.index)].filter((v) => v % 5 === 0);
    expect(stands.every((v) => [-15, -10, -5, 0, 5, 10, 15].some((k) => posts.has(v + k)))).toBe(true);
  });

  it('end before the sea and before anything that somebody built, and are whole', () => {
    for (const seed of SEEDS) {
      const { noise2D } = makeWorldNoise(seed), t = home(noise2D), landAt = landBeforeMissions(noise2D);
      if (!t) continue;
      for (let dx = -200; dx <= 200; dx += 5) for (let dz = -200; dz <= 200; dz += 5) {
        const x = t.x + dx, z = t.z + dz;
        if (Math.hypot(dx, dz) >= REACH || fieldAt(noise2D, t, x, z, 0).much === 0) continue;
        expect([seaAt(noise2D, x, z, landAt), missionHold(noise2D, x, z, landAt) > 0.5, fieldsAbout(noise2D, x, z) === t]).toEqual([null, false, true]);
      }
      for (let a = 0; a < 360; a += 3) expect(fieldAt(noise2D, t, t.x + Math.sin(a / 57.3) * (REACH - 1), t.z + Math.cos(a / 57.3) * (REACH - 1), 0).much).toBe(0);
    }
  });

  it('are laid out for a new world alone: a saved one keeps its land, its caves and its ruins', () => {
    const was = FIRST_WORLD_SEED - TERRACED;
    expect(savedSeed({ worldSeed: was }, []).worldSeed).toBe(was);
    expect(savedSeed({ worldSeed: FIRST_WORLD_SEED }, [[`${here.x}_60_${here.z}`, BLOCK_ID.stone]]).worldSeed).toBe(FIRST_WORLD_SEED);
  });

  it('lie in the same place in every season but under the flood and on the floor of salt', () => {
    for (const law of ['winter', 'night', 'caps'] as const) expect(home(makeWorldNoise(underLaw(FIRST_WORLD_SEED, law)).noise2D)).toMatchObject({ x: here.x, z: here.z });
    for (const seed of SEEDS) expect(home(makeWorldNoise(underLaw(seed, 'winter')).noise2D), `${seed}`).toEqual(home(makeWorldNoise(seed).noise2D)); // though no wave stands there (standingWave.ts)
    for (const law of ['flood', 'mirror'] as const) expect(home(makeWorldNoise(underLaw(FIRST_WORLD_SEED, law)).noise2D)).toBeUndefined();
  });
});
