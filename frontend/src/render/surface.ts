// surface.ts — real surfaces for things built in code: photographed stone, metal and wood (public/surfaces, baked by
// scripts/art/bake-surfaces.py) laid over any mesh from three sides, so it needs no texture map of its own. Sizes are
// metres: a mesh scaled up shows more stone, not bigger stone.
import * as THREE from 'three';
import { heldSky } from './heldLook.js';
import { CRACK_BLUNT, CRACK_REACH, CRACK_TILE, crackField, mendOf } from './mendedGold.ts';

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
  /** It can be mended in gold: `mesh.userData.mended` 0..1 (mendedGold.ts). */
  gold?: boolean;
}
/** What a material maker is given: the two pictures and the numbers. */
export interface SurfaceRecipe { map: THREE.Texture; relief: THREE.Texture; tile: number; bump: number; rough: number; square: boolean; gold: boolean; params: THREE.MeshStandardMaterialParameters }

const loader = new THREE.TextureLoader();
const pictures = new Map<string, THREE.Texture>();
const arriving = new Map<string, Promise<unknown>>();
export function photograph(name: string, colour: boolean) {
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
export const surfacesHere = (kinds: readonly SurfaceKind[]) => Promise.all(kinds.flatMap((k) => [`${k}.color`, `${k}.normal`].map((n) => { photograph(n, n.endsWith('color')); return arriving.get(n); })));

/** The sky metal mirrors: the one the hands do (render/ViewmodelLayer.jsx repaints it as the day turns). Three filters each
 *  such picture in a hundred passes, so there is one. */
export const mirroredSky = heldSky();

function classic({ map, relief, tile, bump, rough, square, gold, params }: SurfaceRecipe) {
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
  m.customProgramCacheKey = () => `surface ${square} ${gold}`;
  if (gold) goldClassic(m);
  return m;
}
/** mendedGoldNode.ts for the WebGL renderer. A mesh's `mended` goes with its own material there: three sends a shared
 *  material's numbers once a frame, so the last mesh drawn speaks for all that share it. */
function goldClassic(m: THREE.MeshStandardMaterial) {
  const mend = { value: new THREE.Vector3(-1, 0, 1) }, clock = { value: 0 }, laid = m.onBeforeCompile;
  m.onBeforeRender = (_r, _s, _c, _g, object) => { mendOf(object as THREE.Object3D, mend.value); clock.value = performance.now() / 1000; };
  m.onBeforeCompile = (shader, renderer) => {
    laid.call(m, shader, renderer);
    Object.assign(shader.uniforms, { uMend: mend, uClock: clock, uCracks: { value: crackField() } });
    shader.vertexShader = shader.vertexShader.replace('varying vec3 vAt;', 'varying vec3 vAt; varying float vRise;').replace('vOut = normal;', 'vOut = normal;\nvRise = position.y;');
    shader.fragmentShader = shader.fragmentShader
      .replace('varying vec3 vAt;', 'varying vec3 vAt; varying float vRise; uniform vec3 uMend; uniform float uClock; uniform mediump sampler3D uCracks; vec4 seams;')
      .replace('#include <roughnessmap_fragment>', `seams = vec4(0.0);
{
  float px = max(length(dFdx(vAt)), length(dFdy(vAt)));
  vec2 f = texture(uCracks, vAt / ${CRACK_TILE.toFixed(3)}).rg;
  float d = max(f.r * ${CRACK_REACH.toFixed(3)} - ${CRACK_BLUNT.toFixed(5)}, 0.0), across = clamp(max(abs(dFdx(d)), abs(dFdy(d))) / px, 0.0, 1.0);
  if (uMend.x > -0.5) {
    float run = uMend.x * 1.12 - clamp((vRise - uMend.y) / (uMend.z - uMend.y), 0.0, 1.0) * 0.72 - f.g * 0.28, here = smoothstep(0.0, 0.05, run);
    float w = 0.012 * (f.g * 1.1 + 0.5) * (across * 0.65 + 0.35), thin = w * 0.35;
    float light = (1.0 + 1.6 * (1.0 - smoothstep(0.02, 0.16, run)) * (1.0 - smoothstep(0.96, 1.0, uMend.x))) * (1.0 + 0.13 * sin(uClock * 1.25 + vAt.x));
    seams.x = (1.0 - smoothstep(max(w - 0.75 * px, 0.0), w + 0.75 * px, d)) * clamp(w * 2.0 / px, 0.0, 1.0) * here;
    seams.y = (1.0 - smoothstep(max(thin - 0.75 * px, 0.0), thin + 0.75 * px, d)) * clamp(thin * 2.0 / px, 0.0, 1.0) * (1.0 - here);
    seams.z = clamp(1.0 - d / w, 0.0, 1.0) * light;
    seams.w = exp(d / -0.035) * here * light;
  }
}
vec3 stoneColour = diffuseColor.rgb;
diffuseColor.rgb = mix(stoneColour, vec3(1.0, 0.66, 0.24), seams.x) * (1.0 - 0.8 * seams.y);
#include <roughnessmap_fragment>`)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.42, seams.x);\nmetalnessFactor = mix(metalnessFactor, 0.5, seams.x);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += mix(vec3(0.8, 0.4, 0.09), vec3(1.15, 0.8, 0.38), seams.z) * seams.x + stoneColour * vec3(1.0, 0.5, 0.14) * seams.w * (1.0 - seams.x) * 0.6;');
  };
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
    m = make({ map: photograph(`${kind}.color`, true), relief: photograph(`${kind}.normal`, false), tile: look.tile ?? k.tile, bump: k.bump, rough: look.rough ?? k.rough, square: !!look.square, gold: !!look.gold, params });
    m.name = `surface-${kind}`;
    made.set(key, m);
  }
  return m;
}
