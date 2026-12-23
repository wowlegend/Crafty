// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import React from 'react';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
vi.mock('../../src/world/waterMap.worker.js?worker', () => ({ default: class { postMessage() {} terminate() {} } }));
const { mountR3F } = await import('./_r3f.jsx');
const { WaterSurface } = await import('../../src/render/WaterSurface.jsx');
const { surfaceBlockUnderfoot } = await import('../../src/world/climate.js');
const { SEA_LEVEL } = await import('../../src/world/oceanProfile.js');
const { useGameStore } = await import('../../src/store/useGameStore.jsx');

describe('the water over the whole screen, under WebGPU', () => {
  it('is there for an eye in the sea, and not for one in a cave as deep, inland or under the sea bed', async () => {
    let sea = null, land = null;
    for (let x = -1600; x < 1600 && !(sea && land); x += 40) {
      for (let z = -1600; z < 1600; z += 40) {
        const c = surfaceBlockUnderfoot(x, z);
        if (c.isWater && c.groundY < SEA_LEVEL - 6) sea ??= [x, z, c.groundY];
        if (c.surfaceY > SEA_LEVEL + 15) land ??= [x, z];
      }
    }
    expect([sea, land], 'SETUP: no deep sea and no high land').not.toContain(null);
    useGameStore.setState({ qualityTier: 'low' });
    const r = await mountR3F(<WaterSurface />, { webgpu: true });
    const { scene, camera } = r.three();
    const drowned = async (x, y, z) => { camera.position.set(x, y, z); await r.step(1); return scene.getObjectByName('depths').visible; };
    expect(await drowned(sea[0], SEA_LEVEL - 3, sea[1]), 'in the sea').toBe(true);
    expect(await drowned(land[0], SEA_LEVEL - 3, land[1]), 'in a cave under the hills').toBe(false);
    expect(await drowned(sea[0], sea[2] - 4, sea[1]), 'in a tunnel under the sea bed').toBe(false);
    expect(await drowned(sea[0], SEA_LEVEL + 2, sea[1]), 'over the sea').toBe(false);
    await r.unmount();
  });
});
