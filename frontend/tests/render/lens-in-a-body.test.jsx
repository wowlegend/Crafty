// @vitest-environment jsdom
// Behind the hero the picture's own eye may stand inside somebody (src/render/CharacterBody.tsx): they are not drawn then, whatever their size.
import { afterEach, expect, it, vi } from 'vitest';
import React from 'react';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js')); // tests/gates/_r3f.jsx says why

const { modelsFromDisk } = await import('./_modelsFromDisk.js');
modelsFromDisk();
const { mountR3F } = await import('../gates/_r3f.jsx');
const { HoundBody } = await import('../../src/pets/HoundBody.tsx');
const { fightLook } = await import('../../src/fight/fightView.ts');

afterEach(() => { fightLook.out = 0; vi.restoreAllMocks(); });

it('a full-grown hound at the hero\'s heels does not fill the picture from inside, and is seen from beside', async () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  const root = await mountR3F(<HoundBody kind="grown" read={() => ({ x: 0, y: 0, z: 2.6, yaw: Math.PI })} />), { scene, camera } = root.three();
  const body = () => scene.getObjectByName('character-body');
  await vi.waitFor(async () => { await root.step(1); if (!body()?.visible) throw new Error('it has not come'); }, { timeout: 8000 });
  const seen = async (x, y, z) => { camera.position.set(x, y, z); await root.step(1); return body().visible; };
  expect(await seen(0.55, 1.78, 2.9), 'through their own eyes nobody is hidden').toBe(true);
  fightLook.out = 1;
  expect(await seen(0.55, 1.78, 2.9)).toBe(false);
  expect(await seen(0.55, 1.78, -1.2)).toBe(true);
  expect(await seen(2, 1.78, 2.9)).toBe(true);
  await root.unmount();
});
