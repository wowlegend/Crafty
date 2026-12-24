// @vitest-environment jsdom
// Behind the hero the picture's own eye may stand inside somebody: everything drawn of a body is thrown away near it, and round the
// hero it hides (src/render/mobNodeMaterials.ts), whatever their size and whatever they wear.
import { afterEach, expect, it, vi } from 'vitest';
import React from 'react';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js')); // tests/gates/_r3f.jsx says why

const { modelsFromDisk } = await import('./_modelsFromDisk.js');
modelsFromDisk();
const { mountR3F } = await import('../gates/_r3f.jsx');
const { HoundBody } = await import('../../src/pets/HoundBody.tsx');
const { BodyGlowNodeMaterial, BodyWearNodeMaterial, MobRealNodeMaterial } = await import('../../src/render/mobNodeMaterials.ts');
const { CharacterBody } = await import('../../src/render/CharacterBody.tsx');
const { MOB_MODEL_URLS, loadCharacterModel } = await import('../../src/render/characterModels.ts');
const { whenDrawn } = await import('../_support/whenLoaded.js');

/** What does not open of all that is drawn under `name`, and how many meshes that is of. */
const stays = (scene, name) => {
  const whole = [];
  let all = 0;
  scene.getObjectByName(name).traverse(({ isMesh, name: part, material: m }) => {
    if (!isMesh) return;
    all++;
    if (![MobRealNodeMaterial, BodyGlowNodeMaterial, BodyWearNodeMaterial].some((kind) => m instanceof kind)) whole.push(part);
  });
  return { whole, all };
};

afterEach(() => { vi.restoreAllMocks(); });

it('a full-grown hound at the hero\'s heels opens before the lens, every part of it', async () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  const root = await mountR3F(<HoundBody kind="grown" read={() => ({ x: 0, y: 0, z: 2.6, yaw: Math.PI })} />), { scene } = root.three();
  await whenDrawn(() => scene.getObjectByName('character-body')?.visible, () => root.step(1));
  const { whole, all } = stays(scene, 'character-body');
  expect([whole, all > 0]).toEqual([[], true]);
  await root.unmount();
});

it('an elite opens with its crown on, and a captain with the banner on their back', async () => {
  const { gltf } = await loadCharacterModel(MOB_MODEL_URLS.zombie);
  for (const elite of ['captain', 'blood']) {
    const root = await mountR3F(<CharacterBody gltf={gltf} outline={false} entity={{ type: 'zombie', elite, color: '#445544', health: 10, position: { x: 0, y: 0, z: 0 } }} />);
    await root.step(1);
    const { whole, all } = stays(root.three().scene, 'character-body');
    expect([elite, whole, all > 1]).toEqual([elite, [], true]);
    await root.unmount();
  }
});
