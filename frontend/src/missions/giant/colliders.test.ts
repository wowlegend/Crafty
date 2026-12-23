import { beforeAll, expect, it } from 'vitest';
import * as RAPIER from '@dimforge/rapier3d-compat';
import { LAND_ONLY, makeStructureProbe } from '../../world/structureColliders.ts';
import { makeColliders } from './colliders.ts';

beforeAll(() => RAPIER.init());

it('bears a player, and is neither dug, built on nor a wall to a spell', () => {
  const world = new RAPIER.World({ x: 0, y: -20, z: 0 });
  makeColliders(world, RAPIER, () => {});
  world.step();
  const down = new RAPIER.Ray({ x: 18, y: 40, z: 0 }, { x: 0, y: -1, z: 0 });
  expect(world.castRay(down, 60, true)).not.toBeNull();
  expect(world.castRay(down, 60, true, undefined, LAND_ONLY)).toBeNull();
  expect(makeStructureProbe(world, RAPIER)({ x: 18, y: 40, z: 0 }, { x: 18, y: -20, z: 0 })).toBeNull();
  world.free();
});
