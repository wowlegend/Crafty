// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import React from 'react';

/**
 * A POOL WITH NOTHING TO SHOW IS NOT IN THE FRAME. The weather, the sparks and the element zones are always mounted, and
 * each used to be drawn, moved and uploaded every frame while empty: about 630 matrices and seven draws in clear weather.
 * Mounted through R3F's own reconciler (tests/gates/_r3f.jsx): this reads each mesh's `visible`, `count` and how often
 * its instance buffer is sent, idle and then showing. BLIND SPOT: pixels.
 */
vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
const { mountR3F } = await import('./_r3f.jsx');
const { useGameStore } = await import('../../src/store/useGameStore.jsx');
const { WARM_FRAMES } = await import('../../src/render/warmUp.js');
const { WeatherSystem } = await import('../../src/render/WeatherSystem.jsx');
const { GPUSparkSystem } = await import('../../src/world/GPUSparkSystem.jsx');
const { ElementZoneRenderSystem } = await import('../../src/world/ElementZoneRenderSystem.jsx');
const { HurlSystem } = await import('../../src/world/HurlSystem.jsx');
const { requestHurl } = await import('../../src/game/hurlChannel.js');
const { MeadowChunk, MeadowDriver } = await import('../../src/render/Meadow.jsx');
const { meadowClumps } = await import('../../src/world/meadow.js');
const { getLiveZones } = await import('../../src/world/ElementZoneSystem.jsx');

const initial = useGameStore.getInitialState();
let h = null;
afterEach(async () => {
  vi.useRealTimers();
  getLiveZones().zones.length = 0;
  if (h) await h.unmount();
  h = null;
  useGameStore.setState(initial, true);
});

/** Mount past the warm-up, by day, in a built world. */
async function mount(element, state = {}) {
  useGameStore.setState({ isSpawnChunkLoaded: true, isDay: true, playerPosition: { x: 0, y: 60, z: 0 }, ...state });
  h = await mountR3F(element);
  await h.step(1);
  const meshes = [];
  h.three().scene.traverse((o) => { if (o.isInstancedMesh) meshes.push(o); });
  expect(meshes.every((m) => m.visible && m.count === 0), 'an empty pool must stay in the first frames, drawing nothing, to build its program').toBe(true);
  await h.step(WARM_FRAMES);
  return meshes;
}
const shown = (meshes) => meshes.map((m) => (m.visible ? m.count : 'hidden'));
const sends = (meshes) => meshes.map((m) => m.instanceMatrix.version);

describe('the weather', () => {
  it('is out of the frame on a clear day, and fireflies come by night', async () => {
    const meshes = await mount(<WeatherSystem />);
    const idle = sends(meshes);
    await h.step(5);
    expect(shown(meshes)).toEqual(['hidden', 'hidden', 'hidden']);
    expect(sends(meshes), 'a hidden cloud was still written and sent').toEqual(idle);
    useGameStore.setState({ isDay: false });
    await h.step(1);
    expect(shown(meshes).slice(0, 2)).toEqual(['hidden', 'hidden']);
    expect(shown(meshes)[2], 'no fireflies at night').toBeGreaterThan(0);
  });

  it('falls in a storm, as rain or as snow, and leaves the frame when it clears', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const meshes = await mount(<WeatherSystem />);
    vi.advanceTimersByTime(90000);
    await h.step(1);
    const falling = shown(meshes).slice(0, 2);
    expect(falling.filter((n) => n !== 'hidden').length, `the storm shows neither or both: ${falling}`).toBe(1);
    vi.advanceTimersByTime(90000);
    await h.step(1);
    expect(shown(meshes)).toEqual(['hidden', 'hidden', 'hidden']);
  });
});

describe('the sparks', () => {
  it('are in the frame for a burst\'s life only, and draw only the slots it took', async () => {
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const [mesh] = await mount(<GPUSparkSystem />);
    expect(shown([mesh])).toEqual(['hidden']);
    useGameStore.getState().triggerGPUSparks({ x: 0, y: 0, z: 0 }, '#ff0000', 30, 'fireball');
    await h.step(1);
    expect(shown([mesh])).toEqual([30]);
    now = 200;
    useGameStore.getState().triggerGPUSparks({ x: 0, y: 0, z: 0 }, '#ff0000', 10, 'fireball');
    await h.step(1);
    expect(shown([mesh])).toEqual([40]);
    now = 340; // the shortest spark lives 350 ms
    await h.step(1);
    expect(shown([mesh]), 'live sparks were hidden').toEqual([40]);
    now = 1200;
    await h.step(1);
    expect(shown([mesh])).toEqual(['hidden']);
    vi.restoreAllMocks();
  });
});

describe('the element zones', () => {
  it('draw a ring and its skirt while a zone lives, then its scorch, and nothing with none', async () => {
    const meshes = await mount(<ElementZoneRenderSystem />, { isDay: false });
    const idle = sends(meshes);
    await h.step(5);
    expect(shown(meshes)).toEqual(['hidden', 'hidden', 'hidden']);
    expect(sends(meshes)).toEqual(idle);
    getLiveZones().zones.push({ id: 1, kind: 'burning', pos: { x: 1, y: 2, z: 3 }, radius: 2 });
    await h.step(1);
    expect(shown(meshes)).toEqual(['hidden', 1, 1]);
    getLiveZones().zones.length = 0;
    await h.step(2);
    expect(shown(meshes)).toEqual([1, 'hidden', 'hidden']);
  });
});

describe('the hurled blocks', () => {
  it('are out of the frame until one is thrown, and again once it has landed', async () => {
    h = await mountR3F(<HurlSystem />);
    const [group] = h.three().scene.children;
    await h.step(1);
    expect(group.visible).toBe(false);
    requestHurl({ x: 0, y: 2, z: 0 }, { x: 0, y: 0, z: -1 }, '#aaaaaa');
    await h.step(1);
    expect(group.visible && group.children.filter((m) => m.visible).length, 'the thrown block is not drawn').toBe(1);
    for (let i = 0; i < 1200 && group.visible; i++) await h.step(1);
    expect(group.visible, 'the group outlives its last block').toBe(false);
  });
});

describe('a chunk\'s meadow', () => {
  it('is drawn near the camera and leaves the frame where the grass has thinned to nothing', async () => {
    useGameStore.setState({ playerPosition: { x: 0, y: 60, z: 0 }, qualityTier: 'high' });
    const meadow = meadowClumps({ grass: new Uint8Array(256).fill(1), size: 16, originX: 0, originZ: 0, groundAt: () => 40 });
    h = await mountR3F(<><MeadowChunk cx={0} cz={0} meadow={meadow} /><MeadowDriver /></>);
    const [mesh] = h.three().scene.children;
    h.three().camera.position.set(8, 42, 8);
    await h.step(1);
    expect(mesh.visible && mesh.geometry.instanceCount > 0).toBe(true);
    h.three().camera.position.set(4000, 42, 8);
    await h.step(1);
    expect(mesh.visible).toBe(false);
  });
});
