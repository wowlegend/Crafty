import { expect, it } from 'vitest';
import { seedClimate, surfaceBlockUnderfoot } from './climate.ts';
import { COVER_KINDS } from './coverKinds.ts';
import { SEA_LEVEL } from './oceanProfile.ts';
import { CHEST_AT, fromStood, fromWreck, growsOn, MAST_X, mastTop, MOUTH_AT, underWreck, wreckIn, type Wreck } from './wrecks.ts';
import { lie } from './wreckShape.ts';

it('a ship lies on level ground deep under the sea, her masthead out of it, and what grows on her is in the water', () => {
  let ships = 0;
  for (const seed of [12345, 777, 90210]) {
    seedClimate(seed);
    for (let i = -4; i < 4; i++) for (let j = -4; j < 4; j++) {
      const w = wreckIn(i, j, surfaceBlockUnderfoot);
      if (!w) continue;
      ships++;
      expect(surfaceBlockUnderfoot(w.x, w.z).isWater).toBe(true);
      expect(fromWreck(w, lie(MAST_X, 0, mastTop(w))).y).toBeCloseTo(SEA_LEVEL + 6, 3);
      // Whoever swims in at the mouth has room under the water, and the chest is on sand inside her.
      expect(fromStood(w, MOUTH_AT).y).toBeLessThan(SEA_LEVEL - 5);
      const c = fromStood(w, CHEST_AT);
      expect(underWreck(w, c.x, c.z)).toBe(true);
      let n = 0;
      growsOn(w, 'jungle', (k, x, y, z, scale, _yaw, nx, nz) => { n++; expect(COVER_KINDS[k]).toBeDefined(); expect(y).toBeLessThan(SEA_LEVEL); expect(Math.hypot(x - w.x, z - w.z)).toBeLessThan(24); expect(Math.hypot(nx, nz)).toBeLessThanOrEqual(1.0001); expect(scale).toBeGreaterThan(0.2); });
      expect(n).toBeGreaterThan(200);
    }
  }
  expect(ships).toBeGreaterThan(15);
});
it('is the same whoever asks', () => {
  seedClimate(12345);
  const all = () => { const out: (Wreck | null)[] = []; for (let i = -3; i < 3; i++) for (let j = -3; j < 3; j++) out.push(wreckIn(i, j, surfaceBlockUnderfoot)); return out; };
  expect(all()).toEqual(all());
});
