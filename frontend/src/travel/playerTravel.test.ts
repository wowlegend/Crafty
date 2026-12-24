// The hook against real bodies: what it bites carries it, whoever moves that.
import RAPIER from '@dimforge/rapier3d-compat';
import { afterEach, beforeAll, expect, it } from 'vitest';
import { PerspectiveCamera } from 'three';
import { GameMethods } from '../GameMethods.ts';
import { getInput, resetInput, setActive, setIntent } from '../input/inputState.ts';
import { travelPlayer } from './playerTravel.ts';
import { leaveTravel, makeTravel, travelPose } from './travel.ts';

beforeAll(() => RAPIER.init());
afterEach(() => { delete GameMethods.hasPower; resetInput(); });

it('a hook in the hull of a ship a friend sails goes with her', () => {
  GameMethods.hasPower = (name: string) => name === 'hook';
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 }), dt = 1 / 60;
  const ship = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 0, -25));
  world.createCollider(RAPIER.ColliderDesc.cuboid(3, 3, 3), ship);
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
  world.step();
  const camera = new PerspectiveCamera(), tr = makeTravel(), pos = { x: 0, y: 0, z: 0 }, v = { x: 0, y: 0, z: 0 };
  camera.updateMatrixWorld();
  setActive(true); setIntent('hook', true);
  let bitAt = NaN;
  for (let f = 0, x = 0; f < 40; f++) {
    x += 12 * dt;
    ship.setNextKinematicTranslation({ x, y: 0, z: -25 });
    world.step();
    const trip = travelPlayer(tr, { dt, grounded: false, live: true, jumped: false, input: getInput(), camera, pos, vx: v.x, vy: v.y, vz: v.z, face: null, world, rapier: RAPIER, body, filter: () => true });
    if (f === 20) bitAt = tr.hook!.anchor.x - x;
    if (trip) { Object.assign(v, trip.vel); pos.x += v.x * dt; pos.y += v.y * dt; pos.z += v.z * dt; }
    if (f >= 20) expect(tr.hook && tr.hook.anchor.x - x, `the claw on her side, frame ${f}`).toBeCloseTo(bitAt, 1);
  }
  expect(tr.mode).toBe('haul');
});

it('whoever is set down in another place on the line leaves it behind, and the hook they had thrown', () => {
  GameMethods.hasPower = (name: string) => name === 'hook';
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.createCollider(RAPIER.ColliderDesc.cuboid(5, 5, 1).setTranslation(0, 0, -13));
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
  world.step();
  const camera = new PerspectiveCamera(), pos = { x: 0, y: 0, z: 0 };
  camera.updateMatrixWorld();
  setActive(true);
  for (const frames of [2, 20]) { // still on its way; bitten
    const tr = makeTravel();
    const step = () => travelPlayer(tr, { dt: 1 / 60, grounded: false, live: true, jumped: false, input: getInput(), camera, pos, vx: 0, vy: 0, vz: 0, face: null, world, rapier: RAPIER, body, filter: () => true });
    setIntent('hook', true);
    for (let f = 0; f < frames; f++) step();
    expect([tr.mode, !!tr.next]).toEqual(frames > 2 ? ['haul', false] : [null, true]);
    setIntent('hook', false);
    pos.y = 85; // the wall is still there, and they are not
    leaveTravel();
    step();
    expect([tr.mode, tr.hook, tr.next, travelPose.line]).toEqual([null, null, null, 0]);
    pos.y = 0;
  }
});
