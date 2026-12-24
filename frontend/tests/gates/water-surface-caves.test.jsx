// @vitest-environment jsdom
import { it, expect, vi } from 'vitest';
import React from 'react';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
/** How high the land stands over the sea, in tenths of a metre, by its x; null and the maps never come. */
const land = vi.hoisted(() => ({ at: null }));
vi.mock('../../src/world/waterMap.worker.js?worker', () => ({ default: class {
  postMessage({ level, seed, step, originX, originZ }) {
    if (!level || !land.at) return;
    const n = 256 * 256;
    this.onmessage({ data: { level, seed, originX, originZ, shape: new Uint16Array(n * 4), kind: new Uint8Array(n * 4), tops: Int16Array.from({ length: n }, (_, k) => land.at(originX + (k % 256) * step)) } });
  }
  terminate() {}
} }));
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

it('the sheet is not drawn, nor the picture copied for it, once the land hides all the water there is', async () => {
  land.at = (x) => (x > 60 ? -50 : x > 30 ? 200 : 20); // the sea lies past a hill
  vi.stubGlobal('Worker', class {});
  useGameStore.setState({ qualityTier: 'med', submerged: false, isSpawnChunkLoaded: true, worldDrawn: true });
  const r = await mountR3F(<WaterSurface />, { webgpu: true });
  const { scene, camera } = r.three(), sheet = () => scene.getObjectByName('water').visible;
  const from = async (y, seconds) => { camera.position.set(0, SEA_LEVEL + y, 0); camera.lookAt(100, SEA_LEVEL + y, 0); await r.step(Math.round(seconds * 60)); return sheet(); };
  expect(await from(4, 0.05), 'its program is built before it may go').toBe(true);
  expect(await from(4, 1), 'behind the hill').toBe(false);
  expect(await from(30, 0.05), 'over the hill').toBe(true);
  expect(await from(4, 0.2), 'a moment after').toBe(true);
  expect(await from(4, 1)).toBe(false);
  await r.unmount();
  vi.unstubAllGlobals();
  land.at = null;
});
