import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, '../../src');
const read = (rel) => readFileSync(resolve(SRC, rel), 'utf8');
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

// World-Design M3: biome selection must stay data-driven (pickBiome) with a `let` binding so the
// beach override can still reassign to sand AFTER the pick — and the old inline branch must be gone.
// World W1 moved the pick and the overrides (beach, and now the altitude lines) out of the worker into
// world/columnSurface.js, which the worker and the climate sampler share; the gate follows them there.
describe('Biome table gate (World-M3)', () => {
  const worker = strip(read('world/terrain.worker.js'));
  const column = strip(read('world/columnSurface.js'));

  it('the column selects the biome via pickBiome (data-driven), with a REASSIGNABLE surface binding', () => {
    // LOOSENED 2026-09-22, deliberately and with the property kept: what this defends is that the surface blocks
    // stay REASSIGNABLE for the overrides below, not the literal shape of the destructure.
    expect(column).toMatch(/from '\.\/biomeTable\.js'/);
    expect(column).toMatch(/pickBiome\([^)]*temperature, moisture, continent\)/);
    expect(column).toMatch(/let \{ surfaceBlock, secondaryBlock \}/);
    // and the reassignment it exists to permit is still there
    expect(column).toMatch(/surfaceBlock = SAND;/);
    // the worker fills its voxels from that column (read once a chunk by smoothChunk.js chunkSurface), not a pick of its own
    expect(worker).toMatch(/= chunkSurface\(noise2D, cx, cz\)/);
    expect(strip(read('world/smoothChunk.js'))).toMatch(/= columnSurface\(noise2D,/);
  });
  it('the inline temperature/moisture biome branch is GONE (moved into pickBiome)', () => {
    for (const src of [worker, column]) {
      expect(src).not.toMatch(/if \(temperature > 0\.7 && moisture < 0\.3\)/);
      expect(src).not.toMatch(/else if \(temperature < 0\.3\)/);
    }
  });
  it('the beach override still runs (sand band preserved, AFTER the biome pick)', () => {
    const pick = column.indexOf('pickBiome(');
    const beach = column.indexOf('surfaceY < BEACH_BAND_TOP');
    expect(pick).toBeGreaterThan(-1);
    expect(beach).toBeGreaterThan(pick); // beach override comes after the biome pick
  });
});
