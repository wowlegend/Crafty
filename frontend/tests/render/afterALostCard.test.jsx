// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { whenDrawn } from '../_support/whenLoaded.js';
import { fakeDevice } from '../_support/fakeCard.js';

const lost = vi.hoisted(() => ({ hear: new Set(), baked: [] }));
vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
vi.mock('../../src/render/graphicsBack.ts', async (real) => ({ ...await real(), onGraphicsBack: (fn) => { lost.hear.add(fn); return () => lost.hear.delete(fn); } }));
vi.mock('../../src/render/trees/treeModels.worker.ts?worker', () => ({ default: class {
  postMessage({ type, kind, variant }) {
    const levels = () => [512, 256].map((size) => ({ width: size, height: size, data: new Uint8Array(4) }));
    setImmediate(() => this.onmessage?.({ data: type === 'layers' ? { type, layers: { detail: levels(), relief: levels() } } : { type, shape: `${kind}-${variant}`, grown: [] } }));
  }
  terminate() {}
} }));
vi.mock('../../src/world/farTreeAtlas.ts', async (real) => {
  const own = await real(), sheet = () => ({ dispose() {} });
  // As a card would: the leaves are asked for, and what it draws holds them or does not.
  return { ...own, bakeTreeAtlas: async (gl, _shapes, layers, size) => { const t = own.atlasLeaves(layers, size); gl.card.ask(t); lost.baked.push(gl.card.has.has(t)); return { colour: sheet(), shape: sheet(), bounds: [], tones: {} }; } };
});
vi.mock('../../src/world/farTreeNodeMaterial.ts', () => ({ createFarTreeNodeMaterial: () => ({ isMaterial: true, dispose() {} }) }));
const { useThree } = await import('@react-three/fiber');
const { mountR3F } = await import('../gates/_r3f.jsx');
const { installLetGo } = await import('../../src/render/letGo.ts');
const { FarTrees } = await import('../../src/world/FarTreesView.tsx');
const { SwardView } = await import('../../src/render/sward/SwardView.tsx');
const { Sward } = await import('../../src/render/sward/sward.ts');
const { crowns } = await import('../../src/render/sward/crowns.ts');
const { worldSeen } = await import('../../src/utils/turns.ts');

let view = null;
afterEach(async () => { await view?.unmount(); view = null; vi.restoreAllMocks(); });
/** Stands `card` on the renderer before anything mounted there looks for it. */
function On({ card, children }) { const gl = useThree((s) => s.gl); gl.card ??= card; gl.backend ??= card; gl.info ??= { render: { drawCalls: 0 } }; return children; }
function newCard(device) {
  const has = new Set(), card = { device, has, updateTexture: (t) => { has.add(t); }, ask: (t) => { if (!has.has(t)) card.updateTexture(t, {}); } };
  installLetGo(card);
  return card;
}
const comesBack = (device) => { const { gl } = view.three(); gl.card = gl.backend = newCard(device); for (const fn of lost.hear) fn(); };

it('the far forest is drawn again with its leaves, not before they are back', async () => {
  const source = { world: null, generation: 0, trees: new Map(), treesVersion: 0, worker: { postMessage() {} } };
  view = await mountR3F(<On card={newCard('one')}><FarTrees source={source} reach={[420, 500]} cut={{}} /></On>, { webgpu: true });
  await whenDrawn(() => lost.baked.length, () => view.step());
  comesBack('two');
  await whenDrawn(() => lost.baked.length > 1, () => view.step());
  await view.step(3);
  expect(lost.baked).toEqual([true, true]);
});

it('the thick grass is made anew on the card that came back', async () => {
  const load = vi.spyOn(Sward.prototype, 'load').mockResolvedValue(undefined), stands = vi.fn();
  view = await mountR3F(<On card={newCard('one')}><SwardView bodies={[]} shown={() => true} onStands={stands} /></On>, { webgpu: true });
  comesBack('two');
  await view.step(2);
  expect(load.mock.calls).toEqual([['one'], ['two']]);
  expect(stands, 'the plain grass stands until it is').toHaveBeenLastCalledWith(false);
});

it('on a first visit nothing of the thick grass is made before the world has been seen', async () => {
  const load = vi.spyOn(Sward.prototype, 'load').mockResolvedValue(undefined);
  crowns.due = false;
  worldSeen(false);
  try {
    view = await mountR3F(<On card={newCard('one')}><SwardView bodies={[]} shown={() => true} onStands={() => {}} /></On>, { webgpu: true });
    await view.step(3);
    expect([load.mock.calls.length, crowns.due]).toEqual([0, false]);
    worldSeen(true);
    await whenDrawn(() => load.mock.calls.length, () => view.step());
    expect(crowns.due).toBe(true);
  } finally { worldSeen(null); }
});

it('a card that cannot draw the thick grass gets back all that was made for it, and is not asked again', async () => {
  const load = vi.spyOn(Sward.prototype, 'load').mockResolvedValue(undefined), stands = vi.fn(), given = vi.fn();
  view = await mountR3F(<On card={newCard('one')}><SwardView bodies={[]} shown={() => true} onStands={stands} /></On>, { webgpu: true });
  const mesh = () => view.three().scene.getObjectByName('sward');
  await whenDrawn(mesh, () => view.step());
  const { sward } = mesh().userData;
  sward.target.addEventListener('dispose', given);
  sward.broke(); // its first pictures drew a complaint
  await view.step(3);
  expect(given, 'its pictures are as large as the screen').toHaveBeenCalled();
  comesBack('two');
  await view.step(3);
  expect([mesh(), load.mock.calls.length]).toEqual([undefined, 1]);
});

it('a card that will not build its programs gets its lists back', async () => {
  const { device, live } = fakeDevice();
  vi.stubGlobal('fetch', async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(1024) }));
  try {
    await new Sward().load(device);
    const all = live.buffers.size;
    device.createRenderPipelineAsync = async () => { throw new Error('no'); };
    await expect(new Sward().load(device)).rejects.toThrow('no');
    expect([all > 10, live.buffers.size]).toEqual([true, all]);
  } finally { vi.unstubAllGlobals(); }
});
