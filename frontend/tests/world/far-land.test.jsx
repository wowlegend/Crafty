// @vitest-environment jsdom
import { beforeEach, describe, it, expect, vi } from 'vitest';
import { act } from '@react-three/fiber';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
// The far land as the page holds it (world/FarLand.tsx), mounted whole. Its worker says nothing by itself here: the test hands the maps in.
const made = [], shapes = [];
class Quiet { said = []; postMessage(m) { this.said.push(m); } terminate() {} }
vi.mock('../../src/world/farLand.worker.ts?worker', () => ({ default: class extends Quiet { constructor() { super(); made.push(this); } } }));
vi.mock('../../src/render/trees/treeModels.worker.ts?worker', () => ({ default: class { postMessage(m) { shapes.push(m); } terminate() {} } }));
const { mountR3F } = await import('../gates/_r3f.jsx');
const { FarLand } = await import('../../src/world/FarLand.tsx');
const { bringGraphicsBack } = await import('../../src/render/graphicsBack.ts');
const { FAR_BLOCKS, FAR_LEVELS, FAR_N, LEVEL_ARRAYS, makeLevel, levelOrigin } = await import('../../src/world/farLevels.ts');

const BLANK = makeLevel(0), BOUNDS = new Float32Array(FAR_BLOCKS * FAR_BLOCKS * 2).map((_, i) => (i % 2 ? 80 : 20));
let view, worker, card;
/** A card that keeps what is written to it: by texture, how many bytes on which layer. */
function newCard() {
  const on = new Map(), device = { queue: { writeTexture: ({ texture, origin }, data, { bytesPerRow }, [w, h]) => { expect([w, h, bytesPerRow * h]).toEqual([FAR_N, FAR_N, data.byteLength]); on.get(texture).set(origin[2], data.byteLength); } } };
  return { on, initTexture: (t) => { if (!on.has(t)) on.set(t, new Map()); }, backend: { device, get: (t) => ({ texture: on.has(t) ? t : undefined }) } };
}
/** Layers that hold a map, in the six pictures. */
const written = () => [...card.on.values()].map((layers) => layers.size);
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
  card = Object.assign(view.three().gl, newCard());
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

  it('is held by the card and not by the page, and comes back to a card that takes the place of a lost one', async () => {
    expect(written(), 'SETUP: every map is on the card').toEqual(LEVEL_ARRAYS.map(() => FAR_LEVELS));
    for (const texture of card.on.keys()) expect(texture.image.data, 'a copy in the page').toBe(null);

    Object.assign(card, newCard());
    await bringGraphicsBack({ backend: new (class { parameters = {}; })(), info: { memory: {}, resources: new Set() }, _animation: { dispose() {} }, _objects: { dispose() {} }, init: async () => {} }, () => {});
    await view.step(2);
    expect(shown(), 'land drawn from maps that are not there').toBe(0);
    expect(worker.said.at(-1)).toEqual({ type: 'again' });
    maps();
    await view.step(10);
    expect(written()).toEqual(LEVEL_ARRAYS.map(() => FAR_LEVELS));
    expect(shown()).toBeGreaterThan(0);
  });

  it('has each shape of its forest grown at the one level its picture is taken of', async () => {
    const { growTree } = await import('../../src/render/trees/growTree.ts'), grown = [];
    vi.stubGlobal('self', { postMessage: (m) => grown.push(m) });
    try {
      await import('../../src/render/trees/treeModels.worker.ts');
      globalThis.self.onmessage({ data: shapes.find((ask) => ask.kind === 'pine') });
    } finally { vi.unstubAllGlobals(); }
    expect(grown[0].grown).toEqual([growTree('pine', 0, 1)]);
    expect(new Set(shapes.map((ask) => ask.level))).toEqual(new Set([1]));
  });
});
