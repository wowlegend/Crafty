// surfaces.ts: what the tower is made of: photographed stone, wood, slate and earth (ambientCG, CC0) on standard
// materials, which both renderers draw. A geometry's uv is in METRES along the face, so one picture lies at one size
// everywhere; `tile` is how many metres it covers. Colours are set here and nowhere else in the tower.
import * as THREE from 'three';
import { clamp01 } from './shapes.ts';
import { mirrorAgain } from '../../render/graphicsBack.ts';

const files = import.meta.glob<string>('./textures/*.webp', { query: '?url', import: 'default', eager: true });

type Look = readonly [picture: string, tile: number, tint: string, roughness: number, metalness: number, bump: number];
/** name: [picture, metres a repeat, tint over the picture, roughness, metalness, normal strength] */
const SURFACES = {
  wall: ['temple-stone', 3.2, '#FFF1D6', 0.92, 0, 1.1],
  trim: ['travertine', 2.4, '#FFF6E2', 0.7, 0, 0.6],
  floor: ['temple-tiles', 3, '#FFE9CF', 0.6, 0, 0.8],
  rough: ['stone-wall-warm', 3, '#FFE6C0', 0.95, 0, 1.2],
  plank: ['planks-honey', 2.4, '#FFE8C8', 0.7, 0, 1],
  beam: ['planks-dark', 2, '#D9B48C', 0.8, 0, 1],
  slate: ['roof-slate', 2.2, '#8FC3E8', 0.55, 0, 1.4],
  rock: ['rock-cliff', 4.5, '#E3C9AE', 0.95, 0, 1.6],
  earth: ['dirt-pebbles', 3, '#F0D2AC', 1, 0, 1.2],
  grass: ['grass', 2.6, '#C9F08A', 0.95, 0, 1],
  sand: ['sand-soft', 2, '#FFE2A0', 0.9, 0, 1],
  gold: ['gold-old', 1.2, '#FFC861', 0.32, 0.85, 1],
} satisfies Record<string, Look>;
export type SurfaceName = keyof typeof SURFACES;

interface Picture { of: THREE.Texture; copies: THREE.Texture[] }
const loaded = new Map<string, Picture>();
function picture(name: string, kind: 'color' | 'normal', srgb: boolean): Picture {
  const key = `${name}.${kind}`;
  let p = loaded.get(key);
  if (!p) {
    const copies: THREE.Texture[] = [], t = new THREE.TextureLoader().load(files[`./textures/${key}.webp`], () => { for (const c of copies) c.needsUpdate = true; });
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    loaded.set(key, p = { of: t, copies });
  }
  return p;
}

let around: THREE.DataTexture | null = null;
/** What glass and gold mirror: the game's world has no surroundings of its own to reflect, so a small room of warm lamps
 *  and tall cool windows is painted once. */
export function surroundings(): THREE.DataTexture {
  if (around) return around;
  const w = 256, h = 128, data = new Uint8Array(w * h * 4);
  const lights = [[30, 74, 9, 26, 255, 246, 224], [92, 78, 5, 30, 214, 232, 250], [128, 70, 8, 22, 255, 206, 140], [186, 76, 10, 28, 235, 246, 255], [232, 72, 5, 24, 255, 214, 150], [150, 112, 60, 8, 176, 196, 214]];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const up = y / h, o = (y * w + x) * 4;
    let r = 40 + 52 * up, g = 38 + 62 * up, b = 38 + 74 * up;
    for (const [cx, cy, rx, ry, lr, lg, lb] of lights) {
      const dx = Math.abs(((x - cx + w * 1.5) % w) - w / 2) / rx, dy = Math.abs(y - cy) / ry, k = clamp01(1.6 - 1.1 * Math.max(dx, dy, (dx + dy) * 0.62));
      r += (lr - r) * k; g += (lg - g) * k; b += (lb - b) * k;
    }
    data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = 255;
  }
  const t = new THREE.DataTexture(data, w, h);
  t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace;
  t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  around = mirrorAgain(t);
  return t;
}

const made = new Map<string, THREE.MeshStandardMaterial>();
/** Metal is only as bright as what it mirrors, and the game sets no scene.environment. */
const shine = () => ({ envMap: surroundings(), envMapIntensity: 1.2 });
/**
 * The one material of a surface, shared by everything made of it. `more` (side, vertexColors, a tint) makes another,
 * kept under its own key.
 */
export function surface(name: SurfaceName, more: THREE.MeshStandardMaterialParameters | null = null): THREE.MeshStandardMaterial {
  const key = more ? `${name}:${JSON.stringify(more)}` : name;
  const had = made.get(key);
  if (had) return had;
  const [pic, tile, tint, roughness, metalness, bump] = SURFACES[name];
  const m = new THREE.MeshStandardMaterial({ color: tint, roughness, metalness, ...(name === 'gold' ? shine() : null), ...more });
  // The repeat lives in the texture's matrix, so the pictures are cloned per surface and share one upload.
  const own = ({ of, copies }: Picture) => {
    // Not of.clone(): that asks to be sent to the GPU at once, and until the picture has come WebGPU throws on it every frame.
    const c = new THREE.Texture();
    c.source = of.source;
    c.wrapS = of.wrapS; c.wrapT = of.wrapT; c.anisotropy = of.anisotropy; c.colorSpace = of.colorSpace;
    c.repeat.set(1 / tile, 1 / tile);
    if (of.image) c.needsUpdate = true; else copies.push(c);
    return c;
  };
  const colour = picture(pic, 'color', true), normal = picture(pic, 'normal', false);
  m.map = own(colour);
  m.normalMap = own(normal);
  m.normalScale.set(bump, bump);
  m.userData.surface = name;
  made.set(key, m);
  return m;
}
const plains = new Map<string, THREE.Material>();
/** A plain material with no picture: glass, glow, cloth. */
export function plain(key: string, make: () => THREE.Material): THREE.Material {
  let m = plains.get(key);
  if (!m) plains.set(key, m = make());
  return m;
}
