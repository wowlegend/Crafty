// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import React from 'react';
vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
const { mountR3F } = await import('../../tests/gates/_r3f.jsx');
const { Wake } = await import('./Wake.tsx');
const { shipHull } = await import('./ship.ts');
const { seaHere } = await import('../sea/seaHere.ts');
const { tickWorldClock } = await import('../game/worldClock.ts');

it('she leaves a trail that fades behind her, and at rest none is laid on the water', async () => {
  const hull = shipHull(), { berth } = seaHere().cove;
  Object.assign(hull, { x: berth.x, z: berth.z, yaw: 0, y: 28, air: 0 });
  const view = await mountR3F(<Wake />), { camera, scene } = view.three();
  let clock = 1000;
  /** `secs` seconds of her at `v` m/s. */
  const sail = async (secs, v) => {
    hull.vz = -v;
    for (let i = 0; i < secs * 10; i++) { hull.z -= v / 10; clock += 100; tickWorldClock(clock); camera.position.set(hull.x + 20, 32, hull.z); await view.step(1, 0.1); }
  };
  await sail(0.5, 0);
  const trail = scene.children.flatMap(function all(o) { return [o, ...o.children.flatMap(all)]; }).find((o) => o.geometry?.attributes.color?.count === 504);
  const { position, color } = trail.geometry.attributes, laid = () => position.version;
  expect([trail.visible, laid()]).toEqual([false, 0]);
  await sail(3, 12);
  expect(trail.visible).toBe(true);
  expect(Math.max(...Array.from({ length: 140 }, (_, i) => color.getW(i))), 'close behind her').toBeGreaterThan(0.4);
  await sail(3, 0);
  expect(trail.visible, 'it stays on the water for a while').toBe(true);
  await sail(6, 0);
  const then = laid();
  await sail(1, 0);
  expect([trail.visible, laid() - then]).toEqual([false, 0]);
  await view.unmount();
});
