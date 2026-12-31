import { afterEach, describe, expect, it } from 'vitest';
import { bend, lawOf, underLaw } from './law.ts';
import { lawHere, seedClimate, surfaceBlockUnderfoot } from './climate.ts';
import { BIOMES } from './biomeTable.ts';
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

  it('leaves the weather of every other land alone', () => {
    const c = { temperature: 0.8, moisture: 0.1 };
    expect(bend('none', c)).toEqual(c);
  });
});
