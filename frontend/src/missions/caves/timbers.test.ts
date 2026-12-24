import { beforeAll, expect, it } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { BASE_CAPSULE, BEAST_FORMS } from '../../game/beasts.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { climateNoise, seedClimate } from '../../world/climate.ts';
import { homeCaves } from '../../world/caves/where.ts';
import { floorAt } from '../../world/caves/shape.ts';
import { LAND_ONLY, opensForLens } from '../../world/structureColliders.ts';
import { solidPosts, timbersOf } from './timbers.ts';

beforeAll(() => RAPIER.init());
const upright = { x: 0, y: 0, z: 0, w: 1 };

it('the posts of a cave stop a body, a pick and the lens behind the hero reach past them, and the way between them stays open to the widest', () => {
  seedClimate(12345);
  const cave = homeCaves(climateNoise())[0], world = new RAPIER.World({ x: 0, y: 0, z: 0 }), { posts } = timbersOf(cave), first = posts[2].at;
  const stand = (x: number, z: number) => useGameStore.setState({ playerPosition: { x, y: floorAt(cave, x, cave.nodes[cave.roof + 2].y + 1.6, z) + 0.95, z } });
  const solid = solidPosts(world, RAPIER as never, () => [cave]);
  expect(posts.length).toBeGreaterThan(5);

  stand(first.x, first.z); // a save made in one
  solid.step();
  expect(world.colliders.len(), 'it closed on a player who stands in it').toBe(posts.length - 1);
  stand(cave.mouth.x, cave.mouth.z);
  solid.step();
  world.step();
  expect(world.colliders.len()).toBe(posts.length);

  for (const { at } of posts) {
    const from = { x: at.x + 2, y: at.y, z: at.z }, body = new RAPIER.Capsule(BASE_CAPSULE.halfHeight, BASE_CAPSULE.radius), ray = new RAPIER.Ray(from, { x: -1, y: 0, z: 0 });
    expect(world.castShape(from, upright, { x: -1, y: 0, z: 0 }, body, 0, 4, true)?.time_of_impact).toBeLessThan(2);
    expect(world.castRay(ray, 4, true, undefined, LAND_ONLY)).toBeNull();
  }
  expect(world.colliders.getAll().every(opensForLens)).toBe(true);

  const wide = Object.values(BEAST_FORMS).reduce((a, f) => (f.radius > a.radius ? f : a)), beast = new RAPIER.Capsule(wide.halfHeight, wide.radius);
  for (let i = cave.roof; i < cave.hall; i++) {
    const a = cave.nodes[i], b = cave.nodes[i + 1], from = { x: a.x, y: a.y + wide.halfHeight + wide.radius, z: a.z };
    expect(world.castShape(from, upright, { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z }, beast, 0, 1, true), `node ${i}`).toBeNull();
  }

  stand(cave.mouth.x + 500, cave.mouth.z);
  solid.step();
  expect(world.colliders.len()).toBe(0);
  world.free();
});
