// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import React, { useEffect } from 'react';
vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
vi.mock('@react-three/rapier', () => ({ RigidBody: () => null, CylinderCollider: () => null, CuboidCollider: () => null, useRapier: () => ({}) }));
const hulls = { there: 0 };
vi.mock('../../ship/ShipBody.tsx', () => ({ ShipBody: () => { useEffect(() => { hulls.there += 1; return () => { hulls.there -= 1; }; }, []); return null; } }));
const { mountR3F } = await import('../../../tests/gates/_r3f.jsx');
const { GhostShip } = await import('./scene.tsx');
const { BLOWS } = await import('./rules.ts');

it('the ghost ship weighs nothing until she sails, and nothing once she has gone under', async () => {
  let shown = false, blows = 0;
  const run = { record: () => ({ ghost: blows }), ghost: { shown: () => shown, reel: () => 0, sink: () => 0, hull: { x: 0, y: 28, z: 0, yaw: 0, pitch: 0, roll: 0, spin: 0, rudder: 0 } } };
  const view = await mountR3F(<GhostShip run={run} />);
  const there = async () => { await view.step(3); return hulls.there; };
  expect(await there()).toBe(0);
  shown = true;
  expect(await there()).toBe(1);
  shown = false;
  expect(await there(), 'sailed away from, she is met again').toBe(1);
  shown = true; blows = BLOWS;
  expect(await there(), 'still going under').toBe(1);
  shown = false;
  expect(await there()).toBe(0);
  await view.unmount();
});
