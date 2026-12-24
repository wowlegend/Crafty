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
const { BodyMotion } = await import('../../src/motion/body.ts');
const { BEASTS } = await import('../../src/render/beastForms.ts');
const { loadCharacterModel } = await import('../../src/render/characterModels.js');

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
