// @vitest-environment jsdom
// The blue grotto's rock comes to the physics in pieces, a frame each, and once: all of it in one frame, at each crossing of the line where it turns solid, stopped the
// picture for two or three frames every time.
import { useEffect, type ReactNode } from 'react';
import { expect, it, vi } from 'vitest';
const made: number[] = [];
vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js' as string));
vi.mock('@react-three/rapier', () => ({
  RigidBody: ({ children }: { children: ReactNode }) => children, CuboidCollider: () => null,
  TrimeshCollider: ({ args: [, faces] }: { args: [Float32Array, Uint32Array] }) => { useEffect(() => { made.push(faces.length / 3); }, [faces]); return null; },
}));
vi.mock('../../render/surface.ts', async (load) => ({ ...await load<object>(), surfacesHere: async () => {} }));
import { mountR3F } from '../../../tests/gates/_r3f.jsx';
import { workOf } from '../halls/quarry.ts';
import { BlueGrottos } from './GrottoView.tsx';

it('its rock is made solid piece by piece, once for as long as it is in sight', async () => {
  const rock = await workOf('grotto'), near = { key: '0 0', x: 0, z: 0, y: 18, yaw: 0 };
  const r = await mountR3F(<BlueGrottos grotto={{ near: () => near, since: () => -1 } as never} />), { camera } = r.three();
  const stand = async (x: number, frames: number) => { camera.position.set(x, 30, 0); const most = []; for (let i = 0; i < frames; i++) { const had = made.length; await r.step(); most.push(made.slice(had).reduce((a, b) => a + b, 0)); } return Math.max(...most); };
  await stand(200, 5);
  expect(made).toEqual([]);
  expect(await stand(100, 60), 'triangles in one frame').toBeLessThan(6000);
  expect(made.reduce((a, b) => a + b, 0)).toBe(rock.index.length / 3);
  const had = made.length;
  for (const x of [120, 100, 120, 100]) await stand(x, 5);
  expect(made.length).toBe(had);
  await r.unmount();
});
