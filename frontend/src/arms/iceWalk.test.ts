// The frozen sea, on a real physics world: ice only over water, solid while it lasts, gone after.
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { FLOE_MS, freezeSea, ICE_TOP, resetIce, slabs, stepIce } from './iceWalk.ts';

// East of x = 0 is open water.
vi.mock('../world/climate.js', () => ({ surfaceBlockUnderfoot: (x: number) => ({ isWater: x > 0 }) }));

let world: RAPIER.World;
const physics = () => ({ world, rapier: RAPIER }) as never;
const top = (x: number, z: number) => {
  world.step();
  const hit = world.castRay(new RAPIER.Ray({ x, y: ICE_TOP + 5, z }, { x: 0, y: -1, z: 0 }), 20, true);
  return hit ? ICE_TOP + 5 - hit.timeOfImpact : null;
};
beforeAll(() => RAPIER.init());
beforeEach(() => { vi.useFakeTimers({ toFake: ['performance', 'Date'] }); world = new RAPIER.World({ x: 0, y: -30, z: 0 }); });
afterEach(() => { resetIce(physics()); world.free(); vi.useRealTimers(); });

it('freezes under the feet over water, not on land, and only with the frost in hand', () => {
  const feet = { x: 0, y: ICE_TOP, z: 0 };
  expect(stepIce(physics(), feet, false)).toBe(0);
  expect(stepIce(physics(), feet, true)).toBeGreaterThan(4);
  expect([...slabs.values()].every((s) => s.x > 0)).toBe(true);
  expect(top(2, 0)).toBeCloseTo(ICE_TOP, 3);
  expect(top(-2, 0)).toBeNull();
});

it('leaves no gap to fall through in a floe', () => {
  freezeSea(12, 0, 6);
  stepIce(physics(), null, false);
  for (let x = 8; x <= 16; x += 0.37) for (let z = -4; z <= 4; z += 0.41) expect(top(x, z), `${x}, ${z}`).toBeCloseTo(ICE_TOP, 3);
});

it('closes round a swimmer and never through them', () => {
  const feet = { x: 12, y: ICE_TOP - 1.75, z: 0 };
  freezeSea(12, 0, 6);
  stepIce(physics(), feet, false);
  expect(top(12, 0), 'the ice took the swimmer in').toBeNull();
  expect(top(15.4, 0)).toBeCloseTo(ICE_TOP, 3);
  // A slow frame can carry them into a slab all the same: that one gives way, and no other.
  feet.x = 15.4;
  const had = slabs.size;
  stepIce(physics(), feet, false);
  expect(top(15.4, 0)).toBeNull();
  expect(had - slabs.size).toBeLessThan(4);
});

it('goes under when its time is up', () => {
  freezeSea(12, 0, 4);
  stepIce(physics(), null, false);
  expect(top(12, 0)).toBeCloseTo(ICE_TOP, 3);
  vi.advanceTimersByTime(FLOE_MS + 500);
  stepIce(physics(), null, false);
  expect(slabs.size).toBe(0);
  expect(top(12, 0)).toBeNull();
});
