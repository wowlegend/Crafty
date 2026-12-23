// @vitest-environment jsdom
import { it, expect, vi } from 'vitest';
import React from 'react';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
vi.mock('../../src/world/waterMap.worker.js?worker', () => ({ default: class { postMessage() {} terminate() {} } }));
const { mountR3F } = await import('./_r3f.jsx');
const { WaterSurface } = await import('../../src/render/WaterSurface.jsx');
const { SEA_LEVEL } = await import('../../src/world/oceanProfile.js');
const { useGameStore } = await import('../../src/store/useGameStore.jsx');

// Which eyes are under water is the swim's to say (player-swim-gates): not one in a cave, however deep.
it('under WebGPU the water over the whole screen is there for a diver, and not for an eye as deep in a cave', async () => {
  useGameStore.setState({ qualityTier: 'low', submerged: false });
  const r = await mountR3F(<WaterSurface />, { webgpu: true });
  const { scene, camera } = r.three();
  const drowned = async (y, submerged) => {
    camera.position.set(0, y, 0);
    useGameStore.setState({ submerged });
    await r.step(1);
    return [scene.getObjectByName('depths').visible, scene.getObjectByName('water').visible];
  };
  expect(await drowned(SEA_LEVEL - 3, true), 'a diver').toEqual([true, false]);
  expect(await drowned(SEA_LEVEL - 20, false), 'a cave').toEqual([false, true]);
  expect(await drowned(SEA_LEVEL + 2, false), 'over the sea').toEqual([false, true]);
  await r.unmount();
  useGameStore.setState({ submerged: false });
});
