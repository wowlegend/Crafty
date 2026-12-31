// @vitest-environment jsdom
// The pictures an earlier visit packed (render/keptPictures.ts): a model wears them with nothing unpacked and nothing asked of the graphics card, and where
// the card is another one they are not worn at all.
import { beforeEach, expect, it, vi } from 'vitest';
import { DataArrayTexture, Group, Mesh, MeshStandardMaterial, RGBA_ASTC_4x4_Format, RGBA_BPTC_Format, SRGBColorSpace, Texture, type CompressedTexture, type WebGLRenderer } from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { fakeDevice } from '../_support/fakeCard.js';

const store = new Map<string, unknown>();
vi.mock('../../src/utils/kept.ts', () => ({ shelf: () => ({ one: async (key: string) => store.get(key), put: async (things: Iterable<[string, unknown]>) => { for (const [key, thing] of things) store.set(key, thing); }, drop: async (key: string) => { store.delete(key); } }) }));
const { packWith } = await import('../../src/render/packer.ts');
const { keptArray, packArray, packPictures, wearKept } = await import('../../src/render/packPictures.ts');
const { keptPictures } = await import('../../src/render/keptPictures.ts');

const { device } = fakeDevice() as unknown as { device: { features: Set<string>; queue: { submit(): void } } };
Object.defineProperty(navigator, 'gpu', { value: {}, configurable: true });
packWith({ backend: { device } } as unknown as WebGLRenderer);
let asked: ReturnType<typeof vi.spyOn>;
beforeEach(() => { store.clear(); device.features = new Set(['texture-compression-bc']); asked = vi.spyOn(device.queue, 'submit'); asked.mockClear(); vi.useFakeTimers({ toFake: ['setTimeout'], shouldAdvanceTime: true }); return () => { vi.useRealTimers(); }; });

/** A model of one part in a coat of `image`, the third picture of its file. */
function model(image: unknown) {
  const map = Object.assign(new Texture(image as ImageBitmap), { colorSpace: SRGBColorSpace });
  map.userData.lies = 2;
  const mesh = new Mesh(undefined, new MeshStandardMaterial({ map }));
  return { gltf: { scene: new Group().add(mesh) } as unknown as GLTF, worn: () => (mesh.material as MeshStandardMaterial).map as CompressedTexture };
}
const steps = (t: { mipmaps?: unknown }) => (t.mipmaps as { width: number; height: number; data: Uint8Array }[]).map((s) => [s.width, s.height, [...s.data].join()]);
const FILE = '/assets/mob-ox-a7VnhP68.glb';

it('a model packed on one visit is worn on the next with nothing asked of the card', async () => {
  const first = model({ width: 8, height: 8, close() {} });
  await packPictures(first.gltf, 'first', FILE);
  expect(first.worn().format).toBe(RGBA_BPTC_Format);
  await vi.advanceTimersByTimeAsync(20000);
  const kept = (await keptPictures(FILE))!, was = kept.pictures[2]!;
  asked.mockClear();
  const next = model({ width: 8, height: 8, kept: was });
  expect(await wearKept(next.gltf, kept, 'first')).toBe(true);
  expect(steps(next.worn())).toEqual(steps(first.worn()));
  expect([next.worn().format, next.worn().colorSpace, asked.mock.calls.length]).toEqual([RGBA_BPTC_Format, SRGBColorSpace, 0]);
});

it('and not on a card that reads others', async () => {
  await packPictures(model({ width: 8, height: 8, close() {} }).gltf, 'first', FILE);
  await vi.advanceTimersByTimeAsync(20000);
  const kept = (await keptPictures(FILE))!;
  device.features = new Set(['texture-compression-astc']);
  expect(kept.format).not.toBe(RGBA_ASTC_4x4_Format);
  expect(await wearKept(model({ width: 8, height: 8, kept: kept.pictures[2] }).gltf, kept, 'first')).toBe(false);
});

it('an array of pictures comes back as it was packed', async () => {
  const like = () => new DataArrayTexture(new Uint8Array(4 * 4 * 4 * 3), 4, 4, 3), name = '/assets/ground-a7VnhP68.avif';
  const packed = await packArray(like(), name) as CompressedTexture;
  await vi.advanceTimersByTimeAsync(20000);
  asked.mockClear();
  const back = await keptArray(name, like()) as CompressedTexture;
  expect(steps(back)).toEqual(steps(packed));
  expect([back.format, (back.image as { depth: number }).depth, asked.mock.calls.length]).toEqual([packed.format, 3, 0]);
});

it('one that the browser lists and no longer has is made again, and an array too', async () => {
  const lost = { steps: [[4, 4, 16]] as const, all: { arrayBuffer: () => Promise.reject(new Error('gone')) } as unknown as Blob };
  expect(await wearKept(model({ width: 4, height: 4, kept: lost }).gltf, { format: RGBA_BPTC_Format, pictures: { 2: lost } }, 'first')).toBe(false);
  store.set('/assets/ground-a7VnhP68.avif', { format: RGBA_BPTC_Format, pictures: { all: lost } });
  expect(await keptArray('/assets/ground-a7VnhP68.avif', new DataArrayTexture(new Uint8Array(4 * 4 * 4), 4, 4, 1))).toBe(null);
});
