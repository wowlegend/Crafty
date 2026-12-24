// @vitest-environment jsdom
import { beforeEach, describe, it, expect, vi } from 'vitest';
import { act } from '@react-three/fiber';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
// The far land as the page holds it (world/FarLand.tsx), mounted whole. Its worker says nothing by itself here: the test hands the maps in.
const made = [];
class Quiet { said = []; postMessage(m) { this.said.push(m); } terminate() {} }
vi.mock('../../src/world/farLand.worker.ts?worker', () => ({ default: class extends Quiet { constructor() { super(); made.push(this); } } }));
vi.mock('../../src/render/trees/treeModels.worker.ts?worker', () => ({ default: Quiet }));
const { mountR3F } = await import('../gates/_r3f.jsx');
const { FarLand } = await import('../../src/world/FarLand.tsx');
const { FAR_BLOCKS, FAR_LEVELS, LEVEL_ARRAYS, makeLevel, levelOrigin } = await import('../../src/world/farLevels.ts');

const BLANK = makeLevel(0), BOUNDS = new Float32Array(FAR_BLOCKS * FAR_BLOCKS * 2).map((_, i) => (i % 2 ? 80 : 20));
let view, worker;
/** The worker's answer: every map round (0, 0). */
function maps() {
  const { generation } = worker.said.findLast((m) => m.type === 'seed');
  for (let level = FAR_LEVELS - 1; level >= 0; level--) {
    const arrays = Object.fromEntries(LEVEL_ARRAYS.map((k) => [k, BLANK[k].slice()]));
    worker.onmessage({ data: { type: 'level', generation, level, ox: levelOrigin(0, level), oz: levelOrigin(0, level), bounds: BOUNDS, columns: 0, ms: 1, ...arrays } });
  }
}
/** How many squares of the far land are drawn. */
const shown = () => { let n = 0; view.three().scene.traverse((o) => { if (/^far-land/.test(o.name) && o.visible) n += o.geometry.instanceCount; }); return n; };

beforeEach(async () => {
  view = await mountR3F(<FarLand renderDistance={4} />);
  worker = made.at(-1);
  view.three().camera.position.set(0, 60, 0);
  await view.step(2);
  maps();
  await view.step(10);
  return () => view.unmount();
});

describe('the land past the chunks', () => {
  it('is there after the quality is changed while the camera stands still, as in the pause panel', async () => {
    expect(shown(), 'SETUP: the far land stands').toBeGreaterThan(0);
    await act(async () => { view.render(<FarLand renderDistance={3} />); });
    await view.step(2);
    expect(shown()).toBeGreaterThan(0);
  });

  it('is not made anew each time a fight goes over the line where its maps would move', async () => {
    const from = worker.said.length, asked = (type) => worker.said.slice(from).filter((m) => m.type === type).length, { position } = view.three().camera;
    for (let i = 0; i < 20; i++) { position.x = i % 2 ? 26 : 38; await view.step(2); } // 32 m from the last map's middle, which has room for 62 more
    expect(asked('place')).toBeLessThanOrEqual(1);
    expect(asked('trees')).toBeLessThanOrEqual(1);
    position.x = 200; await view.step(2);
    expect(asked('place'), 'and it goes with whoever goes on').toBeGreaterThan(0);
  });
});
