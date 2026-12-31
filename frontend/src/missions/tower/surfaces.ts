// surfaces.ts: what the tower is made of: photographed stone, wood, slate and earth (ambientCG, CC0) on standard
// materials, which both renderers draw. A geometry's uv is in METRES along the face, so one picture lies at one size
// everywhere; `tile` is how many metres it covers. Colours are set here and nowhere else in the tower.
import * as THREE from 'three';
import { clamp01 } from '../../utils/maths.ts';

/** How what is drawn takes the light (roomLight.ts, outsideLook.ts). models.ts puts them here: the worker that cuts the shapes takes this file along, and would take
 *  the whole of three's shading language with it. */
export const looks = {} as typeof import('./roomLight.ts') & typeof import('./outsideLook.ts');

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

const pictures = new Map<string, THREE.Texture>();
/** One of a surface's two pictures, at its own size: every material of that surface shows this one, for WebGPU sends each texture up by itself. */
export function picture(name: SurfaceName, kind: 'color' | 'normal'): THREE.Texture {
  const key = `${name}.${kind}`, had = pictures.get(key);
  if (had) return had;
  const [file, tile] = SURFACES[name], t = new THREE.TextureLoader().load(files[`./textures/${file}.${kind}.webp`]);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  t.repeat.set(1 / tile, 1 / tile);
  if (kind === 'color') t.colorSpace = THREE.SRGBColorSpace;
  pictures.set(key, t);
  return t;
}

let around: THREE.DataTexture | null = null;
/** What glass and gold mirror: the game's world has no surroundings of its own to reflect, so a small room of warm lamps
 *  and tall cool windows is painted once. */
export function surroundings(): THREE.DataTexture {
  if (around) return around;
  const w = 256, h = 128, lit = new Float32Array(w * h * 4);
  const lights = [[30, 74, 9, 26, 255, 246, 224], [92, 78, 5, 30, 214, 232, 250], [128, 70, 8, 22, 255, 206, 140], [186, 76, 10, 28, 235, 246, 255], [232, 72, 5, 24, 255, 214, 150], [150, 112, 60, 8, 176, 196, 214]];
  for (let i = 0; i < w * h; i++) { const up = Math.floor(i / w) / h, o = i * 4; lit[o] = 40 + 52 * up; lit[o + 1] = 38 + 62 * up; lit[o + 2] = 38 + 74 * up; lit[o + 3] = 255; }
  for (const [cx, cy, rx, ry, ...colour] of lights) {
    const far = 1.6 / 1.1; // past this many of its half widths a lamp adds nothing
    for (let y = Math.max(0, Math.ceil(cy - ry * far)); y < Math.min(h, cy + ry * far); y++) for (let x = Math.ceil(cx - rx * far); x < cx + rx * far; x++) {
      const dx = Math.abs(x - cx) / rx, dy = Math.abs(y - cy) / ry, k = clamp01(1.6 - 1.1 * Math.max(dx, dy, (dx + dy) * 0.62)), o = (y * w + ((x + w) % w)) * 4;
      for (let i = 0; i < 3; i++) lit[o + i] += (colour[i] - lit[o + i]) * k;
    }
  }
  const data = Uint8Array.from(lit);
  const t = new THREE.DataTexture(data, w, h);
  t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace;
  t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  around = t;
  return t;
}

const made = new Map<string, THREE.MeshStandardMaterial>();
/** Metal is only as bright as what it mirrors, and the game sets no scene.environment. */
const shine = () => ({ envMap: surroundings(), envMapIntensity: 1.2 });
/** How well each mirrors the windows. */
const GLOSS: Partial<Record<SurfaceName, number>> = { floor: 0.9, trim: 0.8, gold: 0.5 };
/**
 * The one material of a surface, shared by everything made of it. `more` (side, vertexColors, a tint) makes another,
 * kept under its own key.
 */
export function surface(name: SurfaceName, more: THREE.MeshStandardMaterialParameters | null = null): THREE.MeshStandardMaterial {
  const key = more ? `${name}:${JSON.stringify(more)}` : name;
  const had = made.get(key);
  if (had) return had;
  const [, , tint, roughness, metalness, bump] = SURFACES[name];
  const m = looks.sunned({ color: tint, roughness, metalness, ...(name === 'gold' ? shine() : null), ...more }, GLOSS[name] ?? 0);
  m.map = picture(name, 'color');
  m.normalMap = picture(name, 'normal');
  m.normalScale.set(bump, bump);
  if (name === 'trim') looks.bleach(m);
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

const shownBy = (m: THREE.Material) => [...Object.values(m), ...((m.userData.pictures ?? []) as unknown[])].filter((v): v is THREE.Texture => v instanceof THREE.Texture);
/** Takes every material of the tower's off the card but those `kept` (`more`: ones made for a single part), and each picture that none of the kept
 *  shows. Whoever asks for one again has it made anew. */
export function giveBack(kept: ReadonlySet<THREE.Material>, more: Iterable<THREE.Material>) {
  const stay = new Set<THREE.Texture | null>([...kept].flatMap(shownBy)).add(around);
  for (const m of new Set([...more, ...made.values(), ...plains.values()])) {
    if (kept.has(m)) continue;
    for (const t of shownBy(m)) if (!stay.has(t)) t.dispose();
    m.dispose();
  }
  for (const list of [made, plains] as Map<string, THREE.Material>[]) for (const [key, m] of list) if (!kept.has(m)) list.delete(key);
  for (const [key, t] of pictures) if (!stay.has(t)) pictures.delete(key);
}
