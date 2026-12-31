// A long weapon where there is no room for it (src/fight/crowd.ts), against real roofs and walls.
import RAPIER from '@dimforge/rapier3d-compat';
import { BufferGeometry, Float32BufferAttribute, Quaternion, Vector3 } from 'three';
import { beforeAll, expect, it } from 'vitest';
import { Crowd } from '../../src/fight/crowd.ts';
import { feeler } from '../../src/fight/scrape.ts';
import { roofCollider, wallCollider } from '../../src/world/structureColliders.ts';

beforeAll(() => RAPIER.init());
const EYE = { x: 0, y: 1.62, z: 0 }, LONG = 1.5;

/** The eaves come out over whoever stands at the wall `far` metres before them, at `low`. */
function cottage(far: number, low: number, wound: boolean) {
  const world = new RAPIER.World({ x: 0, y: -9.8, z: 0 });
  const roof = new BufferGeometry(), a = [-3, low, far - 0.6], b = [3, low, far - 0.6], c = [3, low + 1.4, far + 2], d = [-3, low + 1.4, far + 2];
  roof.setAttribute('position', new Float32BufferAttribute([...a, ...b, ...c, ...d], 3)); roof.setIndex(wound ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]);
  roofCollider(world, RAPIER, roof);
  wallCollider(world, RAPIER, { p: { x: 0, y: 1.5, z: far + 0.1 }, q: new Quaternion() as never, half: [3, 1.5, 0.1] });
  world.step();
  return feeler(world, RAPIER);
}
function held(feel: ReturnType<typeof feeler>, hand: Vector3, way: Vector3, free = false) {
  const crowd = new Crowd();
  for (let i = 0; i < 90; i++) crowd.step(feel, EYE, hand, way, LONG, free, 1 / 60);
  const fist = hand.clone().add(crowd.back), point = fist.clone().addScaledVector(way.clone().applyQuaternion(crowd.turn), LONG);
  return { crowd, fist, point };
}

for (const wound of [true, false]) for (const [far, low, up] of [[0.9, 2.3, 1], [0.5, 2.2, 1.4], [0.45, 2.6, 0.3], [0.7, 9, 0.2]] as const) {
  it(`the point stays on this side of a wall ${far} m off under eaves at ${low} m, held up by ${up} (wound ${wound})`, () => {
    const feel = cottage(far, low, wound), hand = new Vector3(-0.2, 1.35, 0.45), way = new Vector3(0.15, up, 1).normalize();
    const reach = hand.clone().addScaledVector(way, LONG);
    expect(feel([hand.x, hand.y, hand.z, reach.x, reach.y, reach.z]) ?? (hand.z > far || null), 'SETUP: there was room').not.toBeNull();
    const { fist, point } = held(feel, hand, way);
    expect(fist.z).toBeLessThan(far - 0.1);
    expect(point.z).toBeLessThan(far + 0.01);
    expect(feel([fist.x, fist.y, fist.z, point.x, point.y, point.z])).toBeNull();
  });
}

it('with room enough the hand stays where it was, and a blow goes on through', () => {
  const hand = new Vector3(-0.2, 1.35, 0.45), way = new Vector3(0, 0.4, 1).normalize();
  expect(held(cottage(4, 9, true), hand, way).crowd.gives).toBe(false);
  expect(held(cottage(0.7, 2.3, true), hand, way, true).crowd.gives).toBe(false);
});
