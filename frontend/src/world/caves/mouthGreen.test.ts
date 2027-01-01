import { expect, it } from 'vitest';
import { makeWorldNoise } from '../worldNoise.ts';
import { landBeforeMissions } from '../heightAt.ts';
import { COVER_KINDS } from '../coverKinds.ts';
import { homeCaves, insideOf } from './where.ts';
import { mouthGreen } from './mouthGreen.ts';

it('hangs on the walls of every way in and stands at their foot, and leaves the way itself clear', () => {
  for (const seed of [undefined, 77, 4242]) {
    const { noise2D } = makeWorldNoise(seed), land = landBeforeMissions(noise2D);
    for (const cave of homeCaves(noise2D)) {
      const green = mouthGreen(cave, land), named = (k: string) => green.filter((g) => COVER_KINDS[g.kind]!.name === k);
      expect(named('ivy').length).toBeGreaterThan(5);
      for (const g of named('ivy')) { expect(insideOf(cave, g.x, g.y, g.z)).toBeGreaterThan(-0.05); expect(insideOf(cave, g.x - g.nx * 0.5, g.y, g.z - g.nz * 0.5)).toBeLessThan(0.05); expect(g.y).toBeLessThan(land(g.x, g.z) + 0.3); }
      for (const g of named('fern')) for (let i = 1; i <= cave.roof; i++) expect(Math.hypot(g.x - cave.nodes[i]!.x, g.z - cave.nodes[i]!.z)).toBeGreaterThan(0.9);
    }
  }
});
