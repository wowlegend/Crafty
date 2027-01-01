import { describe, expect, it } from 'vitest';
import { continentAt, isPlayableSeed, mintWorldSeed } from './worldMint.ts';
import { makeWorldNoise } from './worldNoise.js';
import { CARVED, FIRST_WORLD_SEED, FROZEN, SPRINGS, STACKED, TERRACED } from './worldSeed.ts';
import { computeHeight, landBeforeMissions } from './heightAt.js';
import { columnSurface } from './columnSurface.js';
import { isSeaColumn } from './oceanProfile.js';
import { blightHeartSite } from './blightHeart.js';
import { missionSites } from '../missions/sites.ts';
import { pupSite } from '../missions/pup/where.ts';
import { seaAt } from '../sea/seaColumn.js';

const NOW = CARVED + SPRINGS + STACKED + FROZEN + TERRACED, SEEDS = Array.from({ length: 160 }, (_, i) => NOW + (Math.imul(i + 31, 2654435761) >>> 0));

describe('the world a New World is', () => {
  it('the first world everyone plays is one it would accept', () => expect(isPlayableSeed(FIRST_WORLD_SEED)).toBe(true));

  it('reads the same continent the land is built from', () => {
    const { noise2D } = makeWorldNoise(99);
    for (let i = 0; i < 200; i++) {
      const x = (i * 137) % 2000 - 1000, z = (i * 331) % 2000 - 1000;
      if (seaAt(noise2D, x, z, landBeforeMissions(noise2D))) continue; // the pirates' water is laid over the world's own land
      expect(continentAt(noise2D, x, z)).toBe(computeHeight(noise2D, x, z).continent);
    }
  });

  it('in every world it accepts, the dragon has dry ground, home is dry, and each mission has its place', () => {
    const lair = blightHeartSite();
    let kept = 0;
    for (const seed of SEEDS.filter(isPlayableSeed)) {
      const { noise2D } = makeWorldNoise(seed);
      const dry = (x: number, z: number) => !isSeaColumn(columnSurface(noise2D, Math.round(x), Math.round(z)).surfaceY);
      for (let a = 0; a < 6.28; a += 0.4) {
        expect(dry(lair.x + Math.cos(a) * 24, lair.z + Math.sin(a) * 24), `seed ${seed}: the arena`).toBe(true);
        expect(dry(Math.cos(a) * 40, Math.sin(a) * 40), `seed ${seed}: home`).toBe(true);
      }
      const { bell, mirror } = missionSites(noise2D, landBeforeMissions(noise2D)) as Record<string, { dry: boolean }>;
      expect(bell.dry && mirror.dry, `seed ${seed}`).toBe(true);
      if (kept % 12 === 0) expect(pupSite(noise2D), `seed ${seed}: the pup's trail`).toBeTruthy();
      kept++;
    }
    expect(kept).toBeGreaterThan(30);
  });

  it('draws another when a world will not do, and gives up on a broken die at the first world', () => {
    const rolls = [0.1, 0.2, 0.3];
    const third = NOW + Math.floor(0.3 * CARVED);
    let i = 0;
    expect(mintWorldSeed(() => rolls[i++], (s) => s === third)).toBe(third);
    expect(mintWorldSeed(() => 0.5, () => false)).toBe(FIRST_WORLD_SEED);
  });
});
