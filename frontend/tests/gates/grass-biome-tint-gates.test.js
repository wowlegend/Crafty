import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { SRC, strip } from './_srcWalk.js';
import { columnTops, GRASS_CODE } from '../../src/world/grassField.js';
import { meadowClumps } from '../../src/world/meadow.js';
import { biomeTintTable, BIOME_ID, BIOME_NAMES, BIOME_TINT_STRENGTH, BIOME_TINT } from '../../src/world/biomeTable.js';

/**
 * Q14 — the meadow's clumps take their biome hue from the SAME table as the ground beneath them.
 *
 * Before this, the ground had a per-vertex biome id feeding a shader uniform and the blades had no biome
 * input at all: a tuft in a savanna rendered the same green as one in a taiga while the block under it
 * did not. That disagreement reads as a lighting artefact rather than as a bug, which is why it survived.
 *
 * THIS GATE EXISTS BECAUSE OF THIS REPO'S OWN SCAR LIST. Two grass features have shipped compiling,
 * gated green and never running — `34f11b0` (mob grass-bending, driven by 81 chunks and working in
 * none) and `869f71e` (the mote layer rendered at the world origin instead of with its chunk). knip sees
 * the export used, a source grep sees the line exist, `build` sees it compile; none sees whether the
 * value ARRIVES. So the contract is driven end to end here: the producer emits the id, the composition
 * consumes it, and the two biomes actually come out different.
 *
 * BLIND SPOT, stated (R7): nothing here renders. The worker's tints reaching a frame is a LOOK question for the
 * lookbook; tests/gates/smooth-ground-worker-gates.test.js drives the worker and reads the tints it posts.
 *
 * Mutation-Proof: 4 mutations, recorded on the commit. Denominators asserted on both derived tables.
 */
describe('grass biome tint (Q14)', () => {
  it('the biome tables are non-empty and agree on their size', () => {
    const t = biomeTintTable();
    expect(BIOME_NAMES.length).toBeGreaterThan(1);
    expect(t.length, 'the tint table must carry one rgb triple per biome').toBe(BIOME_NAMES.length * 3);
    expect(Object.keys(BIOME_ID).length).toBe(BIOME_NAMES.length);
  });

  it('strength 0 is an EXACT no-op, so reverting is one number', () => {
    expect([...biomeTintTable(0)].every((v) => v === 1)).toBe(true);
    // ...and the shipped dial is NOT the no-op, or the whole feature is off and every other case here
    // would still pass. This is the control that catches "tinting is enabled" being false.
    expect(BIOME_TINT_STRENGTH).toBeGreaterThan(0);
    expect([...biomeTintTable()].some((v) => v !== 1)).toBe(true);
  });

  const clumpsIn = (biome) => meadowClumps({
    grass: new Uint8Array([GRASS_CODE]), size: 1, originX: 12, originZ: 34, groundAt: () => 40,
    biomeIds: new Uint8Array([BIOME_ID[biome]]), biomeTint: BIOME_TINT,
  });
  const meanTint = (m) => [0, 1, 2].map((c) => m.tints.filter((_, i) => i % 3 === c).reduce((a, v) => a + v, 0) / m.count);

  it('each clump carries its column\'s biome multiplier, around a spread centred on it — the producer half', () => {
    const m = clumpsIn('savanna');
    expect(m.count, 'the fixture must produce clumps or the assertions below are vacuous').toBeGreaterThan(4);
    const i = BIOME_ID.savanna * 3;
    meanTint(m).forEach((v, c) => expect(v).toBeCloseTo(BIOME_TINT[i + c], 1));
  });

  it('columnTops finds the highest non-air block per column — the scan both worker paths share', () => {
    const SIZE = 2; const HEIGHT = 4;
    const index = (x, y, z) => x + z * SIZE + y * SIZE * SIZE;
    const blocks = new Uint8Array(SIZE * SIZE * HEIGHT);
    blocks[index(0, 1, 0)] = 7; blocks[index(0, 3, 0)] = GRASS_CODE; // a higher block must win
    blocks[index(1, 0, 1)] = 4;
    const { topCodes, topYs } = columnTops(blocks, index, SIZE, HEIGHT);
    expect(topCodes[0]).toBe(GRASS_CODE);
    expect(topYs[0], 'the scan returned a lower block than the top one').toBe(3);
    expect(topCodes[1 + 1 * SIZE]).toBe(4);
    expect(topCodes[1], 'an all-air column must stay 0').toBe(0);
  });

  it('two different biomes produce DIFFERENT clump tints at the same world position', () => {
    // The end-to-end property, and the one that would still be false if every wiring assertion passed:
    // same column, same per-clump hash, different biome -> different colour.
    expect(Array.from(clumpsIn('savanna').tints), 'savanna and taiga clumps render identically — the biome input is inert')
      .not.toEqual(Array.from(clumpsIn('taiga').tints));
  });

  it('R1.10 — ground and blades read ONE table, and it is the pure derivation at the dial', () => {
    // Values: the shared table is exactly what biomeTintTable() derives at Kevin's strength.
    expect([...BIOME_TINT]).toEqual([...biomeTintTable(BIOME_TINT_STRENGTH)]);
    // Identity (weak, structural — neither consumer imports cleanly under node): both reference the shared
    // object and neither re-derives it. A re-derivation is how two copies drift.
    const grass = strip(readFileSync(resolve(SRC, 'world/terrain.worker.js'), 'utf8'));
    const terrain = strip(readFileSync(resolve(SRC, 'world/terrainMaterial.js'), 'utf8'));
    expect(grass).toMatch(/biomeTint: BIOME_TINT/);
    expect(terrain).toMatch(/const biomeTintUniform = BIOME_TINT;/);
    expect(grass + terrain, 'a consumer re-derives the table instead of sharing it').not.toMatch(/biomeTintTable\(/);
  });

  it('R1.5/R1.6 — the terrain material splices the GENERATED tint GLSL and binds its mask (weak, structural)', () => {
    // terrain-tint-gates drives the generator; this pins that the terrain material actually uses it, rather than a
    // literal array size or an unmasked multiply creeping back in beside it.
    const terrain = strip(readFileSync(resolve(SRC, 'world/terrainMaterial.js'), 'utf8'));
    expect(terrain).toMatch(/\$\{TINT_GLSL\.decl\}/);
    expect(terrain).toMatch(/\$\{TINT_GLSL\.apply\}/);
    expect(terrain).toMatch(/shader\.uniforms\.uBiomeTintMask = \{ value: biomeTintMaskUniform \};/);
    expect(terrain, 'a literal-sized tint array is back').not.toMatch(/uBiomeTint\[\d+\]/);
  });

  it('plan Task 1 — the terrain sampler reads raw vUv: fract() breaks the mip derivative at block edges', () => {
    // texture-mipmap-gates drives the texture itself; this is the sampler half, kept here because this file
    // already reads the terrain material. With mipmaps, fract(vUv) makes the derivative jump at every block edge and
    // the GPU picks the smallest mip there — a grid line on every block. The texture wraps REPEAT instead.
    const terrain = strip(readFileSync(resolve(SRC, 'world/terrainMaterial.js'), 'utf8'));
    expect(terrain).toMatch(/texture\(voxelTextures, vec3\(vUv\.x, vUv\.y, texLayer\)\)/);
    expect(terrain).not.toMatch(/fract\(vUv/);
  });
});
