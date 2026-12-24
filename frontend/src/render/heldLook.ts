// What real materials on a held weapon reflect, and how each part of a forged model is drawn (scripts/art/forge). Polished
// metal and ice are mostly what they mirror, so they need a sky: a small picture painted from the sky frame's own colours
// (render/mood.js), turned with the head by its reader, so a blade glints as the player looks round. Pure three, no JSX.
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mirrorAgain } from './graphicsBack.ts';
import { installValueFloor } from './valueFloor.ts';

const W = 128, H = 64;
const RGB = ['r', 'g', 'b'] as const;
// Repaint when a colour has moved this far, as a share of the brightest, or the light has turned this many radians: the
// clock turns slowly, and three filters each picture for rough surfaces in a hundred small draws.
const DRIFT = 0.04;
const TURN = 0.15;
/** It rests this long between two, ms, unless a night was slept through: each is dozens of passes at once. */
const REST_MS = 20000;
const LEAP = 0.4;

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hash = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
/** Soft clouds round the horizon, once: a mirror with nothing in it but a gradient looks like plastic. */
function cloudField() {
  const at = (u: number, v: number, n: number) => {
    const x = u * n, y = v * n * 0.5, i = Math.floor(x), j = Math.floor(y);
    const fx = smooth(0, 1, x - i), fy = smooth(0, 1, y - j);
    const h = (a: number, b: number) => hash(((a % n) + n) % n, b);
    return (h(i, j) * (1 - fx) + h(i + 1, j) * fx) * (1 - fy) + (h(i, j + 1) * (1 - fx) + h(i + 1, j + 1) * fx) * fy;
  };
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = x / W, v = y / H;
    const n = at(u, v, 7) * 0.55 + at(u + 0.31, v, 15) * 0.3 + at(u + 0.7, v, 31) * 0.15;
    out[y * W + x] = smooth(0.5, 0.66, n);
  }
  return out;
}

const COLOURS = ['skyTop', 'skyMid', 'skyHorizon', 'hemiGround', 'keyColor'] as const;
const AMOUNTS = ['keyIntensity', 'hemiIntensity', 'daylight'] as const;
/** What of a sky frame (render/mood.js) it is painted from. */
type Sky = Record<typeof COLOURS[number], THREE.Color> & Record<typeof AMOUNTS[number], number> & { keyDir: readonly number[] };

/** The sky a held thing mirrors: `texture` is an equirect picture (world directions), `paint(frame)` redraws it from a sky
 *  frame when that frame has moved enough to see, and says when it is done: at once, or `rows` of its rows a call, so a
 *  repaint in play is a millisecond in each of a few frames and not all of it in one. `share` is how much of the sky's light comes to the eye. */
export function makeHeldSky() {
  const data = new Uint16Array(W * H * 4).fill(THREE.DataUtils.toHalfFloat(1));
  const texture = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.LinearSRGBColorSpace;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.wrapS = THREE.RepeatWrapping;
  texture.name = 'held-sky';
  const clouds = cloudField();
  const was = new Float32Array(20).fill(-9);
  const now = new Float32Array(20);
  const dir = new THREE.Vector3();
  const key = new THREE.Vector3();
  const half = THREE.DataUtils.toHalfFloat;
  const painting = { skyTop: new THREE.Color(), skyMid: new THREE.Color(), skyHorizon: new THREE.Color(), hemiGround: new THREE.Color(), keyColor: new THREE.Color(), keyIntensity: 0, hemiIntensity: 0, daylight: 0 };
  let row = H; // the next to paint; H when the picture is whole
  let beganAt = -Infinity;
  function begin(f: Sky, share: number) {
    for (let i = 0; i < COLOURS.length; i++) f[COLOURS[i]].toArray(now, i * 3);
    now[15] = f.keyIntensity * share / 3; now[16] = f.keyDir[0]; now[17] = f.keyDir[1]; now[18] = f.keyDir[2]; now[19] = f.daylight;
    let far = 0;
    for (let i = 0; i < 20; i++) far = Math.max(far, Math.abs(now[i] - was[i]) * (i > 15 && i < 19 ? DRIFT / TURN : 1));
    if (far < DRIFT) return false;
    if (far < LEAP && performance.now() - beganAt < REST_MS) return false;
    beganAt = performance.now();
    was.set(now);
    key.fromArray(f.keyDir).normalize();
    for (const k of COLOURS) painting[k].copy(f[k]);
    for (const k of AMOUNTS) painting[k] = f[k];
    painting.keyIntensity *= share; painting.hemiIntensity *= share;
    row = 0;
    return true;
  }
  function paint(sky: Sky, rows = H, share = 1) {
    if (row === H && !begin(sky, share)) return false;
    const f = painting, end = Math.min(H, row + rows);
    // The land under a haze of sky: silver that mirrors bare warm earth reads as brown iron.
    const lit = 0.42 * Math.min(1.2, f.hemiIntensity + f.keyIntensity * 0.25);
    const grey = (f.hemiGround.r + f.hemiGround.g + f.hemiGround.b) / 3;
    const cloud = 0.55 + 0.75 * f.daylight;
    const k = f.keyIntensity;
    for (let y = row; y < end; y++) {
      const lat = (y + 0.5) / H * Math.PI - Math.PI / 2; // row 0 looks straight down (a DataTexture's first row is v = 0)
      const up = Math.sin(lat), flat = Math.cos(lat);
      const toMid = smooth(0.02, 0.3, up), toTop = smooth(0.25, 0.95, up), land = smooth(0.02, -0.06, up);
      const deep = 1 - 0.5 * smooth(-0.05, -0.9, up);
      for (let x = 0; x < W; x++) {
        const lon = ((x + 0.5) / W - 0.5) * 2 * Math.PI;
        dir.set(Math.cos(lon) * flat, up, Math.sin(lon) * flat);
        const sun = Math.max(0, dir.dot(key));
        const glow = 0.35 * sun ** 6 + 5 * sun ** 90;
        const c = clouds[y * W + x] * smooth(0.0, 0.18, up) * smooth(1, 0.55, up) * cloud;
        const o = (y * W + x) * 4;
        for (let i = 0; i < 3; i++) {
          const p = RGB[i];
          let s = f.skyHorizon[p] + (f.skyMid[p] - f.skyHorizon[p]) * toMid;
          s += (f.skyTop[p] - s) * toTop;
          s += (Math.max(f.skyHorizon[p], f.skyMid[p]) * 1.25 - s) * Math.min(1, c);
          s += glow * k * f.keyColor[p] * 0.4;
          data[o + i] = half(s * (1 - land) + ((f.hemiGround[p] * 0.2 + grey * 0.35) * lit + f.skyMid[p] * 0.45) * deep * land);
        }
      }
    }
    row = end;
    if (row < H) return false;
    texture.needsUpdate = true;
    texture.needsPMREMUpdate = true;
    return true;
  }
  mirrorAgain(texture);
  return { texture, paint };
}

let shared: ReturnType<typeof makeHeldSky> | null = null;
/** The one sky that all metal and ice mirrors: in the player's hands, in a friend's, on the ground and in the halls. */
export const heldSky = (): THREE.Texture => (shared ??= makeHeldSky()).texture;
/** For ViewmodelLayer alone, which is there whenever the player is. Two that paint it in turn, each with a share of the light of its own, have it
 *  painted and filtered anew six times a second in the dark, and all that shines flickers between the two. */
export const paintHeldSky: ReturnType<typeof makeHeldSky>['paint'] = (sky, rows, share) => (shared ??= makeHeldSky()).paint(sky, rows, share);

/** How bright a forged model's own light is, over the bloom's threshold. */
export const HELD_GLOW = { emissive: 1.25, glow: 2.4, veil: 0.9 } as const;
const ICE_GLOW = 0.3;

/** The kind of a forged part, from its mesh's name. */
const kindOf = (name: string) => (/-(glow|ice|veil)$/.exec(name)?.[1] as 'glow' | 'ice' | 'veil' | undefined) ?? 'paint';

/** Baked metal, wood, leather or stone, from the material its file carries. */
function paintMaterial(source: THREE.MeshStandardMaterial, floor: number) {
  const m = source.clone();
  if (m.emissiveMap) m.emissiveIntensity = HELD_GLOW.emissive;
  return installValueFloor(m, floor);
}

/**
 * Clear ice, as three draws of one shape: the far walls, the near walls, and what the near walls mirror, added on top. A
 * see-through surface fades its own highlights with it, and ice is little but highlights.
 */
function iceMaterials(source: THREE.MeshStandardMaterial) {
  const far = source.clone(), near = source.clone(), shine = source.clone();
  for (const m of [far, near, shine]) { m.transparent = true; m.depthWrite = false; m.aoMap = null; }
  far.side = THREE.BackSide;
  far.opacity = 0.75;
  // Ice holds a little light of its own, or it goes black at night with nothing bright to mirror.
  near.emissive.setScalar(ICE_GLOW);
  near.emissiveMap = near.map;
  Object.assign(shine, { map: null, blending: THREE.AdditiveBlending });
  shine.color.setScalar(0);
  return [far, near, shine];
}

type Drawn<Kind extends string, M> = Kind extends string ? { kind: Kind; material: M } : never;
/** One draw of a forged model. `node` names the part the game may move by itself (a shard, a lid), or is ''. */
export type HeldPart = { key: string; node: string; geometry: THREE.BufferGeometry; order: number } & (Drawn<'glow' | 'veil', THREE.MeshBasicMaterial> | Drawn<'ice' | 'paint', THREE.MeshStandardMaterial>);
export interface HeldParts {
  parts: HeldPart[];
  /** Each moving part's pivot. */
  at: Record<string, [x: number, y: number, z: number]>;
  light: keyof typeof LIGHT | null;
  /** The parts that ride loose by the rest. */
  drift: string[];
  alive: boolean;
}

/**
 * What to draw for a forged model (scripts/art/forge). The caller disposes the materials; the geometry and the pictures stay
 * with the file. `sky` is what they mirror where the scene has nothing to.
 */
export function heldParts(gltf: GLTF, { floor = 0.2, sky = null }: { floor?: number; sky?: THREE.Texture | null } = {}): HeldParts {
  const parts: HeldPart[] = [];
  const at: HeldParts['at'] = {};
  const own = gltf.scene.name;
  gltf.scene.traverse((it) => {
    if (!it.isMesh) return;
    const o = it as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    const name = o.name.replace(/_\d+$/, ''); // the loader numbers a mesh that shares its file's name
    const kind = kindOf(name);
    const node = name.replace(own, '').replace(/^-/, '').replace(/-?(glow|ice|veil)$/, '');
    if (node) at[node] ||= o.position.toArray();
    const of = (order: number, k = '') => ({ key: name + k, node, geometry: o.geometry, order });
    if (kind === 'glow') parts.push({ ...of(0), kind, material: new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color().setScalar(HELD_GLOW.glow) }) });
    else if (kind === 'veil') parts.push({ ...of(2), kind, material: new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color().setScalar(HELD_GLOW.veil), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }) });
    else if (kind === 'ice') iceMaterials(o.material).forEach((material, i) => parts.push({ ...of([1, 3, 4][i], `-${i}`), kind, material }));
    else parts.push({ ...of(0), kind, material: paintMaterial(o.material, floor) });
  });
  // A scene with no environment of its own, like the world's, hands the sky to each material.
  if (sky) for (const { material } of parts) if ('isMeshStandardMaterial' in material) material.envMap = sky;
  const { light = null } = gltf.scene.userData as { light?: keyof typeof LIGHT };
  const drift = [...new Set(parts.map((p) => p.node))].filter((n) => /^shard-/.test(n));
  return { parts, at, light, drift, alive: !!light || drift.length > 0 };
}

/** How a forged thing's own light moves, by the name its file gives: a share of its brightness at `t` seconds. */
const LIGHT = {
  breathe: (t: number) => 1 + 0.12 * Math.sin(t * 1.7),
  ember: (t: number) => 0.86 + 0.16 * Math.sin(t * 1.3) + 0.09 * Math.sin(t * 3.7 + 1) + 0.05 * Math.sin(t * 9.1),
  storm: (t: number) => { const at = t * 5, n = Math.floor(at), k = hash(n, 3) + (hash(n + 1, 3) - hash(n, 3)) * (at - n); return (0.72 + 0.4 * k) * (hash(Math.floor(t * 2.3), 8) > 0.86 ? 1.5 : 1); },
};

/** One frame of a held thing's own life at `t` world seconds: `meshes` are heldParts' parts, in order. */
export function stirHeld(held: Pick<HeldParts, 'parts' | 'at' | 'light' | 'drift'>, meshes: readonly THREE.Object3D[], t: number) {
  const k = held.light ? LIGHT[held.light](t) : 1;
  for (let i = 0; i < held.parts.length; i++) {
    const p = held.parts[i];
    if (p.kind === 'glow') p.material.color.setScalar(HELD_GLOW.glow * k);
    else if (p.kind === 'veil') p.material.color.setScalar(HELD_GLOW.veil * k);
    else if (p.material.emissiveMap) p.material.emissiveIntensity = HELD_GLOW.emissive * k;
    const n = held.drift.indexOf(p.node);
    if (n < 0) continue;
    // Each loose piece rides its own slow swell and turns on its long side.
    const [x, y, z] = held.at[p.node];
    const a = n * 2.4;
    meshes[i].position.set(x + 0.0022 * Math.sin(t * 0.9 + a), y + 0.0050 * Math.sin(t * 1.25 + a * 1.7), z + 0.0022 * Math.cos(t * 0.8 + a));
    meshes[i].rotation.set(0.10 * Math.sin(t * 0.7 + a), t * (n % 2 ? 0.5 : -0.4) + a, 0.12 * Math.sin(t * 0.55 + a * 2));
  }
}
