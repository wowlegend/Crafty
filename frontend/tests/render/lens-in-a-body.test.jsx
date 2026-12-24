// @vitest-environment jsdom
// Behind the hero the picture's own eye may stand inside somebody: everything drawn of a body is thrown away near it, and round the
// hero it hides (src/render/mobNodeMaterials.ts), whatever their size, whoever they are and whatever they wear.
import { afterEach, expect, it, vi } from 'vitest';
import React from 'react';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js')); // tests/gates/_r3f.jsx says why

const { modelsFromDisk } = await import('./_modelsFromDisk.js');
modelsFromDisk();
const { mountR3F } = await import('../gates/_r3f.jsx');
const { HoundBody } = await import('../../src/pets/HoundBody.tsx');
const { BodyGlowNodeMaterial, BodyWearNodeMaterial, GreatGlowNodeMaterial, MobRealNodeMaterial, OwnBodyNodeMaterial } = await import('../../src/render/mobNodeMaterials.ts');
const { BeastBody } = await import('../../src/render/BeastBody.tsx');
const { BeastAvatar } = await import('../../src/render/BeastAvatar.tsx');
const { BEASTS } = await import('../../src/render/beastForms.ts');
const { CharacterBody } = await import('../../src/render/CharacterBody.tsx');
const { MOB_MODEL_URLS, loadCharacterModel } = await import('../../src/render/characterModels.ts');
const { loadDragonModel } = await import('../../src/dragon/model.ts');
const { WornDragon } = await import('../../src/powers/fx/WornDragon.tsx');
const { useGameStore } = await import('../../src/store/useGameStore');
const { whenDrawn } = await import('../_support/whenLoaded.js');

/** What does not open of all that is drawn under `name`, and how many meshes that is of. */
const stays = (scene, name) => {
  const whole = [];
  let all = 0;
  scene.getObjectByName(name).traverse(({ isMesh, name: part, material: m }) => {
    if (!isMesh) return;
    all++;
    if (m instanceof OwnBodyNodeMaterial || ![MobRealNodeMaterial, BodyGlowNodeMaterial, GreatGlowNodeMaterial, BodyWearNodeMaterial].some((kind) => m instanceof kind)) whole.push(part);
  });
  return { whole, all };
};

afterEach(() => { vi.restoreAllMocks(); useGameStore.setState({ beastFormActive: false, activeBeastForm: null }); });

it('a full-grown hound at the hero\'s heels opens before the lens, every part of it', async () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  const root = await mountR3F(<HoundBody kind="grown" read={() => ({ x: 0, y: 0, z: 2.6, yaw: Math.PI })} />), { scene } = root.three();
  await whenDrawn(() => scene.getObjectByName('character-body')?.visible, () => root.step(1));
  const { whole, all } = stays(scene, 'character-body');
  expect([whole, all > 0]).toEqual([[], true]);
  await root.unmount();
});

it('a friend who is a beast or a dragon opens as well, and the player\'s own beast stays', async () => {
  await Promise.all([loadCharacterModel(BEASTS.arcane.url), loadDragonModel()]);
  const deed = { speed: 0, ahead: 1, vy: 0, grounded: true, bornAt: 0, strikeAt: 0, hurtAt: 0, powerAt: 0 }, flown = { on: 1, x: 0, y: 2, z: 3, yaw: 0, vx: 0, vy: 0, vz: 0, breathes: false, threwAt: 0 };
  const theirs = await mountR3F(<><BeastBody element="arcane" read={() => ({ deed, side: 0, flash: 0 })} /><WornDragon read={() => flown} /></>);
  await theirs.step(2);
  for (const name of ['beast-body', 'worn-dragon']) expect(stays(theirs.three().scene, name), name).toEqual({ whole: [], all: 2 });
  await theirs.unmount();
  useGameStore.setState({ beastFormActive: true, activeBeastForm: 'arcane' });
  const own = await mountR3F(<BeastAvatar />);
  await own.step(2);
  expect(stays(own.three().scene, 'beast-body').whole.length).toBe(2);
  await own.unmount();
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
