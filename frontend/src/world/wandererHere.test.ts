// The Wanderer as play stands on it: up its ladder while it lies, onto the turf, and round the valley on its back when it gets up.
import * as RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import { beforeAll, expect, it, vi } from 'vitest';
import { moveKinematic } from '../game/kinematicMove.ts';
import { makeRide, noteRide, stepCarriers } from '../game/movingGround.ts';
import { sculpt } from '../render/wanderer/sculpt.ts';
import { solidOf } from '../render/wanderer/solid.ts';
import { makeLadder, stepLadder } from '../travel/ladder.ts';
import { seedClimate } from './climate.ts';
import { printOf, REST, ROUND, WALKS } from './wanderer.ts';
import { heightOf } from './islebackHere.ts';
import { attachWanderer, LANDING, onWanderer, rungs, seat, setLanding, stepWanderer, wanderer, wandererLive } from './wandererHere.ts';

const blocks = vi.hoisted(() => ({ now: new Map<string, number>() }));
vi.mock('../store/useGameStore.tsx', () => ({ useGameStore: { getState: () => ({ gameTime: 0, worldBlocks: blocks.now }) } }));
const shape = sculpt(1.3), solid = solidOf(shape);
beforeAll(async () => { await RAPIER.init(); seedClimate(12345); });

it('is climbed while it lies, and carries whoever is up there over the land when it gets up', () => {
  const physics = new RAPIER.World({ x: 0, y: 0, z: 0 }), mine = attachWanderer(physics, RAPIER), dt = 1 / 30, UNITS = 2.5;
  let frame = 0;
  setLanding(shape); mine.shape(solid);
  wandererLive.clock = 10; stepWanderer(frame++, dt);
  const { walk } = wanderer, bed = walk!.rests[0]!, from = bed.at / (walk!.long / WALKS), asleep = from + 60;
  wandererLive.clock = asleep;
  for (let i = 0; i < 3; i++) { stepWanderer(frame++, dt); physics.step(); }
  expect(wanderer.gait.doing.lies).toBe(1);
  // The land it lies on, and a player two metres before the ladder.
  physics.createCollider(RAPIER.ColliderDesc.cuboid(200, 1, 200).setTranslation(wanderer.gait.x, bed.y - 1, wanderer.gait.z));
  expect(rungs.y, 'it reaches the ground').toBeLessThan(bed.y);
  const body = physics.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(rungs.x + rungs.ox * 2, bed.y + 0.95, rungs.z + rungs.oz * 2)), collider = physics.createCollider(RAPIER.ColliderDesc.capsule(0.5, 0.4), body);
  physics.step();
  const kcc = physics.createCharacterController(0.02), ride = makeRide(), hold = makeLadder(), local = new Vector3(), start = new Vector3();
  kcc.enableAutostep(1.05, 0.2, true); kcc.setMaxSlopeClimbAngle(Math.PI / 4); kcc.setMinSlopeSlideAngle(Math.PI / 3.4); kcc.enableSnapToGround(0.3); kcc.setUp({ x: 0, y: 1, z: 0 });
  ride.world = physics;
  const floorOf = () => { for (let i = 0; i < kcc.numComputedCollisions(); i++) { const c = kcc.computedCollision(i)!; if (c.normal1.y > 0.5) return c.collider; } return null; };
  const inBreast = () => { const p = body.translation(); return local.set(p.x, p.y, p.z).sub(seat.at).applyQuaternion(seat.lies.clone().invert()); };
  let fall = 0, stood = 0;
  const go = (seconds: number, clock: (t: number) => number, wish: () => { x: number; z: number } | null) => {
    for (let t = 0; t < seconds; t += dt, frame++) {
      wandererLive.clock = clock(t);
      const ground = kcc.computedGrounded() ? floorOf() : null, w = wish(), p = body.translation();
      noteRide(ride, ground, dt); stepCarriers(frame, dt);
      const v = stepLadder(hold, { dt, feet: { x: p.x, y: p.y - 0.9, z: p.z }, grounded: !!ground, live: true, jump: false, wish: !!w, wx: w?.x ?? 0, wz: w?.z ?? 0, fx: w?.x ?? 0, fz: w?.z ?? 0 });
      fall = v || ground ? -1 : fall - 30 * dt;
      moveKinematic(body, kcc, collider, v ? { x: v.x * dt, y: v.y * dt, z: v.z * dt } : { x: (w?.x ?? 0) * 5 * dt, y: fall * dt, z: (w?.z ?? 0) * 5 * dt }, undefined, undefined, undefined, ride);
      physics.step();
      if (ground) stood++;
    }
  };
  // Up, over the landing and onto the turf.
  go(15, (t) => asleep + t * UNITS, () => (inBreast().x < LANDING.x + 4 ? { x: -rungs.ox, z: -rungs.oz } : null));
  expect(inBreast().x, 'over the landing').toBeGreaterThan(LANDING.x);
  expect(inBreast().y).toBeGreaterThan(LANDING.y - 1);
  expect(onWanderer(body.translation())).toBe(true);
  // It gets up and walks off with them.
  start.copy(inBreast()); const was = { ...body.translation() }; stood = 0;
  const rises = from + REST - 60, SECONDS = 70;
  go(SECONDS, (t) => rises + t * UNITS, () => null);
  expect(wanderer.gait.doing.lies).toBe(0);
  const now = body.translation();
  expect(now.y - was.y, 'metres higher').toBeGreaterThan(15);
  expect(Math.hypot(now.x - was.x, now.z - was.z), 'metres gone').toBeGreaterThan(30);
  expect(inBreast().distanceTo(start), 'metres it let them slide').toBeLessThan(3);
  expect(stood / (SECONDS / dt)).toBeGreaterThan(0.9);
  expect(inBreast().y - 0.9 - heightOf(solid.tops[0]!, inBreast())!, 'their feet over the turf as it is drawn, metres').toBeCloseTo(0.1, 1);
  mine.remove();
});

it('steps over what players made, and does not lie down on it', () => {
  seedClimate(777); blocks.now = new Map(); wandererLive.clock = 5; stepWanderer(9001, 0.03);
  const walk = wanderer.walk!, foot = new Vector3(), was = new Vector3(), pace = walk.long / WALKS, bed = walk.rests[0]!, asleep = bed.at / pace + 100;
  printOf(walk, 1, 4, was);
  wandererLive.clock = asleep; stepWanderer(9002, 0.03);
  expect(wanderer.gait.doing.lies).toBe(1);
  // A house where that hand comes down, and another on its bed; and the round after.
  const house = (x: number, z: number) => { for (let i = -2; i <= 2; i++) for (let y = 40; y < 44; y++) blocks.now.set(`${Math.floor(x) + i}_${y}_${Math.floor(z)}`, 3); };
  blocks.now = new Map(); house(was.x, was.z); house(wanderer.gait.x + 9, wanderer.gait.z);
  wandererLive.clock = asleep + 1; stepWanderer(9003, 0.03);
  expect(wanderer.gait.doing.lies, 'it stays down where it lay before they built').toBe(1);
  wandererLive.clock = asleep + ROUND; stepWanderer(9004, 0.03);
  expect(wanderer.gait.doing).toMatchObject({ lies: 0, wakes: -1 });
  const fresh = { ...walk };
  printOf(fresh, 1, 4, foot);
  expect(foot.distanceTo(was)).toBeGreaterThan(5);
  expect(foot.distanceTo(was)).toBeLessThan(25);
});
