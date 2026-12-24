// @vitest-environment jsdom
// Behind the hero the picture's own eye may stand inside somebody: everything drawn of a body is thrown away near it (src/render/mobNodeMaterials.ts), whatever their size.
import { afterEach, expect, it, vi } from 'vitest';
import React from 'react';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js')); // tests/gates/_r3f.jsx says why

const { modelsFromDisk } = await import('./_modelsFromDisk.js');
modelsFromDisk();
const { mountR3F } = await import('../gates/_r3f.jsx');
const { HoundBody } = await import('../../src/pets/HoundBody.tsx');
const { BodyGlowNodeMaterial, MobRealNodeMaterial } = await import('../../src/render/mobNodeMaterials.ts');
const { whenDrawn } = await import('../_support/whenLoaded.js');

afterEach(() => { vi.restoreAllMocks(); });

it('a full-grown hound at the hero\'s heels opens before the lens, every part of it', async () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  const root = await mountR3F(<HoundBody kind="grown" read={() => ({ x: 0, y: 0, z: 2.6, yaw: Math.PI })} />), { scene } = root.three();
  const body = () => scene.getObjectByName('character-body');
  await whenDrawn(() => body()?.visible, () => root.step(1));
  const worn = [];
  body().traverse((o) => { if (o.isMesh) worn.push(o.material); });
  expect(worn.length).toBeGreaterThan(0);
  for (const m of worn) expect(m instanceof MobRealNodeMaterial || m instanceof BodyGlowNodeMaterial, m.type).toBe(true);
  await root.unmount();
});
