// packPictures.ts: a model's pictures, packed by the graphics chip as they arrive. As plain colour a 1024 picture takes 5.6 MB
// of its memory and packed 1.4, so a body goes from about 17 MB to 4 and a hero from 38 to 9. The files stay WebP, which is a
// third of what a packed picture of the same quality weighs on the way. On a phone the page and the graphics chip share one
// memory, so the page lets go of what the card has; and of a body nobody has been near for a while the card keeps only the
// small steps, which are all that a body that far off shows.
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { packer } from './packer.ts';
import { onGraphicsBack } from './graphicsBack.ts';
import { HALVE_WGSL, packWgsl } from './packWgsl.ts';

const SLOTS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap'] as const;
type Kit = { device: GPUDevice; format: THREE.CompressedPixelFormat; halve: GPUComputePipeline; pack: GPUComputePipeline };
type Picture = { image: ImageBitmap; colour: boolean };
type Step = { data: Uint8Array<ArrayBuffer>; width: number; height: number };

let kit: Promise<Kit | null> | null = null, madeFor: GPUDevice | null = null;
/** What packs, or null where nothing does: WebGL keeps its pictures plain. */
async function theKit(): Promise<Kit | null> {
  if (!globalThis.navigator?.gpu) return null;
  const gl = await packer;
  const { backend } = gl as unknown as { backend?: { isWebGPUBackend?: boolean; device?: GPUDevice } };
  const device = backend?.isWebGPUBackend ? backend.device : null;
  if (!device) { if (backend?.isWebGPUBackend) throw new Error('the graphics device is still being opened'); return null; }
  if (madeFor !== device) { // a card that was lost and came back is another device
    madeFor = device;
    kit = (async () => {
      const astc = device.features.has('texture-compression-astc');
      if (!astc && !device.features.has('texture-compression-bc')) return null;
      const make = (label: string, code: string) => device.createComputePipelineAsync({ label, layout: 'auto', compute: { module: device.createShaderModule({ label, code }) } });
      const [halve, pack] = await Promise.all([make('halve a picture', HALVE_WGSL), make('pack a picture', packWgsl(astc))]);
      return { device, format: astc ? THREE.RGBA_ASTC_4x4_Format : THREE.RGBA_BPTC_Format, halve, pack };
    })();
  }
  return kit;
}

const BLOCK = 16; // bytes for 4 by 4 texels
const blocksOf = (n: number) => Math.ceil(n / 4);

/** The pictures packed, each with every smaller step of it, read back for three to hand to the card as it does any other. */
async function pack({ device, halve, pack: squeeze }: Kit, pictures: Picture[]): Promise<Step[][]> {
  const spent: { destroy(): void }[] = [], keep = <T extends { destroy(): void }>(x: T) => { spent.push(x); return x; };
  const told = (...v: number[]) => {
    const b = keep(device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }));
    device.queue.writeBuffer(b, 0, new Uint32Array([...v, 0, 0, 0].slice(0, 4)));
    return b;
  };
  try {
    let blocks = 0;
    const plans = pictures.map(({ image }) => Array.from({ length: Math.floor(Math.log2(Math.max(image.width, image.height))) + 1 }, (_, i) => {
      const width = Math.max(1, image.width >> i), height = Math.max(1, image.height >> i), first = blocks;
      blocks += blocksOf(width) * blocksOf(height);
      return { width, height, first };
    }));
    const size = blocks * BLOCK;
    const out = keep(device.createBuffer({ size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC }));
    const back = keep(device.createBuffer({ size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }));
    const go = device.createCommandEncoder({ label: 'pack pictures' });
    const work = go.beginComputePass();
    pictures.forEach(({ image, colour }, n) => {
      const steps = plans[n]!;
      const plain = keep(device.createTexture({
        size: [image.width, image.height], mipLevelCount: steps.length, format: 'rgba8unorm',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
      }));
      device.queue.copyExternalImageToTexture({ source: image }, { texture: plain }, [image.width, image.height]);
      const views = steps.map((_, i) => plain.createView({ baseMipLevel: i, mipLevelCount: 1 })), asColour = told(colour ? 1 : 0);
      const run = (pipeline: GPUComputePipeline, resources: GPUBindingResource[], width: number, height: number) => {
        work.setPipeline(pipeline);
        work.setBindGroup(0, device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: resources.map((resource, binding) => ({ binding, resource })) }));
        work.dispatchWorkgroups(Math.ceil(width / 8), Math.ceil(height / 8));
      };
      steps.forEach(({ width, height }, i) => { if (i) run(halve, [views[i - 1]!, views[i]!, { buffer: asColour }], width, height); });
      steps.forEach(({ width, height, first }, i) => run(squeeze, [views[i]!, { buffer: out }, { buffer: told(first) }], blocksOf(width), blocksOf(height)));
    });
    work.end();
    go.copyBufferToBuffer(out, 0, back, 0, size);
    device.queue.submit([go.finish()]);
    await back.mapAsync(GPUMapMode.READ);
    const all = back.getMappedRange();
    return plans.map((steps) => steps.map(({ width, height, first }) => ({ width, height, data: new Uint8Array(all.slice(first * BLOCK, (first + blocksOf(width) * blocksOf(height)) * BLOCK)) })));
  } finally {
    for (const x of spent) x.destroy();
  }
}

/** `pictures` packed, or null where the device can't. A card lost halfway is waited for, and the work done again on the next. */
async function packed(pictures: Picture[]): Promise<{ format: THREE.CompressedPixelFormat; steps: Step[][] } | null> {
  for (;;) {
    const back = new Promise<boolean>((done) => { const leave = onGraphicsBack(() => { leave(); done(true); }); });
    let use: Kit | null = null;
    try {
      use = await theKit();
      return use && { format: use.format, steps: await pack(use, pictures) };
    } catch (error) {
      const lost = await Promise.race([madeFor?.lost.then(() => true) ?? false, back, new Promise<boolean>((done) => { setTimeout(done, 1000, false); })]);
      if (!lost) throw error;
      await back;
    }
  }
}

/** The pictures `gltf` wears, by what they are read from, in the order its materials name them. */
function worn(gltf: GLTF) {
  const mats = new Set<THREE.MeshStandardMaterial>(), pictures = new Map<THREE.Texture['source'], Picture>();
  gltf.scene.traverse((o) => { if (o.isMesh) for (const m of [(o as THREE.Mesh).material].flat()) mats.add(m as THREE.MeshStandardMaterial); });
  for (const m of mats) for (const slot of SLOTS) {
    const t = m[slot], image = t?.image as ImageBitmap | undefined;
    if (t && image?.width && image.width % 4 === 0 && image.height % 4 === 0) pictures.set(t.source, { image, colour: t.colorSpace === THREE.SRGBColorSpace });
  }
  return { mats, pictures };
}

/** A picture on the card: every texture that shows it, which of its file's images it is, and its small steps, which stay here. */
interface Held { shows: THREE.CompressedTexture[]; image: number; colour: boolean; small: Step[] }
interface Model {
  url: string; held: Held[]; whole: boolean; coming: boolean;
  /** Looks since somebody was near; one that nobody ever asked for stays below every count, and is whole for good. */
  idle: number;
  /** No use asking before this: the last try failed. */
  after: number;
}
const models = new Map<object, Model>();

/** The widest step that stays: past WHOLE_M a grown body is under sixty pixels tall on a phone, and these have more than that. */
const SMALL_PX = 128;
export const WHOLE_M = 50;
/** Every LOOK_MS a look at who was near; a kind that nobody was near for so many of them lets its big steps go. A page out of sight doesn't count. */
const LOOK_MS = 5000, LOOKS = 4;
const AGAIN_MS = 15_000;

const NOTHING = new Uint8Array(0);
/** Hands the card `steps` in place of what it had, and lets go of the page's copy of the big ones once it has them. */
function hand(t: THREE.CompressedTexture, steps: Step[]) {
  t.dispose();
  t.mipmaps = steps.map((x) => ({ ...x }));
  t.image = { width: steps[0]!.width, height: steps[0]!.height } as typeof t.image;
  t.onUpdate = () => {
    for (const m of t.mipmaps ?? []) if (m.width > SMALL_PX || m.height > SMALL_PX) m.data = NOTHING;
    t.onUpdate = null;
  };
  t.needsUpdate = true;
}

function rest(model: Model) {
  model.whole = false;
  for (const { shows, small } of model.held) for (const t of shows) hand(t, small);
}

async function wake(model: Model) {
  if (model.whole || model.coming || performance.now() < model.after) return;
  model.coming = true;
  try {
    const answer = await fetch(model.url); // before its turn: a slow network holds nobody else up
    if (!answer.ok) throw new Error(`${answer.status} for ${model.url}`);
    const file = await answer.arrayBuffer();
    await inTurn(async () => {
      const images = await imagesOf(file, model.held.map((h) => h.image));
      try {
        const got = await packed(images.map((image, i) => ({ image, colour: model.held[i]!.colour })));
        if (!got) return;
        model.held.forEach(({ shows }, i) => { for (const t of shows) hand(t, got.steps[i]!); });
        model.whole = true;
      } finally { for (const image of images) image.close(); }
    });
  } catch (error) {
    console.warn(`The pictures of ${model.url} did not come back yet:`, error);
    model.after = performance.now() + AGAIN_MS;
    if (model.idle < 0) setTimeout(() => { model.after = 0; void wake(model); }, AGAIN_MS); // nobody asks for these
  } finally { model.coming = false; }
}

/** Some of the images in a model's file, by their numbers in it, and nothing else of the file. */
async function imagesOf(file: ArrayBuffer, which: number[]): Promise<ImageBitmap[]> {
  const words = new DataView(file), long = words.getUint32(12, true);
  const { images, bufferViews } = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 20, long))) as { images: { bufferView: number; mimeType: string }[]; bufferViews: { byteOffset?: number; byteLength: number }[] };
  return Promise.all(which.map((n) => {
    const { bufferView, mimeType } = images[n]!, { byteOffset = 0, byteLength } = bufferViews[bufferView]!;
    return createImageBitmap(new Blob([new Uint8Array(file, 28 + long + byteOffset, byteLength)], { type: mimeType }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  }));
}

let looking: ReturnType<typeof setInterval> | undefined;
/** Somebody is within WHOLE_M of a body of `gltf`, so its pictures are wanted whole. One that was never asked for keeps them for good. */
export function wantPictures(gltf: object) {
  const model = models.get(gltf);
  if (!model) return;
  model.idle = 0;
  if (!model.whole) void wake(model);
  looking ??= setInterval(() => {
    if (globalThis.document?.hidden) return;
    for (const m of models.values()) if (++m.idle > LOOKS && m.whole) rest(m);
  }, LOOK_MS);
}

// A card that was lost and came back has nothing: the small steps are here, and the rest of them come from the file again.
onGraphicsBack(() => {
  for (const model of models.values()) {
    const near = model.whole || model.idle < 0;
    rest(model);
    if (near) void wake(model);
  }
});

let last: Promise<unknown> = Promise.resolve();
/** One model at a time, so that a village's worth of them never lies plain at once. */
const inTurn = (work: () => Promise<void>) => {
  const mine = last.then(work);
  last = mine.catch(() => {});
  return mine;
};

/** Packs the pictures of `gltf`, read from `url`, where the device can. `imageOf`: which of the file's images a texture shows. */
export async function packPictures(gltf: GLTF, url: string, imageOf: (t: THREE.Texture) => number): Promise<void> {
  const { mats, pictures } = worn(gltf);
  if (!pictures.size) return;
  const held = new Map<THREE.Texture['source'], Held>();
  for (const m of mats) for (const slot of SLOTS) {
    const t = m[slot], p = t && pictures.get(t.source);
    if (p && !held.has(t.source)) held.set(t.source, { shows: [], image: imageOf(t), colour: p.colour, small: [] });
  }
  try {
    await inTurn(async () => {
      const got = await packed([...pictures.values()]);
      if (!got) return;
      const steps = new Map([...pictures.keys()].map((source, i) => [source, got.steps[i]!])), instead = new Map<THREE.Texture, THREE.CompressedTexture>();
      for (const m of mats) for (const slot of SLOTS) {
        const t = m[slot], mine = t && steps.get(t.source);
        if (!t || !mine) continue;
        let p = instead.get(t);
        if (!p) {
          instead.set(t, p = new THREE.CompressedTexture([], mine[0]!.width, mine[0]!.height, got.format));
          Object.assign(p, { name: t.name, colorSpace: t.colorSpace, wrapS: t.wrapS, wrapT: t.wrapT, magFilter: t.magFilter, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: t.anisotropy, channel: t.channel });
          hand(p, mine);
          const h = held.get(t.source)!;
          h.shows.push(p);
          h.small = mine.filter((x) => x.width <= SMALL_PX && x.height <= SMALL_PX);
        }
        m[slot] = p;
      }
      for (const { image } of pictures.values()) image.close?.();
      models.set(gltf, { url, held: [...held.values()], whole: true, coming: false, idle: -Infinity, after: 0 });
    });
  } catch (error) { console.error('A model keeps its pictures plain:', error); }
}
