// packPictures.ts: a model's pictures, packed by the graphics chip as they arrive. As plain colour a 1024 picture takes 5.6 MB
// of its memory and packed 1.4, so a body goes from about 17 MB to 4 and a hero from 38 to 9. The files stay WebP, which is a
// third of what a packed picture of the same quality weighs on the way.
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { letGo, parkedCopy } from './letGo.ts';
import { mayGoSmall } from './nearPictures.ts';
import { packer } from './packer.ts';
import { turn } from '../utils/turns.ts';
import { HALVE_WGSL, packWgsl } from './packWgsl.ts';

const SLOTS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap'] as const;
type Kit = { device: GPUDevice; format: THREE.CompressedPixelFormat; halve: GPUComputePipeline; pack: GPUComputePipeline };
type Picture = { image: ImageBitmap; colour: boolean };
type Packed = { mips: { data: Uint8Array<ArrayBuffer>; width: number; height: number }[] };

let kit: Promise<Kit | null> | null = null, madeFor: GPUDevice | null = null;
/** What packs, or null where nothing does: WebGL keeps its pictures plain. */
async function theKit(): Promise<Kit | null> {
  if (!globalThis.navigator?.gpu) return null;
  const gl = await packer;
  const { backend } = gl as unknown as { backend?: { isWebGPUBackend?: boolean; device?: GPUDevice } };
  const device = backend?.isWebGPUBackend ? backend.device : null;
  if (!device) return null;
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

/** The pictures packed, each with every smaller step of it, read back so that three can hand them over again after a lost card. */
async function pack({ device, halve, pack: squeeze }: Kit, pictures: Picture[]): Promise<Packed[]> {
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
    // One picture to a frame: a hero's nine handed over together held the page for a tenth of a second.
    for (const [n, { image, colour }] of pictures.entries()) {
      await turn();
      const steps = plans[n]!, go = device.createCommandEncoder({ label: 'pack a picture' });
      const plain = keep(device.createTexture({
        size: [image.width, image.height], mipLevelCount: steps.length, format: 'rgba8unorm',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
      }));
      device.queue.copyExternalImageToTexture({ source: image }, { texture: plain }, [image.width, image.height]);
      const work = go.beginComputePass();
      const views = steps.map((_, i) => plain.createView({ baseMipLevel: i, mipLevelCount: 1 })), asColour = told(colour ? 1 : 0);
      const run = (pipeline: GPUComputePipeline, resources: GPUBindingResource[], width: number, height: number) => {
        work.setPipeline(pipeline);
        work.setBindGroup(0, device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: resources.map((resource, binding) => ({ binding, resource })) }));
        work.dispatchWorkgroups(Math.ceil(width / 8), Math.ceil(height / 8));
      };
      steps.forEach(({ width, height }, i) => { if (i) run(halve, [views[i - 1]!, views[i]!, { buffer: asColour }], width, height); });
      steps.forEach(({ width, height, first }, i) => run(squeeze, [views[i]!, { buffer: out }, { buffer: told(first) }], blocksOf(width), blocksOf(height)));
      work.end();
      if (n === pictures.length - 1) go.copyBufferToBuffer(out, 0, back, 0, size);
      device.queue.submit([go.finish()]);
    }
    await back.mapAsync(GPUMapMode.READ);
    const all = back.getMappedRange();
    return plans.map((steps) => ({ mips: steps.map(({ width, height, first }) => ({ width, height, data: new Uint8Array(all.slice(first * BLOCK, (first + blocksOf(width) * blocksOf(height)) * BLOCK)) })) }));
  } finally {
    for (const x of spent) x.destroy();
  }
}

let last: Promise<unknown> = Promise.resolve();
/** `gltf` with its pictures packed, or as it was where the device can't. One model at a time, so that a village's worth of them never lies plain at once. */
export function packPictures(gltf: GLTF): Promise<GLTF> {
  const mine = last.then(async () => {
    const use = await theKit();
    if (!use) return;
    const mats = new Set<THREE.MeshStandardMaterial>();
    gltf.scene.traverse((o) => { if (o.isMesh) for (const m of [(o as THREE.Mesh).material].flat()) mats.add(m as THREE.MeshStandardMaterial); });
    const pictures = new Map<THREE.Texture['source'], Picture>();
    for (const m of mats) for (const slot of SLOTS) {
      const t = m[slot], image = t?.image as ImageBitmap | undefined;
      if (t && image?.width && image.width % 4 === 0 && image.height % 4 === 0) pictures.set(t.source, { image, colour: t.colorSpace === THREE.SRGBColorSpace });
    }
    if (!pictures.size) return;
    const packed = await pack(use, [...pictures.values()]);
    const made = new Map([...pictures.keys()].map((source, i) => [source, packed[i]!.mips]));
    const worn = new Map<THREE.Texture, THREE.CompressedTexture>();
    for (const m of mats) for (const slot of SLOTS) {
      const t = m[slot], mips = t && made.get(t.source);
      if (!t || !mips) continue;
      let p = worn.get(t);
      if (!p) {
        worn.set(t, p = new THREE.CompressedTexture(mips, mips[0]!.width, mips[0]!.height, use.format));
        Object.assign(p, { name: t.name, colorSpace: t.colorSpace, wrapS: t.wrapS, wrapT: t.wrapT, magFilter: t.magFilter, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: t.anisotropy, channel: t.channel, needsUpdate: true });
        const copy = parkedCopy(mips);
        letGo(p, copy);
        mayGoSmall(gltf, p, copy);
      }
      m[slot] = p;
    }
    for (const { image } of pictures.values()) image.close?.();
  }).catch((error) => { console.error('A model keeps its pictures plain:', error); });
  last = mine;
  return mine.then(() => gltf);
}
