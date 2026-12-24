// The hook against real bodies: what it bites carries it, whoever moves that.
import RAPIER from '@dimforge/rapier3d-compat';
import { afterEach, beforeAll, expect, it } from 'vitest';
import { PerspectiveCamera } from 'three';
import { GameMethods } from '../GameMethods.ts';
import { getInput, resetInput, setActive, setIntent } from '../input/inputState.ts';
import { travelPlayer } from './playerTravel.ts';
import { makeTravel } from './travel.ts';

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
