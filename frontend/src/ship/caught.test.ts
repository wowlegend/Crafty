import { describe, expect, it } from 'vitest';
import { columnSurface } from '../world/columnSurface.ts';
import { waveOf } from '../world/heightAt.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { fromWave, waveShape } from '../world/standingWave.ts';
import { makeWorldNoise } from '../world/worldNoise.ts';
import { FIRST_WORLD_SEED } from '../world/worldSeed.ts';
import { berthIn, lasts, onWay, setsOff } from './caught.ts';

const SEEDS = [FIRST_WORLD_SEED, 30064783417, ...Array.from({ length: 10 }, (_, i) => FIRST_WORLD_SEED - 12345 + (Math.imul(i + 31, 2654435761) >>> 0))], { position } = waveShape();

describe('the way of the ship that is melted out of the wave', () => {
  it('leaves her ice, touches neither the wave nor a rock, goes over its crest and is gone into the sky', () => {
    for (const seed of SEEDS) {
      const { noise2D } = makeWorldNoise(seed), w = waveOf(noise2D);
      if (!w) continue;
      const land = (x: number, z: number) => columnSurface(noise2D, Math.floor(x), Math.floor(z)).surfaceY, yaw = Math.atan2(w.fx, w.fz), c = Math.cos(yaw), s = Math.sin(yaw);
      for (const [a, b] of [[4, 14], [-30, 52], [20, 80]] as const) {
        const [x, y, z] = fromWave(w, [a, 1, b]), f = setsOff(w, { x, y, z }, 0, land), said = `${seed} from ${a}, ${b}`;
        expect(onWay(f, 0, 0.1).at.distanceTo(berthIn(w).at), said).toBeLessThan(0.5);
        let crest = false;
        for (let t = 4.5; t < 26; t += 0.25) {
          const { at } = onWay(f, t, 0.25), dx = at.x - w.x, dz = at.z - w.z, p = [dx * c - dz * s, at.y - SEA_LEVEL, dx * s + dz * c] as const;
          let near = Infinity;
          for (let i = 0; i < position.length; i += 3) near = Math.min(near, (position[i]! - p[0]) ** 2 + (position[i + 1]! - p[1]) ** 2 + (position[i + 2]! - p[2]) ** 2);
          expect(Math.sqrt(near), `${said}: the wave, ${t} s`).toBeGreaterThan(5);
          expect(at.y - land(at.x, at.z), `${said}: the land, ${t} s`).toBeGreaterThan(4);
          if (Math.abs(p[2]) < 20 && p[1] > 90) crest = true;
        }
        expect(crest, said).toBe(true);
        expect(onWay(f, lasts(f), 0.1).at.y).toBeGreaterThan(300);
        expect(lasts(f)).toBeLessThan(45);
      }
    }
  });
});
