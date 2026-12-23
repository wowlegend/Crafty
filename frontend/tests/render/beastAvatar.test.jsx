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

it('a beast runs head first: its face is where the player looks, at any yaw', async () => {
  for (const el of Object.keys(BEAST_FORMS)) {
    useGameStore.setState({ beastFormActive: true, activeBeastForm: el });
    const r = await mountR3F(<BeastAvatar />);
    const { scene, camera } = r.three();
    const avatar = useGameStore.getState().beastGroupRef.current;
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
