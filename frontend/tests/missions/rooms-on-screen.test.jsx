// @vitest-environment jsdom
// What every mission's rooms are made of, mounted and stepped: the prize that stands up out of a chest, and the carved stone of the halls.
import React from 'react';
import { expect, it, vi } from 'vitest';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
let now = 1000;
vi.mock('../../src/game/worldClock.ts', async (real) => ({ ...(await real()), worldNow: () => now }));
vi.mock('../../src/render/surface.ts', async (real) => { const { MeshBasicMaterial } = await import('three'), m = new MeshBasicMaterial(); return { ...(await real()), surface: () => m, surfacesHere: () => Promise.resolve(), mirroredSky: { paint() {}, texture: null } }; });
const { mountR3F } = await import('../gates/_r3f.jsx');
const { act } = await import('@react-three/fiber');
const { Chest } = await import('../../src/missions/props.tsx');
const { PointLightPool } = await import('../../src/render/lightPool.tsx');
const { HallView } = await import('../../src/missions/halls/HallView.tsx');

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

it('a hall is seen once its mason has made it, and leaves nothing on the card when it goes', async () => {
  const water = { face: 0, strength: 1, dry: false };
  const root = await mountR3F(<HallView name="mirrorStand" water={water} />), stones = () => all(root).filter((o) => o.isMesh);
  expect(stones()).toHaveLength(0);
  for (let i = 0; i < 200 && !stones().length; i++) { await act(() => new Promise((r) => setTimeout(r, 5))); await root.step(1); }
  const [first] = stones(), gone = vi.fn();
  expect(first.geometry.getAttribute('position').count).toBeGreaterThan(100);
  first.geometry.addEventListener('dispose', gone);
  await root.unmount();
  expect(gone).toHaveBeenCalled();
});
