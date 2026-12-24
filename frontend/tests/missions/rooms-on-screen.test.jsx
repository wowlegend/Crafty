// @vitest-environment jsdom
// What every mission's rooms are made of, mounted and stepped: the prize that stands up out of a chest, and the dressed stone of the walls.
import React from 'react';
import { expect, it, vi } from 'vitest';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
let now = 1000;
vi.mock('../../src/game/worldClock.ts', async (real) => ({ ...(await real()), worldNow: () => now }));
vi.mock('../../src/render/surface.ts', async (real) => { const { MeshBasicMaterial } = await import('three'), m = new MeshBasicMaterial(); return { ...(await real()), surface: () => m, surfacesHere: () => Promise.resolve(), mirroredSky: { paint() {} } }; });
const { mountR3F } = await import('../gates/_r3f.jsx');
const { act } = await import('@react-three/fiber');
const { Chest } = await import('../../src/missions/props.tsx');
const { PointLightPool } = await import('../../src/render/lightPool.tsx');
const { Stonework } = await import('../../src/missions/StoneworkView.tsx');
const { mirrorPlan } = await import('../../src/missions/mirror/plan.ts');

const all = (root) => { const out = []; root.three().scene.traverse((o) => out.push(o)); return out; };

it('a prize takes its light with it: the chest is empty after it, and nothing there shines', async () => {
  const hall = (open) => <><PointLightPool /><Chest at={{ x: 0, h: 0, z: 0 }} open={open} glow="#FFD98A" prize={<group name="prize" />} /></>;
  const root = await mountR3F(hall(false)), lit = () => Math.max(...all(root).map((o) => (o.isPointLight ? o.intensity : 0)));
  await root.step(2);
  await act(async () => { root.render(hall(true)); });
  await root.step(2);
  expect(lit()).toBe(9);
  now += 60_000;
  await root.step(3);
  expect(lit()).toBe(0);
  await root.unmount();
});

it('a hall keeps its dressed stone while another light is laid on it', async () => {
  const night = () => [0.2, 0.2, 0.4], day = () => [1, 1, 1], dress = { kind: 'ashlar', color: '#FFFFFF' };
  const hall = (shade) => <Stonework plan={mirrorPlan()} ground={-1} shade={shade} wall={dress} floor={dress} />;
  const root = await mountR3F(hall(night)), stones = () => all(root).filter((o) => o.isMesh);
  for (let i = 0; i < 2000 && !stones().length; i++) await root.step(1);
  const dark = stones().map((o) => o.geometry), red = () => stones()[0]?.geometry.getAttribute('color').getX(0);
  expect(dark).toHaveLength(2);
  const was = red();
  await act(async () => { root.render(hall(day)); });
  let bare = 0;
  for (let i = 0; i < 2000 && (!stones().length || stones()[0].geometry === dark[0]); i++) { await root.step(1); if (!stones().length) bare++; }
  expect(bare).toBe(0);
  expect(red()).toBeGreaterThan(was);
  await root.unmount();
});
