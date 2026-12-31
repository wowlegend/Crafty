import { expect, it } from 'vitest';
import { climateNoise, seedClimate, surfaceBlockUnderfoot } from './climate.ts';
import { COVER_KINDS } from './coverKinds.ts';
import { SEA_LEVEL } from './oceanProfile.ts';
import { openWaterHere } from './openWater.ts';
import { chestOf, wreckNear } from './wreckHere.ts';
import { seaPlace } from '../sea/seaColumn.ts';
import { SEA_R } from '../sea/seaSite.ts';
import { landBeforeMissions } from './heightAt.ts';
import { CHEST_AT, fromStood, fromWreck, growsOn, MAST_X, mastTop, MOUTH_AT, underWreck, WRECK_SQUARE_M, wreckIn, type Wreck } from './wrecks.ts';
import { FIRST_WORLD_SEED } from './worldSeed.ts';
import { lie } from './wreckShape.ts';

it('a ship lies on level ground deep under the sea, her masthead out of it, and what grows on her is in the water', () => {
  let ships = 0;
  for (const seed of [12345, 777, 90210]) {
    seedClimate(seed);
    for (let i = -4; i < 4; i++) for (let j = -4; j < 4; j++) {
      const w = wreckIn(i, j, climateNoise());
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
it('her chest stands on the sand that is drawn, her hold is full of water, and what is dug under her or beside her is not', () => {
  seedClimate(12345);
  let w: Wreck | null = null;
  for (let i = -4; i < 4 && !w; i++) for (let j = -4; j < 4 && !w; j++) w = wreckIn(i, j, climateNoise());
  const c = chestOf(w!), wet = (x: number, y: number, z: number) => openWaterHere(x, y, z, () => true);
  expect(c.y - (surfaceBlockUnderfoot(c.x, c.z).groundY + 0.5)).toBeCloseTo(0.03, 5);
  for (let k = 0; k < 40 && wreckNear(w!.x, w!.z)?.key !== w!.key; k++);
  expect([wet(c.x, c.y + 1, c.z), wet(c.x, c.y - 6, c.z), wet(w!.x + 8, w!.y - 6, w!.z)]).toEqual([true, false, false]);
});
it('none lies where the pirates sail', () => {
  for (const seed of [FIRST_WORLD_SEED, 777]) {
    seedClimate(seed);
    const sea = seaPlace(climateNoise(), landBeforeMissions(climateNoise())), at = (v: number) => Math.floor(v / WRECK_SQUARE_M);
    for (let i = at(sea.x - SEA_R); i <= at(sea.x + SEA_R); i++) for (let j = at(sea.z - SEA_R); j <= at(sea.z + SEA_R); j++) {
      const w = wreckIn(i, j, climateNoise());
      expect(w ? Math.hypot(w.x - sea.x, w.z - sea.z) : Infinity).toBeGreaterThan(SEA_R);
    }
  }
});
it('is the same whoever asks', () => {
  seedClimate(12345);
  const all = () => { const out: (Wreck | null)[] = []; for (let i = -3; i < 3; i++) for (let j = -3; j < 3; j++) out.push(wreckIn(i, j, climateNoise())); return out; };
  expect(all()).toEqual(all());
});
