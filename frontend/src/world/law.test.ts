import { afterEach, describe, expect, it } from 'vitest';
import { bend, lawOf, strokeAt, underLaw, WADES_M } from './law.ts';
import { shoalIn } from './shoals.ts';
import { climateNoise, lawHere, seedClimate, surfaceBlockAt, surfaceBlockUnderfoot } from './climate.ts';
import { columnSurface } from './columnSurface.ts';
import { SEA_LEVEL } from './oceanProfile.ts';
import { plantChunk, treeCells } from './treePlanting.ts';
import { capOf } from './caps.ts';
import { greatTreesAround } from '../render/trees/greatTrees.ts';
import { pupSite } from '../missions/pup/where.ts';
import { makeWorldNoise, vegRandom } from './worldNoise.ts';
import { BIOMES } from './biomeTable.ts';
import type { Mob } from '../ecs/entity.ts';
import { staysAshore } from '../systems/shore.ts';
import { ICE_FACE } from './frozenBays.ts';
import { openWaterHere } from './openWater.ts';
import { overIce } from './winterIce.ts';
import { LAIR_SITE } from './wilds.ts';
import { FIRST_WORLD_SEED, LAW_STEP, resolveWorldSeed } from './worldSeed.ts';
import { solarPhase } from '../render/colourScript.ts';
import { neverDay } from '../render/mood.ts';
import { swellShare } from './waterSwell.ts';
import { updraftAt } from '../travel/updrafts.ts';

afterEach(() => seedClimate(FIRST_WORLD_SEED));

describe('a land under a law', () => {
  it('has the law in its seed, and the same land with none under it', () => {
    const seed = underLaw(FIRST_WORLD_SEED, 'winter');
    expect(lawOf(seed)).toBe('winter');
    expect(lawOf(FIRST_WORLD_SEED)).toBe('none');
    expect(underLaw(seed, 'none')).toBe(FIRST_WORLD_SEED);
    expect(resolveWorldSeed(seed)).toBe(seed);
    expect(Number.isSafeInteger(seed) && seed < 100 * LAW_STEP).toBe(true);
  });

  it('is snowed in from end to end by the long winter, on the same hills', () => {
    const tops = (seed: number) => { seedClimate(seed); const out = []; for (let x = -900; x <= 900; x += 60) for (let z = -900; z <= 900; z += 60) out.push(surfaceBlockUnderfoot(x, z)); return out; };
    const plain = tops(FIRST_WORLD_SEED), white = tops(underLaw(FIRST_WORLD_SEED, 'winter'));
    expect(lawHere()).toBe('winter');
    const dry = white.filter((s) => !s.isWater);
    expect(dry.filter((s) => s.surfaceBlock === BIOMES.desert.surfaceBlock)).toEqual([]);
    expect([...new Set(white.map((s) => s.biome))].sort()).toEqual(['snow', 'taiga']);
    const snowy = (all: typeof white) => all.filter((s) => s.biome === 'snow').length / all.length;
    expect(snowy(white)).toBeGreaterThan(0.75);
    expect(snowy(plain)).toBeLessThan(0.4);
    // The hills stand where they stood: what somebody knows of a land, they know of it under a law too. A marsh is the one ground a climate makes.
    expect(white.filter((s, i) => Math.abs(s.groundY - plain[i].groundY) > 0.01).length / white.length).toBeLessThan(0.02);
  });

  it('bears monsters, pets and whoever leaps on the ice of the long winter, and nobody who has got under it', () => {
    const sea = () => { for (let x = 0; x < 2000; x += 40) if (surfaceBlockUnderfoot(x, 300).groundY < SEA_LEVEL - 6) return x; return NaN; };
    seedClimate(underLaw(FIRST_WORLD_SEED, 'winter'));
    const x = sea(), bed = surfaceBlockUnderfoot(x, 300).groundY, chaser = { position: { x: x - 60, y: SEA_LEVEL + 2, z: 300 } } as Mob;
    expect(overIce(bed, x, 300, ICE_FACE)).toBe(ICE_FACE);
    expect(overIce(bed, x, 300, bed)).toBe(bed);
    expect(staysAshore(chaser, { x, y: ICE_FACE, z: 300 })).toBe(false);
    expect(openWaterHere(x, ICE_FACE + 1.5, 300, () => false)).toBe(false);
    expect(openWaterHere(x, SEA_LEVEL - 3, 300, () => false)).toBe(true);
    seedClimate(FIRST_WORLD_SEED);
    expect(overIce(bed, x, 300, ICE_FACE)).toBe(bed);
    expect(staysAshore(chaser, { x, y: ICE_FACE, z: 300 })).toBe(true);
  });

  it('goes down into the sea in the drowned year, all but the hill of the village, and its woods stand in the shallows', () => {
    const seed = underLaw(FIRST_WORLD_SEED, 'flood');
    const wet = (s: number) => { seedClimate(s); let n = 0, all = 0; for (let x = -900; x <= 900; x += 45) for (let z = -900; z <= 900; z += 45) { n += +surfaceBlockUnderfoot(x, z).isWater; all++; } return n / all; };
    expect(wet(FIRST_WORLD_SEED)).toBeLessThan(0.35);
    expect(wet(seed)).toBeGreaterThan(0.6);
    const home = surfaceBlockUnderfoot(0, 12).groundY;
    expect(surfaceBlockUnderfoot(0, 12).isWater).toBe(false);
    expect(surfaceBlockUnderfoot(LAIR_SITE.x, LAIR_SITE.z).isWater, 'the last dragon has its ground').toBe(false);
    seedClimate(FIRST_WORLD_SEED);
    expect(surfaceBlockUnderfoot(0, 12).groundY).toBe(home);
    const { noise2D } = makeWorldNoise(seed), hash = (x: number, z: number, salt: number) => vegRandom(seed, x, z, salt), depths: number[] = [];
    for (let cx = -12; cx < 12; cx++) for (let cz = 8; cz < 16; cz++) for (const t of plantChunk({ noise2D, hash, cx, cz, surfaceAt: (x, z) => { const c = columnSurface(noise2D, x, z); return { y: c.surfaceY, block: c.surfaceBlock }; } })) depths.push(SEA_LEVEL - columnSurface(noise2D, t.x, t.z).surfaceY);
    expect(depths.filter((d) => d >= 0).length).toBeGreaterThan(40);
    expect(Math.max(...depths)).toBeLessThan(WADES_M);
  });

  it('is one floor of salt a hand under still water in the mirror land, round the village and the peaks', () => {
    seedClimate(underLaw(FIRST_WORLD_SEED, 'mirror'));
    const all = []; for (let x = -900; x <= 900; x += 45) for (let z = -900; z <= 900; z += 45) if (Math.hypot(x, z) > 200) all.push(surfaceBlockUnderfoot(x, z));
    const pan = all.filter((s) => s.isWater && SEA_LEVEL - s.groundY < 1), peaks = all.filter((s) => s.groundY > SEA_LEVEL + 3);
    expect(pan.length / all.length).toBeGreaterThan(0.5);
    expect(peaks.length).toBeGreaterThan(5);
    expect(surfaceBlockUnderfoot(0, 12).isWater).toBe(false);
    expect(swellShare(climateNoise(), 300, 300, 12, 1), 'and nothing stirs it').toBe(0);
  });

  it('never lets the sun up in the night without end, and comes near it at noon', () => {
    const highest = Array.from({ length: 200 }, (_, i) => solarPhase(neverDay(i / 200)).s);
    expect(Math.max(...highest)).toBeLessThan(-0.1);
    expect(highest.indexOf(Math.max(...highest))).toBe(50);
  });

  it('bears a kite from anywhere up over the land in the great wind, and no higher', () => {
    const sinks = 2.2, at = (y: number) => updraftAt(321, y, -654);
    seedClimate(underLaw(FIRST_WORLD_SEED, 'wind'));
    expect(at(70)).toBeGreaterThan(sinks + 3);
    expect(at(surfaceBlockAt(321, -654).groundY - 6), 'in a cave the air stands still').toBe(0);
    expect(at(162)).toBeCloseTo(sinks, 0);
    expect(at(215)).toBeLessThan(sinks - 1);
    seedClimate(FIRST_WORLD_SEED);
    expect(at(70)).toBe(0);
  });

  it('has a trail to the lost pup on the mirror as on any land', () => {
    for (const land of [777, 4242, 90210]) {
      const has = (law: 'none' | 'mirror') => pupSite(makeWorldNoise(underLaw(land, law)).noise2D) !== null;
      expect(has('mirror'), String(land)).toBe(has('none'));
    }
  }, 30000);

  it('has mushrooms for trees under the great caps, some as tall as towers, and as far off as near', () => {
    const seed = underLaw(FIRST_WORLD_SEED, 'caps'), { noise2D } = makeWorldNoise(seed), hash = (x: number, z: number, salt: number) => vegRandom(seed, x, z, salt), tops: number[] = [], towers: string[] = [];
    for (let cx = -12; cx < 12; cx++) for (let cz = -12; cz < 12; cz++) for (const t of plantChunk({ noise2D, hash, cx, cz, surfaceAt: (x, z) => { const c = columnSurface(noise2D, x, z); return { y: c.surfaceY, block: c.surfaceBlock }; } })) {
      expect(['bigcap', 'stool']).toContain(t.kind);
      const { top } = capOf(t.kind as 'bigcap', t.seed);
      tops.push(top); if (t.seed >= 1) { expect(t.seed, 'near by its seed comes in 32 bits').toBe(Math.fround(t.seed)); expect(treeCells(t.kind, 0.5, t.seed).trunk.length, 'a stem as thick as it looks').toBeGreaterThan(180); }
      if (t.seed >= 1) towers.push(`${t.x + 0.5}_${t.z + 0.5}`);
    }
    expect(tops.length).toBeGreaterThan(300);
    expect(towers.length).toBeGreaterThan(5);
    expect(Math.max(...tops)).toBeGreaterThan(30);
    seedClimate(seed);
    const seen = new Set(greatTreesAround(seed, 0, 0, 290).map((g) => `${g.x}_${g.z}`));
    expect(towers.filter((k) => !seen.has(k))).toEqual([]);
  });

  it('lets one swim up over the land where the sea stands over it, not out of it, and sink again', () => {
    expect(strokeAt(0, 0)).toBeGreaterThan(5);
    expect(strokeAt(10, 5)).toBe(0);
    expect(strokeAt(46, 0)).toBe(0);
  });
  it('has fish over the hills there, each clear of the ground', () => {
    const land = (x: number, z: number) => ({ groundY: 30 + 8 * Math.sin(x / 30) + 6 * Math.cos(z / 40), isWater: true, biome: 'jungle' as const, top: 60 }), fish = [];
    for (let i = -8; i < 8; i++) for (let j = -8; j < 8; j++) { const s = shoalIn(i, j, land, () => null); if (s) fish.push(s.y - s.rise - land(s.x, s.z).groundY); }
    expect(fish.length).toBeGreaterThan(80);
    expect(Math.min(...fish)).toBeGreaterThan(0);
    expect(Math.max(...fish)).toBeGreaterThan(6);
  });

  it('leaves the weather of every other land alone', () => {
    const c = { temperature: 0.8, moisture: 0.1 };
    expect(bend('none', c)).toEqual(c);
  });
});
