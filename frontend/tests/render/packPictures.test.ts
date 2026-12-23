import { readFile } from 'node:fs/promises';
import { beforeEach, expect, it, vi } from 'vitest';
import { BufferGeometry, Group, Mesh, MeshStandardMaterial, Texture, type CompressedTexture, type WebGLRenderer } from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';

// A villager whose pictures did not come back would stand there as a grey blur for good, so: far off it keeps the small steps
// and the card gets rid of the rest, near by it has them all, and a card that was lost is given everything again.
const URL_ = 'hub-smith.glb', FILE = new URL('../../src/render/models/hub-smith.glb', import.meta.url);
let read = 0, fail = 0, lose: () => void;

/** A graphics device that packs every picture into noughts. */
function device() {
  const buffer = ({ size }: { size: number }) => ({ destroy() {}, mapAsync: async () => { if (fail > 0) { fail--; throw new Error('lost'); } }, getMappedRange: () => new ArrayBuffer(size) });
  const pass = { setPipeline() {}, setBindGroup() {}, dispatchWorkgroups() {}, end() {} };
  return {
    features: new Set(['texture-compression-astc']), lost: new Promise<void>((done) => { lose = done; }), createShaderModule: () => ({}), createBuffer: buffer, createBindGroup: () => ({}),
    createComputePipelineAsync: async () => ({ getBindGroupLayout: () => ({}) }), createTexture: () => ({ destroy() {}, createView: () => ({}) }),
    createCommandEncoder: () => ({ beginComputePass: () => pass, copyBufferToBuffer() {}, finish: () => ({}) }),
    queue: { writeBuffer() {}, copyExternalImageToTexture() {}, submit() {} },
  };
}

const backend = { isWebGPUBackend: true, device: device() };
const flags = new Proxy({}, { get: () => 1 });
vi.stubGlobal('navigator', { gpu: {} });
for (const k of ['GPUBufferUsage', 'GPUTextureUsage', 'GPUMapMode']) vi.stubGlobal(k, flags);
vi.stubGlobal('createImageBitmap', async (b: Blob) => { expect(b.size).toBeGreaterThan(1000); return { width: 1024, height: 1024, close() {} }; });
/** The model as three's loader gives it: what its three textures are read from, and where they stand in the file. */
GLTFLoader.prototype.loadAsync = async () => {
  const bytes = await readFile(FILE), json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString());
  const maps = [0, 1, 2].map(() => new Texture({ width: 1024, height: 1024, close() {} }));
  const scene = new Group().add(new Mesh(new BufferGeometry(), new MeshStandardMaterial({ map: maps[0]!, normalMap: maps[1]!, roughnessMap: maps[2]! })));
  return { scene, parser: { json, associations: new Map(maps.map((t, textures) => [t, { textures }])) } } as unknown as GLTF;
};
const { packWith } = await import('../../src/render/packer.ts');
const { loadModel } = await import('../../src/render/modelLoader.ts');
const { wantPictures } = await import('../../src/render/packPictures.ts');

/** Every picture the model wears, once the card has asked for them. */
function pictures(gltf: GLTF) {
  const all = new Set<CompressedTexture>();
  gltf.scene.traverse((o) => { const m = (o as Mesh<BufferGeometry, MeshStandardMaterial>).material; for (const t of [m?.map, m?.normalMap, m?.roughnessMap]) if (t) all.add(t as CompressedTexture); });
  for (const t of all) t.onUpdate?.(t);
  return [...all];
}
const widths = (gltf: GLTF) => pictures(gltf).map((t) => (t.image as { width: number }).width);

vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] }); // one clock for all of them: the look round is started once
beforeEach(() => {
  vi.stubGlobal('fetch', async () => { read++; return new Response(await readFile(FILE)); });
});

it('a body nobody is near keeps small pictures, and has them whole again when somebody comes', async () => {
  packWith({ backend } as unknown as WebGLRenderer);
  const gltf = await loadModel(URL_);
  expect(widths(gltf)).toEqual([1024, 1024, 1024]);
  expect(pictures(gltf)[0]!.mipmaps!.map((m) => m.data.byteLength > 0), 'the page keeps only the small steps').toEqual([false, false, false, true, true, true, true, true, true, true, true]);
  wantPictures(gltf);
  vi.advanceTimersByTime(30_000);
  expect(widths(gltf)).toEqual([128, 128, 128]);
  const before = read;
  wantPictures(gltf);
  wantPictures(gltf);
  await vi.waitFor(() => expect(widths(gltf)).toEqual([1024, 1024, 1024]));
  expect(read - before).toBe(1);
});

it('a network that is gone leaves it small, is not asked in every frame, and holds nobody else up', async () => {
  const gltf = await loadModel(URL_), warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  wantPictures(gltf);
  vi.advanceTimersByTime(30_000);
  let asked = 0;
  vi.stubGlobal('fetch', async () => { asked++; throw new Error('offline'); });
  for (let i = 0; i < 20; i++) { wantPictures(gltf); await Promise.resolve(); await Promise.resolve(); }
  await vi.waitFor(() => expect(warn).toHaveBeenCalled());
  for (let i = 0; i < 20; i++) wantPictures(gltf);
  expect(asked).toBe(1);
  expect(widths(await loadModel(URL_))).toEqual([1024, 1024, 1024]);
  vi.stubGlobal('fetch', async () => new Response(await readFile(FILE)));
  vi.advanceTimersByTime(16_000);
  wantPictures(gltf);
  await vi.waitFor(() => expect(widths(gltf)).toEqual([1024, 1024, 1024]));
  warn.mockRestore();
});

it('a card lost while a model is packed packs it on the next one', async () => {
  const { bringGraphicsBack } = await import('../../src/render/graphicsBack.ts');
  fail = 1;
  const coming = loadModel(URL_);
  await vi.waitFor(() => expect(fail).toBe(0));
  lose();
  class Backend { isWebGPUBackend = true; device = device(); parameters = {}; }
  const gl = { backend: new Backend(), _animation: { dispose() {} }, _objects: { dispose() {} }, info: { memory: {}, resources: new Set(), memoryMap: null }, init: async () => { backend.device = device(); } };
  vi.stubGlobal('document', { visibilityState: 'visible' });
  expect(await bringGraphicsBack(gl as never, () => {})).toBe(true);
  expect(widths(await coming)).toEqual([1024, 1024, 1024]);
});
