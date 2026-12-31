// packPictures.ts: a model's pictures, packed by the graphics chip as they arrive. As plain colour a 1024 picture takes 5.6 MB
// of its memory and packed 1.4, so a body goes from about 17 MB to 4 and a hero from 38 to 9. The files stay WebP, which is a
// third of what a packed picture of the same quality weighs on the way.
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { dataCopy, letGo, parkedCopy } from './letGo.ts';
import { mayGoSmall } from './nearPictures.ts';
import { packer } from './packer.ts';
import { keepPictures, keptPictures, stepsOf, type Kept, type KeptPicture } from './keptPictures.ts';
import { onGraphicsBack } from './graphicsBack.ts';
import { turn, type Rank } from '../utils/turns.ts';
import { HALVE_WGSL, packWgsl } from './packWgsl.ts';

const SLOTS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap'] as const;
const A_FRAME = 2 ** 20; // texels handed over in one: more, and the page waits until the card's process has taken them in
type Kit = { device: GPUDevice; format: THREE.CompressedPixelFormat; halve: GPUComputePipeline; pack: GPUComputePipeline };
type Picture = { width: number; height: number; colour: boolean; /** Puts it, plain, where the chip can read it. */ lay(on: GPUTexture, device: GPUDevice, rank?: Rank): void | Promise<void>; /** How many steps `lay` puts there itself; the chip makes the others. */ laid?: number; steps?: number };
/** `flipY` as a texture has it: its first row lies at the foot. A model's never are. */
const ofImage = (image: ImageBitmap, colour: boolean, flipY = false): Picture => ({ width: image.width, height: image.height, colour, lay: async (texture, { queue }, rank) => {
  const { width, height } = image, wide = Math.max(4, Math.floor(A_FRAME / height)); // a panorama goes a piece a frame
  for (let x = 0; x < width; x += wide) {
    if (x) await turn(rank); // behind all the ground's pictures, the dragon's twelve pieces took ten seconds, and every body after it waited
    queue.copyExternalImageToTexture({ source: image, origin: [x, 0], flipY }, { texture, origin: [x, 0] }, [Math.min(wide, width - x), height]);
  }
} });
type Packed = { mips: { data: Uint8Array<ArrayBuffer>; width: number; height: number }[] };

/** The card that draws. While there is none the next is waited for; `gone` is one known to be lost, whether three has heard of it or not. */
async function theCard(gone?: GPUDevice): Promise<GPUDevice | undefined> {
  if (!globalThis.navigator?.gpu) return undefined;
  const gl = await packer as unknown as { _isDeviceLost?: boolean; backend?: { device?: GPUDevice } };
  if (gl._isDeviceLost || (gone && gl.backend?.device === gone)) await new Promise<void>((back) => { const heard = onGraphicsBack(() => { heard(); back(); }); }); // kept plain meanwhile, they would lie four times as large on the next
  return gl.backend?.device;
}
/** What it reads packed, or null where that is nothing packed here. */
const packsAs = ({ features }: GPUDevice) => (features.has('texture-compression-astc') ? THREE.RGBA_ASTC_4x4_Format : features.has('texture-compression-bc') ? THREE.RGBA_BPTC_Format : null);
let kit: Promise<Kit | null> | null = null, madeFor: GPUDevice | null = null;
/** What packs, or null where nothing does: a picture then stays plain. */
async function theKit(device: GPUDevice | undefined): Promise<Kit | null> {
  if (!device) return null;
  if (madeFor !== device) { // a card that was lost and came back is another device
    madeFor = device;
    kit = (async () => {
      const format = packsAs(device);
      if (!format) return null;
      const make = (label: string, code: string) => device.createComputePipelineAsync({ label, layout: 'auto', compute: { module: device.createShaderModule({ label, code }) } });
      const [halve, pack] = await Promise.all([make('halve a picture', HALVE_WGSL), make('pack a picture', packWgsl(format === THREE.RGBA_ASTC_4x4_Format))]);
      return { device, format, halve, pack };
    })();
  }
  return kit;
}

/** A browser may say that the card is lost a moment after the work on it has failed. */
const HEARD_MS = 500;
/** What `work` makes with the kit, or null where nothing packs. What a card had in its hands goes with it when it is lost, and is begun again on the next. */
async function onTheCard<T>(work: (use: Kit) => Promise<T>, gone?: GPUDevice): Promise<T | null> {
  const device = await theCard(gone);
  try {
    const use = await theKit(device);
    return use && await work(use);
  } catch (error) {
    if (!await Promise.race([device!.lost, new Promise<null>((late) => { setTimeout(late, HEARD_MS, null); })])) throw error;
    return onTheCard(work, device);
  }
}

const BLOCK = 16; // bytes for 4 by 4 texels
const blocksOf = (n: number) => Math.ceil(n / 4);

/** The pictures packed, each with every smaller step of it, read back so that three can hand them over again after a lost card; null where nothing came back. */
async function pack({ device, halve, pack: squeeze }: Kit, pictures: Picture[], rank?: Rank, handed = () => {}): Promise<Packed[] | null> {
  const spent: { destroy(): void }[] = [], keep = <T extends { destroy(): void }>(x: T) => { spent.push(x); return x; };
  const told = (...v: number[]) => {
    const b = keep(device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }));
    device.queue.writeBuffer(b, 0, new Uint32Array([...v, 0, 0, 0].slice(0, 4)));
    return b;
  };
  try {
    let blocks = 0;
    const plans = pictures.map((p) => Array.from({ length: p.steps ?? Math.floor(Math.log2(Math.max(p.width, p.height))) + 1 }, (_, i) => {
      const width = Math.max(1, p.width >> i), height = Math.max(1, p.height >> i), first = blocks;
      blocks += blocksOf(width) * blocksOf(height);
      return { width, height, first };
    }));
    const bytes = blocks * BLOCK;
    const out = keep(device.createBuffer({ size: bytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC }));
    const back = keep(device.createBuffer({ size: bytes, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }));
    // A few to a frame: a hero's nine handed over together held the page for a tenth of a second.
    let held = Infinity;
    for (const [n, { colour, lay, laid = 1, ...size }] of pictures.entries()) {
      const texels = size.width * size.height;
      if (held + texels > A_FRAME) { held = 0; await turn(rank); }
      held += texels;
      const steps = plans[n]!, go = device.createCommandEncoder({ label: 'pack a picture' });
      const plain = keep(device.createTexture({
        size: [size.width, size.height], mipLevelCount: steps.length, format: 'rgba8unorm',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
      }));
      await lay(plain, device, rank);
      const work = go.beginComputePass();
      const views = steps.map((_, i) => plain.createView({ baseMipLevel: i, mipLevelCount: 1 })), asColour = told(colour ? 1 : 0);
      const run = (pipeline: GPUComputePipeline, resources: GPUBindingResource[], width: number, height: number) => {
        work.setPipeline(pipeline);
        work.setBindGroup(0, device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: resources.map((resource, binding) => ({ binding, resource })) }));
        work.dispatchWorkgroups(Math.ceil(width / 8), Math.ceil(height / 8));
      };
      steps.forEach(({ width, height }, i) => { if (i >= laid) run(halve, [views[i - 1]!, views[i]!, { buffer: asColour }], width, height); });
      steps.forEach(({ width, height, first }, i) => run(squeeze, [views[i]!, { buffer: out }, { buffer: told(first) }], blocksOf(width), blocksOf(height)));
      work.end();
      if (n === pictures.length - 1) go.copyBufferToBuffer(out, 0, back, 0, bytes);
      device.queue.submit([go.finish()]);
      plain.destroy(); // once the card is done with it: never all of them at once
    }
    handed();
    await back.mapAsync(GPUMapMode.READ);
    const all = back.getMappedRange();
    // A card short of memory only drops the work, and what it never wrote reads as nought, which is no block at all: kept, it would be a black body for the whole visit.
    if (plans.some(([{ first }]) => new Uint32Array(all, first * BLOCK, BLOCK / 4).every((v) => v === 0))) { console.warn('The card packed nothing: these pictures stay plain.'); return null; }
    return plans.map((steps) => ({ mips: steps.map(({ width, height, first }) => ({ width, height, data: new Uint8Array(all.slice(first * BLOCK, (first + blocksOf(width) * blocksOf(height)) * BLOCK)) })) }));
  } finally {
    for (const x of spent) x.destroy();
  }
}

type Mips = Packed['mips'];
const SLOTTED = (gltf: GLTF) => {
  const mats = new Set<THREE.MeshStandardMaterial>();
  gltf.scene.traverse((o) => { if (o.isMesh) for (const m of [(o as THREE.Mesh).material].flat()) mats.add(m as THREE.MeshStandardMaterial); });
  return mats;
};
/** Puts packed pictures in the place of plain ones, by their source. */
function wear(gltf: GLTF, format: THREE.CompressedPixelFormat, made: ReadonlyMap<THREE.Texture['source'], { mips: Mips; from?: KeptPicture }>) {
  const worn = new Map<THREE.Texture, THREE.CompressedTexture>();
  for (const m of SLOTTED(gltf)) for (const slot of SLOTS) {
    const t = m[slot], it = t && made.get(t.source);
    if (!t || !it) continue;
    let p = worn.get(t);
    if (!p) {
      const { mips, from } = it;
      worn.set(t, p = new THREE.CompressedTexture(mips, mips[0]!.width, mips[0]!.height, format));
      Object.assign(p, { name: t.name, colorSpace: t.colorSpace, wrapS: t.wrapS, wrapT: t.wrapT, magFilter: t.magFilter, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: t.anisotropy, channel: t.channel, needsUpdate: true });
      const copy = from ? dataCopy(mips, async () => (await stepsOf(from)).map(({ data }) => data)) : parkedCopy(mips);
      letGo(p, copy);
      mayGoSmall(gltf, p, copy);
    }
    m[slot] = p;
  }
}
/** What stands for a picture of a model that is kept packed (render/readModel.ts), until `wearKept`. */
export interface StandIn { width: number; height: number; kept: KeptPicture }
/** `gltf` in the pictures an earlier visit packed. Whether they are there, and this card can read them. */
export async function wearKept(gltf: GLTF, { format }: Kept, rank?: Rank) {
  const device = await theCard();
  if (!device || packsAs(device) !== format) return false;
  const made = new Map<THREE.Texture['source'], { mips: Mips; from: KeptPicture }>();
  for (const m of SLOTTED(gltf)) for (const slot of SLOTS) {
    const t = m[slot], from = (t?.image as StandIn | undefined)?.kept;
    if (!t || !from || made.has(t.source)) continue;
    try { made.set(t.source, { mips: await stepsOf(from), from }); } catch { return false; } // the store lost what it lists
  }
  await turn(rank);
  wear(gltf, format, made);
  return true;
}

let last: Promise<unknown> = Promise.resolve();
/** `gltf` with its pictures packed, or as it was where the device can't, and kept under `name` for the next visit. The pictures of one model at a time, so that a village's worth of them never lies
 *  plain at once (a player's own waits for no other); the next goes on while the card still packs the last. */
export function packPictures(gltf: GLTF, rank: Rank = 'body', name = ''): Promise<GLTF> {
  let handed = () => {};
  const waits = rank === 'body', before = waits ? last : Promise.resolve();
  if (waits) last = new Promise<void>((go) => { handed = go; });
  return before.then(() => onTheCard(async (use) => {
    const pictures = new Map<THREE.Texture['source'], Picture>(), images = new Set<ImageBitmap>(), lies = new Map<THREE.Texture['source'], number>();
    for (const m of SLOTTED(gltf)) for (const slot of SLOTS) {
      const t = m[slot], image = t?.image as ImageBitmap | undefined;
      if (t && image?.width && image.width % 4 === 0 && image.height % 4 === 0) { pictures.set(t.source, ofImage(image, t.colorSpace === THREE.SRGBColorSpace)); images.add(image); lies.set(t.source, t.userData.lies as number); }
    }
    if (!pictures.size) return;
    const packed = await pack(use, [...pictures.values()], rank, handed);
    if (!packed) return;
    const made = new Map([...pictures.keys()].map((source, i) => [source, packed[i]!]));
    if ([...lies.values()].every((at) => at !== undefined)) keepPictures(name, use.format, Object.fromEntries([...made].map(([source, { mips }]) => [lies.get(source)!, mips])));
    wear(gltf, use.format, made);
    for (const image of images) image.close?.();
  })).catch((error) => { console.error('A model keeps its pictures plain:', error); }).then(() => { handed(); return gltf; });
}

/** One size of an array: every picture's bytes, one after another. */
export interface Level { data: Uint8Array<ArrayBuffer>; width: number; height: number }
/** `levels` of an array of `depth` pictures, packed a picture at a time, and what as; null where the device can't. Given one level, the chip makes the smaller. */
export const packLevels = (levels: readonly Level[], depth: number, colour: boolean) => onTheCard(async (use): Promise<{ levels: Level[]; format: THREE.CompressedPixelFormat } | null> => {
  const { width, height } = levels[0]!;
  if (width % 4 || height % 4) return null;
  const all = Array.from({ length: depth }, (_, i): Picture => ({
    width, height, colour, laid: levels.length, steps: levels.length > 1 ? levels.length : undefined,
    lay: (texture, { queue }) => levels.forEach((l, mipLevel) => {
      queue.writeTexture({ texture, mipLevel }, l.data, { offset: i * l.width * l.height * 4, bytesPerRow: l.width * 4 }, [l.width, l.height]);
    }),
  }));
  // A few a buffer, all asked for at once: each answer waits for the frames before it.
  const few = Math.ceil(2 ** 21 / (width * height)), layers = (await Promise.all(Array.from({ length: Math.ceil(depth / few) }, (_, i) => pack(use, all.slice(i * few, (i + 1) * few))))).flat() as (Packed | null)[];
  if (!layers.every((l) => l !== null)) return null;
  return { format: use.format, levels: layers[0]!.mips.map((step, m) => {
    const data = new Uint8Array(step.data.length * depth);
    layers.forEach(({ mips }, i) => data.set(mips[m]!.data, i * step.data.length));
    return { width: step.width, height: step.height, data };
  }) };
});

/** A picture the card itself has drawn, every step of it, packed; null where the device can't. Lost with its card, it is drawn anew by whoever drew it. */
export async function packDrawn(gl: object, drawn: THREE.Texture): Promise<THREE.Texture | null> {
  const use = await theKit(await theCard()), { width, height } = drawn.image as { width: number; height: number };
  if (!use || width % 4 || height % 4) return null;
  const from = (gl as { backend: { get(t: THREE.Texture): { texture: GPUTexture } } }).backend.get(drawn).texture;
  const lay: Picture['lay'] = (texture, device) => {
    const go = device.createCommandEncoder();
    for (let mipLevel = 0; mipLevel < from.mipLevelCount; mipLevel++) go.copyTextureToTexture({ texture: from, mipLevel }, { texture, mipLevel }, [Math.max(1, width >> mipLevel), Math.max(1, height >> mipLevel)]);
    device.queue.submit([go.finish()]);
  };
  const mips = (await pack(use, [{ width, height, colour: false, lay, laid: from.mipLevelCount, steps: from.mipLevelCount }]))?.[0]!.mips;
  if (!mips) return null;
  const p = new THREE.CompressedTexture(mips, width, height, use.format);
  Object.assign(p, { colorSpace: drawn.colorSpace, magFilter: drawn.magFilter, minFilter: drawn.minFilter, anisotropy: drawn.anisotropy, needsUpdate: true });
  return letGo(p, parkedCopy(mips));
}

/** One picture as it came, packed with every smaller step of it, or as it was where the device can't. `colour` as for an array. */
export async function packPhoto(t: THREE.Texture<ImageBitmap>, colour = t.colorSpace === THREE.SRGBColorSpace): Promise<THREE.Texture> {
  try {
    const { image } = t;
    if (image.width % 4 || image.height % 4) return t;
    const packed = await onTheCard(async (use) => ({ mips: (await pack(use, [ofImage(image, colour, t.flipY)]))?.[0]!.mips, format: use.format }));
    if (!packed?.mips) return t;
    const { mips, format } = packed, p = new THREE.CompressedTexture(mips, image.width, image.height, format);
    Object.assign(p, { name: t.name, colorSpace: t.colorSpace, wrapS: t.wrapS, wrapT: t.wrapT, magFilter: t.magFilter, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: t.anisotropy, needsUpdate: true });
    image.close();
    return letGo(p, parkedCopy(mips));
  } catch (error) { console.error('A picture stays plain:', error); return t; }
}

/** Arrays packed on an earlier visit, by `name`, one for each of `keys`, or null: where there are none, or this card reads others. */
export async function arraysOnce(name: string, keys: readonly string[]): Promise<{ levels: Level[]; format: THREE.CompressedPixelFormat; kept: KeptPicture }[] | null> {
  const was = await keptPictures(name);
  if (!was || !keys.every((key) => was.pictures[key])) return null;
  const device = await theCard();
  if (!device || packsAs(device) !== was.format) return null;
  return Promise.all(keys.map(async (key) => ({ levels: await stepsOf(was.pictures[key]!), format: was.format, kept: was.pictures[key]! }))).catch(() => null);
}

const arrayLike = (t: THREE.DataArrayTexture, levels: Level[], format: THREE.CompressedPixelFormat) => Object.assign(
  new THREE.CompressedArrayTexture(levels, levels[0]!.width, levels[0]!.height, t.image.depth, format),
  { name: t.name, colorSpace: t.colorSpace, wrapS: t.wrapS, wrapT: t.wrapT, magFilter: t.magFilter, minFilter: t.minFilter, anisotropy: t.anisotropy, needsUpdate: true });
/** The array an earlier visit packed and kept under `name`, worn as `t` is, whose own picture is not read; or null. */
export async function keptArray(name: string, t: THREE.DataArrayTexture): Promise<THREE.Texture | null> {
  const [was] = await arraysOnce(name, ['all']) ?? [];
  return was ? letGo(arrayLike(t, was.levels, was.format), dataCopy(was.levels, async () => (await stepsOf(was.kept)).map(({ data }) => data))) : null;
}
/** An array of pictures (the ground's, the walls'), packed and kept under `name`, or as it was where the device can't. */
export async function packArray(t: THREE.DataArrayTexture, name = ''): Promise<THREE.Texture> {
  try {
    const { depth } = t.image, packed = await packLevels([t.image as Level], depth, t.colorSpace === THREE.SRGBColorSpace);
    if (!packed) return t;
    keepPictures(name, packed.format, { all: packed.levels });
    return letGo(arrayLike(t, packed.levels, packed.format), parkedCopy(packed.levels));
  } catch (error) { console.error('An array of pictures stays plain:', error); return t; }
}
