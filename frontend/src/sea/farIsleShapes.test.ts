import { expect, it } from 'vitest';
import { CHUNK_SIZE } from '../world/chunkLayout.ts';
import { climateNoise, seedClimate, surfaceBlockAt } from '../world/climate.ts';
import { landBeforeMissions } from '../world/heightAt.ts';
import { plantChunk, type PlantedTree } from '../world/treePlanting.ts';
import { vegRandom } from '../world/worldNoise.ts';
import { isleSteps } from './farIsleShapes.ts';
import { seaPlace } from './seaColumn.ts';
import { ISLANDS } from './seaLand.ts';

const SEED = 12345;

it('an island from afar wears the trees that grow there, each where it stands', () => {
  seedClimate(SEED);
  const noise2D = climateNoise(), sea = seaPlace(noise2D, landBeforeMissions(noise2D));
  const surfaceAt = (x: number, z: number) => { const s = surfaceBlockAt(x, z); return { y: s.surfaceY, block: s.surfaceBlock }; };
  let stood = 0;
  for (const [index, { id, reach }] of ISLANDS.entries()) {
    const steps = isleSteps({ sea, index, sample: surfaceBlockAt, means: Array.from({ length: 24 }, () => [0.5, 0.5, 0.5] as [number, number, number]), noise2D, seed: SEED });
    let step = steps.next();
    while (!step.done) step = steps.next();
    const isle = step.value, grown: PlantedTree[] = [];
    const chunk = (v: number) => Math.floor(v / CHUNK_SIZE);
    for (let cx = chunk(isle.x - reach); cx <= chunk(isle.x + reach); cx++) for (let cz = chunk(isle.z - reach); cz <= chunk(isle.z + reach); cz++) {
      grown.push(...plantChunk({ noise2D, hash: (x, z, salt) => vegRandom(SEED, x, z, salt), cx, cz, surfaceAt }).filter((t) => t.kind !== 'great'));
    }
    expect(isle.trees, id).toBe(grown.length);
    // A trunk's foot: a corner 0.55 m off its column's middle, 0.6 m into the ground.
    const feet = new Set<string>();
    for (let i = 0; i < isle.positions.length; i += 3) feet.add([0, 1, 2].map((k) => isle.positions[i + k].toFixed(2)).join());
    for (const t of grown) {
      const foot = [t.x - isle.x + 0.5 + Math.cos(0.6) * 0.55, surfaceBlockAt(t.x, t.z).groundY + 0.5 - 0.6, t.z - isle.z + 0.5 + Math.sin(0.6) * 0.55];
      expect(feet.has(foot.map((v) => Math.fround(v).toFixed(2)).join()), `${id}: ${t.kind} at ${t.x}, ${t.z}`).toBe(true);
    }
    stood += grown.length;
  }
  expect(stood, 'SETUP: islands with trees on them').toBeGreaterThan(30);
});
