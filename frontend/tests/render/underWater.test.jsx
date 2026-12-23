// @vitest-environment jsdom
import { it, expect, vi, afterEach } from 'vitest';
import React from 'react';
import * as THREE from 'three';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
const { mountR3F } = await import('../gates/_r3f.jsx');
const { Ocean } = await import('../../src/render/Ocean.jsx');
const { useGameStore } = await import('../../src/store/useGameStore.jsx');

afterEach(() => useGameStore.setState({ submerged: false }));

/** Atmosphere writes the air's fog before the sea's turn, every frame. */
const air = (scene) => { scene.fog.color.set('#c8d8e8'); scene.fog.density = 0.01; };

it('under the sea the world closes in thick and green, and above it the air is as the hour left it', async () => {
  const m = await mountR3F(<Ocean />);
  const { scene, camera } = m.three();
  scene.fog = new THREE.FogExp2('#c8d8e8', 0.01);
  camera.position.set(-140, 34, 0);
  const shell = () => scene.children.find((o) => o.isMesh && o.material.side === THREE.BackSide);
  air(scene);
  await m.step();
  expect(scene.fog.density).toBe(0.01);
  expect(shell().visible).toBe(false);

  camera.position.y = 20;
  useGameStore.setState({ submerged: true });
  air(scene);
  await m.step();
  const { color, density } = scene.fog;
  expect(density, 'twenty metres off, all but nothing shows').toBeGreaterThan(0.06);
  expect(color.g, 'green over red').toBeGreaterThan(color.r * 3);
  expect(shell().visible, 'the sky still shows through the sea').toBe(true);
  expect(shell().position.distanceTo(camera.position)).toBe(0);
  expect(shell().material.color.getHex()).toBe(color.getHex());

  useGameStore.setState({ submerged: false });
  air(scene);
  await m.step();
  expect(scene.fog.density).toBe(0.01);
  expect(shell().visible).toBe(false);
  await m.unmount();
});
