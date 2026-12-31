import { afterEach, describe, expect, it } from 'vitest';
import { bend, lawOf, underLaw, WADES_M } from './law.ts';
import { lawHere, seedClimate, surfaceBlockUnderfoot } from './climate.ts';
import { columnSurface } from './columnSurface.ts';
import { SEA_LEVEL } from './oceanProfile.ts';
import { plantChunk } from './treePlanting.ts';
import { makeWorldNoise, vegRandom } from './worldNoise.ts';
import { BIOMES } from './biomeTable.ts';
import type { Mob } from '../ecs/entity.ts';
import { staysAshore } from '../systems/shore.ts';
import { ICE_FACE } from './frozenBays.ts';
import { openWaterHere } from './openWater.ts';
import { overIce } from './winterIce.ts';
import { LAIR_SITE } from './wilds.ts';
import { FIRST_WORLD_SEED, LAW_STEP, resolveWorldSeed } from './worldSeed.ts';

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

  it('leaves the weather of every other land alone', () => {
    const c = { temperature: 0.8, moisture: 0.1 };
    expect(bend('none', c)).toEqual(c);
  });
});
