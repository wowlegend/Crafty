// The Isleback's back as play stands on it: the ground its own picture has, solid while it stops for the fire, and a ride round the land on it that throws nobody off.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, expect, it, vi } from 'vitest';
import { makeRide, noteRide, stepCarriers } from '../game/movingGround.ts';
import { moveKinematic } from '../game/kinematicMove.ts';
import { attachIsle, backOf, fromIsle, heightOf, isle, isleGround, onIsle, shapeIsle, stepIsle, toIsle, islebackLive } from './islebackHere.ts';
import { HOME, POND, shapeOf } from './islebackShape.ts';
import { lieOf } from './islebackWood.ts';
import { visitAt } from './islebackWay.ts';
import { seedClimate } from './climate.ts';
import * as THREE from 'three';

vi.mock('../store/useGameStore.tsx', () => ({ useGameStore: { getState: () => ({ gameTime: 0 }) } }));
const raw = gunzipSync(readFileSync(new URL('./range/isleback-body.bin', import.meta.url)));
const shape = shapeOf(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
beforeAll(async () => { await RAPIER.init(); seedClimate(12345); shapeIsle(shape); });

it('is ground from its flank to the hill on its back, and light enough for a phone', () => {
  const back = backOf(shape), high = (x, z) => heightOf(back, { x, z });
  expect(back.corners.length / 3).toBeLessThan(6000);
  expect([high(-26, 0), high(-5.5, -9), high(0, 20), high(0, -40)].map((y) => Math.round(y))).toEqual([4, 9, 12, 13]);
  expect(high(60, 0), 'a wing gives, and is no ground').toBeNull();
});

it('holds the water of its pond all round, and has a level floor for the house', () => {
  const lie = lieOf(shape), round = Array.from({ length: 60 }, (_, i) => (i / 60) * Math.PI * 2);
  const bank = (a) => Math.max(...[1, 1.05, 1.1, 1.15, 1.2].map((r) => lie.height(POND.x + Math.cos(a) * POND.wide * r, POND.z + Math.sin(a) * POND.long * r)));
  expect(round.filter((a) => bank(a) < POND.y)).toEqual([]);
  expect(POND.y - lie.height(POND.x, POND.z), 'to the waist, and no deeper').toSatisfy((d) => d > 0.6 && d < 1.1);
  expect(round.filter((a) => Math.abs(lie.height(HOME.x + Math.cos(a) * 3.8, HOME.z + Math.sin(a) * 3.8) - HOME.y) > 0.35)).toEqual([]);
});

it('has nothing solid round the house but the house: the small one of its picture is gone where the real one stands', () => {
  const back = backOf(shape), c = Math.cos(HOME.turn), s = Math.sin(HOME.turn), solid = [];
  for (let a = 0; a < 64; a++) for (const r of [2.6, 3, 3.4, 3.8, 4.2]) {
    const x = Math.cos(a / 64 * Math.PI * 2) * r, z = Math.sin(a / 64 * Math.PI * 2) * r, across = x * c - z * s, out = x * s + z * c;
    if ((Math.abs(across) > 3.3 || Math.abs(out) > 2.4) && heightOf(back, { x: HOME.x + x, z: HOME.z + z }) - HOME.y > 0.4) solid.push(`${across.toFixed(1)} ${out.toFixed(1)}`);
  }
  expect(solid).toEqual([]);
});

it('carries whoever stands on it all the way round, and lets them through once it is in the haze', () => {
  const physics = new RAPIER.World({ x: 0, y: 0, z: 0 }), mine = attachIsle(physics, RAPIER), visit = visitAt(1775), dt = 1 / 30;
  const kcc = physics.createCharacterController(0.02), ride = makeRide(), at = new THREE.Vector3(), here = new THREE.Vector3();
  kcc.setMaxSlopeClimbAngle(Math.PI / 4); kcc.setMinSlopeSlideAngle(Math.PI / 3.4); kcc.enableSnapToGround(0.3); kcc.setUp({ x: 0, y: 1, z: 0 });
  mine.want();
  islebackLive.clock = visit.at;
  stepIsle(0, dt); physics.step(); stepIsle(1, dt); physics.step();
  expect(isle.solid).toBe(true);
  // On the grass by the pond.
  const spot = { x: -1, z: -2 };
  fromIsle({ ...spot, y: heightOf(isleGround(), spot) + 1.3 }, at);
  const body = physics.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(at.x, at.y, at.z)), collider = physics.createCollider(RAPIER.ColliderDesc.capsule(0.5, 0.4), body);
  physics.step();
  ride.world = physics;
  let fall = 0, far = 0, frame = 2, stood = 0;
  const floorOf = () => { for (let i = 0; i < kcc.numComputedCollisions(); i++) { const c = kcc.computedCollision(i); if (c.normal1.y > 0.5) return c.collider; } return null; };
  for (let t = 0; t < visit.back + 40; t += dt * 2.5, frame++) {
    islebackLive.clock = visit.at + t;
    const ground = kcc.computedGrounded() ? floorOf() : null;
    noteRide(ride, ground, dt);
    stepCarriers(frame, dt);
    fall = ground ? -1 : fall - 30 * dt;
    moveKinematic(body, kcc, collider, { x: 0, y: fall * dt, z: 0 }, undefined, undefined, undefined, ride);
    physics.step();
    toIsle(body.translation(), here);
    if (ground) stood++;
    if (t > 5) far = Math.max(far, Math.hypot(here.x - spot.x, here.z - spot.z));
  }
  expect(onIsle(body.translation())).toBe(true);
  expect(stood / (frame - 2)).toBeGreaterThan(0.9);
  expect(far, 'metres it let them slide').toBeLessThan(2.5);
  islebackLive.clock = visit.at + visit.ends - 5;
  stepIsle(frame + 1, dt);
  expect(isle.solid).toBe(false);
  mine.remove(); islebackLive.clock = null;
});
