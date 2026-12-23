// surface.ts — real surfaces for things built in code: photographed stone, metal and wood (public/surfaces, baked by
// scripts/art/bake-surfaces.py) laid over any mesh from three sides, so it needs no texture map of its own. Sizes are
// metres: a mesh scaled up shows more stone, not bigger stone.
import * as THREE from 'three';
import { heldSky } from './heldLook.js';

/** `tile` metres a repeat, `bump` how deep the relief reads, `rough` and `metal` as a standard material has them. */
const KINDS = {
  temple: { tile: 2.6, bump: 1.25, rough: 0.82, metal: 0 },
  ashlar: { tile: 2.4, bump: 1.1, rough: 0.7, metal: 0 },
  tiles: { tile: 2.4, bump: 1, rough: 0.55, metal: 0 },
  marble: { tile: 2.2, bump: 0.8, rough: 0.32, metal: 0 },
  rock: { tile: 2.4, bump: 1.3, rough: 0.85, metal: 0 },
  worn: { tile: 2.2, bump: 0.9, rough: 0.84, metal: 0 },
  metal: { tile: 1.3, bump: 0.8, rough: 0.34, metal: 0.85 },
  wood: { tile: 1.1, bump: 1, rough: 0.6, metal: 0 },
  bark: { tile: 1.4, bump: 1.2, rough: 0.95, metal: 0 },
} as const;
export type SurfaceKind = keyof typeof KINDS;

export interface SurfaceLook {
  color: string;
  /** Its own light, for metal that glows and glass. */
  glow?: string;
  glowing?: number;
  rough?: number;
  metal?: number;
  /** The geometry carries a colour a corner that shades it. */
  shaded?: boolean;
  tile?: number;
  /** Seen from inside too: a bell, a hollow log. */
  hollow?: boolean;
  /** Every face looks along x, y or z: a third of the reads. */
  square?: boolean;
}
/** What a material maker is given: the two pictures and the numbers. */
export interface SurfaceRecipe { map: THREE.Texture; relief: THREE.Texture; tile: number; bump: number; rough: number; square: boolean; params: THREE.MeshStandardMaterialParameters }

const loader = new THREE.TextureLoader();
const pictures = new Map<string, THREE.Texture>();
const arriving = new Map<string, Promise<unknown>>();
function picture(name: string, colour: boolean) {
  let t = pictures.get(name);
  if (!t) {
    let here = () => {};
    arriving.set(name, new Promise<void>((done) => { here = done; }));
    t = loader.load(`/surfaces/${name}.webp`, here, undefined, here);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 4;
    pictures.set(name, t);
  }
  return t;
}

/** Settles once these kinds' pictures are here, or are known not to come: until then they would draw black. */
export const surfacesHere = (kinds: readonly SurfaceKind[]) => Promise.all(kinds.flatMap((k) => [`${k}.color`, `${k}.normal`].map((n) => { picture(n, n.endsWith('color')); return arriving.get(n); })));

/** The sky metal mirrors: the one the hands do (render/ViewmodelLayer.jsx repaints it as the day turns). Three filters each
 *  such picture in a hundred passes, so there is one. */
export const mirroredSky = heldSky();

function classic({ map, relief, tile, bump, rough, square, params }: SurfaceRecipe) {
  const m = new THREE.MeshStandardMaterial({ ...params, roughness: rough });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uPhoto: { value: map }, uRelief: { value: relief }, uTile: { value: tile }, uBump: { value: bump } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAt;\nvarying vec3 vOut;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position * vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));\nvOut = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vAt; varying vec3 vOut;
uniform sampler2D uPhoto; uniform sampler2D uRelief; uniform float uTile; uniform float uBump; uniform mat3 normalMatrix;
vec3 photoN; float photoRough;
`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  vec3 p = vAt / uTile, n = normalize(vOut), w = pow(abs(n), vec3(${square ? '40.0' : '6.0'})); w /= w.x + w.y + w.z;
  vec2 a = p.zy, b = p.xz + 0.37, c = p.xy + 0.71;
  ${square ? `vec2 one = w.x > 0.5 ? a : w.y > 0.5 ? b : c;
  vec3 photo = texture2D(uPhoto, one).rgb, ra = texture2D(uRelief, one).xyz, rb = ra, rc = ra;` : `vec3 photo = texture2D(uPhoto, a).rgb * w.x + texture2D(uPhoto, b).rgb * w.y + texture2D(uPhoto, c).rgb * w.z;
  vec3 ra = texture2D(uRelief, a).xyz, rb = texture2D(uRelief, b).xyz, rc = texture2D(uRelief, c).xyz;`}
  diffuseColor.rgb *= 2.0 * photo;
  photoRough = 2.0 * (ra.z * w.x + rb.z * w.y + rc.z * w.z);
  vec2 sa = (ra.xy * 2.0 - 1.0) * uBump, sb = (rb.xy * 2.0 - 1.0) * uBump, sc = (rc.xy * 2.0 - 1.0) * uBump;
  photoN = normalize(vec3(n.x, sa.y + n.y, sa.x + n.z) * w.x + vec3(sb.x + n.x, n.y, sb.y + n.z) * w.y + vec3(sc.x + n.x, sc.y + n.y, n.z) * w.z);
}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor * mix(1.0, photoRough, 0.6), 0.06, 1.0);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normalMatrix * photoN);\n#ifdef DOUBLE_SIDED\nnormal *= faceDirection;\n#endif');
  };
  m.customProgramCacheKey = () => `surface ${square}`;
  return m;
}
let make: (r: SurfaceRecipe) => THREE.Material = classic;
/** render/webgpuRenderer.js puts the node twin (surfaceNode.ts) in before the scene mounts. */
export function setSurfaceFactory(factory: typeof make) { make = factory; }

const made = new Map<string, THREE.Material>();
/** The one material of this kind and look, shared by every mesh that asks: put it on with `dispose={null}`. */
export function surface(kind: SurfaceKind, look: SurfaceLook) {
  const key = `${kind}|${JSON.stringify(look)}`;
  let m = made.get(key);
  if (!m) {
    const k = KINDS[kind], metal = look.metal ?? k.metal;
    const params: THREE.MeshStandardMaterialParameters = { color: look.color, metalness: metal, vertexColors: !!look.shaded, side: look.hollow ? THREE.DoubleSide : THREE.FrontSide };
    if (look.glow) Object.assign(params, { emissive: look.glow, emissiveIntensity: look.glowing ?? 1 });
    if (metal > 0.3) Object.assign(params, { envMap: mirroredSky.texture, envMapIntensity: 1 });
    m = make({ map: picture(`${kind}.color`, true), relief: picture(`${kind}.normal`, false), tile: look.tile ?? k.tile, bump: k.bump, rough: look.rough ?? k.rough, square: !!look.square, params });
    m.name = `surface-${kind}`;
    made.set(key, m);
  }
  return m;
}
