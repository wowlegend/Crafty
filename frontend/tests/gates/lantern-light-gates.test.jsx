// @vitest-environment jsdom
// THE LANTERN'S LIGHT (W3-A task script, unit L2): a lantern placed in the world, as the store's own edit path records it
// (setWorldBlocks -> world/lanternIndex.js), asks the light pool for one warm light at its cell's centre, and a mined one
// gives its light back. Driven through the store and the mounted component, not read from the source.
//
// NOT CHECKED HERE: how the light looks (a night lookbook frame of a lantern-ringed outpost judges that), and which
// requests win a pool light (light-pool-gates.test.js holds the pool's ranking).
import { describe, it, expect, vi, afterEach } from 'vitest';
import * as THREE from 'three';
import { mountR3F } from './_r3f.jsx';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));

const { LanternLights, LANTERN_LIGHT } = await import('../../src/render/LanternLights.jsx');
const { pooledLightCount } = await import('../../src/render/lightPool.jsx');
const { useGameStore } = await import('../../src/store/useGameStore');
const { BLOCK_ID } = await import('../../src/world/blockIds.js');

let r = null;
afterEach(async () => { await r?.unmount(); r = null; useGameStore.getState().setWorldBlocks(new Map()); });

/** The pooled lights the scene graph holds as anchors, at their world positions. */
const anchors = (scene) => {
  const out = [];
  scene.traverse((o) => { if (o.type === 'Group' && o.parent === scene) out.push(o.getWorldPosition(new THREE.Vector3()).toArray()); });
  return out;
};

describe('a placed lantern lights its ground', () => {
  it('two lanterns placed ask for two lights at their cells\' centres; one mined gives one back; a stone block asks none', async () => {
    const base = pooledLightCount();
    const set = (cells) => useGameStore.getState().setWorldBlocks(new Map(cells));
    r = await mountR3F(<LanternLights />);
    expect(pooledLightCount(), 'no lantern placed, yet a light was asked for').toBe(base);
    const { act } = await import('@react-three/fiber');
    await act(async () => set([['4_9_-2', BLOCK_ID.lantern], ['-1_3_8', BLOCK_ID.lantern], ['0_5_0', BLOCK_ID.stone]]));
    expect(pooledLightCount() - base, 'two lanterns placed').toBe(2);
    expect(anchors(r.three().scene).sort()).toEqual([[-0.5, 3.5, 8.5], [4.5, 9.5, -1.5]]);
    await act(async () => set([['4_9_-2', BLOCK_ID.lantern], ['0_5_0', BLOCK_ID.stone]]));
    expect(pooledLightCount() - base, 'one lantern mined').toBe(1);
    expect(anchors(r.three().scene)).toEqual([[4.5, 9.5, -1.5]]);
    // Another's: one that stands and has not had its turn to light up, and one that is gone and has not had its turn to go out.
    const { setWorldBlocks } = useGameStore.getState(), blocks = new Map([['4_9_-2', BLOCK_ID.lantern], ['7_9_7', BLOCK_ID.lantern]]);
    await act(async () => setWorldBlocks(blocks, new Map([['7_9_7', false], ['-1_3_8', true]])));
    expect(anchors(r.three().scene).sort()).toEqual([[-0.5, 3.5, 8.5], [4.5, 9.5, -1.5]]);
    await act(async () => useGameStore.setState({ lanternsWait: new Map() }));
    expect(anchors(r.three().scene).sort()).toEqual([[4.5, 9.5, -1.5], [7.5, 9.5, 7.5]]);
    expect(LANTERN_LIGHT.intensity, 'the light is lit').toBeGreaterThan(0);
  });
});
