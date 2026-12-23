import { describe, it, expect } from 'vitest';
import { makeWorldNoise } from '../../src/world/worldNoise.js';
import {
  columnSurface, aboveTreeLine, wanderedLine, TREE_LINE, ROCK_LINE, SNOW_LINE, LINE_WANDER,
} from '../../src/world/columnSurface.js';
import { computeHeight } from '../../src/world/heightAt.js';
import { BEACH_BAND_TOP } from '../../src/world/oceanProfile.js';
import { farColumn, layerMeanLinear, FAR_CANOPY_HEIGHT } from '../../src/world/farField.js';
import { createProceduralVoxelTextures } from '../../src/world/proceduralTextures.js';
import { BLOCK_ID } from '../../src/world/blockIds.js';

// THE ALTITUDE LINES (World W1, DECISIONS 2026-12-13). The wild lands' ranges climb past y 200, so a column's
// surface follows its height as well as its climate: bare stone over the rock line, snow over the snow line, nothing
// growing over the tree line, in the near terrain (the worker reads columnSurface) and the far field alike.
// Read off seed 12345 over a 6 km square, so every band is met on real ranges, not on a constructed column.
const { noise2D } = makeWorldNoise(12345);
const cols = [];
for (let x = -3000; x <= 3000; x += 24) for (let z = -3000; z <= 3000; z += 24) cols.push({ x, z, ...columnSurface(noise2D, x, z) });

describe('the altitude lines on real ranges', () => {
  it('every column clear above its snow line is snow over stone, in the snow biome', () => {
    const caps = cols.filter((c) => c.surfaceY >= SNOW_LINE + LINE_WANDER);
    expect(caps.length, 'SETUP: no range reached the snow line').toBeGreaterThan(50);
    for (const c of caps) {
      expect([c.surfaceBlock, c.secondaryBlock]).toEqual([BLOCK_ID.snow, BLOCK_ID.stone]);
      expect(c.biome.name).toBe('snow');
    }
  });

  it('every column between the rock line and the snow line is bare stone', () => {
    const rock = cols.filter((c) => c.surfaceY >= ROCK_LINE + LINE_WANDER && c.surfaceY < SNOW_LINE - LINE_WANDER);
    expect(rock.length, 'SETUP: no slope in the rock band').toBeGreaterThan(50);
    for (const c of rock) expect([c.surfaceBlock, c.secondaryBlock]).toEqual([BLOCK_ID.stone, BLOCK_ID.stone]);
  });

  it('below the rock line the climate still decides, and the beach band is still sand', () => {
    const low = cols.filter((c) => c.surfaceY >= BEACH_BAND_TOP && c.surfaceY < ROCK_LINE - LINE_WANDER);
    expect(new Set(low.map((c) => c.surfaceBlock)).size, 'the lowlands lost their biome surfaces').toBeGreaterThan(2);
    // Sand, but where a place asks for its own ground: the foot of a cliff on the pirate sea's shore is its rock.
    const beach = cols.filter((k) => k.surfaceY < BEACH_BAND_TOP), own = beach.filter((k) => computeHeight(noise2D, k.x, k.z).block !== 0);
    expect(own.length, 'the beaches turned to something else').toBeLessThan(beach.length * 0.02);
    for (const c of beach) expect(own.includes(c) || c.surfaceBlock === BLOCK_ID.sand, `(${c.x}, ${c.z})`).toBe(true);
  });

  it('each line wanders with the height noise, so it is a ragged band and not a contour', () => {
    expect(wanderedLine(TREE_LINE, 0)).toBe(TREE_LINE - LINE_WANDER);
    expect(wanderedLine(TREE_LINE, 1)).toBe(TREE_LINE + LINE_WANDER);
    expect(aboveTreeLine(TREE_LINE, 0.9)).toBe(false);
    expect(aboveTreeLine(TREE_LINE, 0.1)).toBe(true);
  });
});

describe('the far field draws no forest above the tree line', () => {
  const MEANS = layerMeanLinear(createProceduralVoxelTextures());
  it('a forest column carries its canopy below the line and none above it', () => {
    const at = (surfaceY) => farColumn({ surfaceBlock: BLOCK_ID.grass, surfaceY, isWater: false, biome: 'forest', n: 0.5 }, MEANS);
    expect(at(TREE_LINE - 2).y).toBeGreaterThan(TREE_LINE - 2 + 1 + FAR_CANOPY_HEIGHT * 0.5);
    expect(at(TREE_LINE + 2).y).toBe(TREE_LINE + 2 + 1);
  });
});
