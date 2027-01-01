// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import React from 'react';
import * as THREE from 'three';
import { modelsFromDisk } from './_modelsFromDisk.js';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
modelsFromDisk();
const { mountR3F } = await import('../gates/_r3f.jsx');
const { BeastAvatar } = await import('../../src/render/BeastAvatar.tsx');
const { BEAST_FORMS } = await import('../../src/game/beasts.js');
const { useGameStore } = await import('../../src/store/useGameStore');
const { EVENTS, emit } = await import('../../src/game/eventBus.ts');
const { changing } = await import('../../src/game/beastMorph.ts');
const { deeds } = await import('../../src/game/playerDeeds.ts');
const { me } = await import('../../src/net/players.ts');
const { BodyMotion } = await import('../../src/motion/body.ts');
const { BEASTS } = await import('../../src/render/beastForms.ts');
const { characterModelUrl, loadCharacterModel } = await import('../../src/render/characterModels.js');

it('a beast runs head first: its face is where the player looks, at any yaw', async () => {
  for (const el of Object.keys(BEAST_FORMS)) {
    useGameStore.setState({ beastFormActive: true, activeBeastForm: el });
    const r = await mountR3F(<BeastAvatar />);
    const { scene, camera } = r.three();
    const avatar = scene.getObjectByName('beast');
    for (const yaw of [0, 0.7, 2.5]) {
      camera.rotation.set(0, yaw, 0, 'YXZ');
      await r.step(1);
      scene.updateMatrixWorld(true);
      const look = camera.getWorldDirection(new THREE.Vector3());
      const face = avatar.getWorldDirection(new THREE.Vector3()); // +Z, where the models have their heads
      expect(face.dot(look), `${el} at yaw ${yaw}: the player sees its face`).toBeGreaterThan(0.99);
    }
    await r.unmount();
  }
});

it('a player whom nobody has hurt turns into a beast without a flash and a flinch', async () => {
  const flinch = vi.spyOn(BodyMotion.prototype, 'flinch');
  await loadCharacterModel(BEASTS.ice.url); // one that plays a recorded flinch
  useGameStore.setState({ playerHealth: 100, beastFormActive: true, activeBeastForm: 'ice' });
  const r = await mountR3F(<BeastAvatar />);
  let white = 0;
  const watch = async (steps) => { for (let i = 0; i < steps; i++) { await r.step(1); r.three().scene.traverse((o) => { white = Math.max(white, o.material?.userData?.rim?.uFlash?.value ?? 0); }); } };
  await watch(20);
  expect([white, flinch.mock.calls.length]).toEqual([0, 0]);
  useGameStore.setState({ playerHealth: 80 });
  await watch(3);
  expect(white, 'SETUP: a blow shows').toBeGreaterThan(0);
  await r.unmount();
});

it('the golem a player becomes and the three giants of ore are one model, each giant in colours of its own', async () => {
  const golem = await loadCharacterModel(BEASTS.arcane.url), root = golem.gltf.scene.getObjectByName('root').position.y;
  const parts = ({ gltf }) => { const out = {}; gltf.scene.traverse((o) => { if (o.isSkinnedMesh) out[o.name] = o; }); return out; };
  const own = parts(golem), before = Object.fromEntries(Object.entries(own).map(([name, m]) => [name, m.geometry.getAttribute('color')]));
  const giants = await Promise.all(['iron', 'gold', 'diamond'].map(async (missionOre) => parts(await loadCharacterModel(characterModelUrl({ id: 1, type: 'oreheart', missionOre })))));
  const colours = new Set();
  for (const giant of giants) for (const [name, { geometry, material }] of Object.entries(giant)) {
    const { color, ...rest } = geometry.attributes, { color: _, ...golems } = own[name].geometry.attributes;
    expect(Object.keys(rest).length).toBeGreaterThan(3);
    for (const [k, a] of Object.entries(rest)) expect(a === golems[k], `${name}: its ${k} once more in memory`).toBe(true);
    expect([geometry.index === own[name].geometry.index, material === own[name].material, geometry.userData.ranges], name).toEqual([true, true, own[name].geometry.userData.ranges]);
    if (/-glow$/.test(name)) colours.add([...color.array.slice(0, 3)].join());
  }
  expect(colours.size).toBe(3);
  expect(Object.entries(own).map(([name, m]) => m.geometry.getAttribute('color') === before[name]), 'the golem has its own colours still').not.toContain(false);
  expect(golem.gltf.scene.getObjectByName('root').position.y).toBe(root);
});

it('whoever rises is light for a moment: at a far light from when there is land under them, by a friend\'s hand at once, in deep water too', async () => {
  useGameStore.setState({ beastFormActive: false, activeBeastForm: null });
  const r = await mountR3F(<BeastAvatar />), lit = async (seconds) => { await r.step(Math.ceil(seconds * 60)); return changing.light > 0; };
  try {
    deeds.grounded = false;
    emit(EVENTS.risen, 'shrine', 0, 0);
    expect(await lit(5), 'the land is still to come').toBe(true);
    deeds.grounded = true;
    await r.step(1);
    deeds.grounded = false; // and they leap off
    expect(await lit(3)).toBe(false);
    emit(EVENTS.lifted, me().id);
    expect(await lit(0.1)).toBe(true);
    expect(await lit(3), 'they swim').toBe(false);
  } finally { deeds.grounded = true; await r.unmount(); }
});
