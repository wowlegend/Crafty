// surface.ts — real surfaces for things built in code: photographed stone, metal and wood (render/surfaces, baked by
// scripts/art/bake-surfaces.py) laid over any mesh from three sides, so it needs no texture map of its own. Sizes are
// metres: a mesh scaled up shows more stone, not bigger stone.
import * as THREE from 'three';
import { MeshStandardNodeMaterial, type Node, type TextureNode } from 'three/webgpu';
import { abs, clamp, dot, float, materialColor, materialReference, materialRoughness, mix, modelScale, mx_noise_float, normalLocal, normalize, positionGeometry, pow, select, smoothstep, texture, transformNormalToView, uniformTexture, varying, vec3 } from 'three/tsl';
import { untilItComes } from '../utils/askAgain.ts';
import { heldSky } from './heldLook.ts';
import { packPhoto } from './packPictures.ts';
import { wearGold } from './mendedGoldNode.ts';
import { opens } from './seeThroughNode.ts';
import { standIn } from './standIn.ts';

/** `tile` metres a repeat, `bump` how deep the relief reads, `rough` and `metal` as a standard material has them. */
const KINDS = {
  temple: { tile: 2.6, bump: 1.25, rough: 0.82, metal: 0 },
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
  /** It opens before the lens behind the hero (seeThroughNode.ts). */
  opens?: boolean;
  /** A great stone that has stood in the rain for ages: dark runs down it, lichen in blots, and cracks. */
  weathered?: boolean;
  /** It can be mended in gold: `mesh.userData.mended` 0..1 (mendedGold.ts). */
  gold?: boolean;
}
/** What a material is made of: the two pictures and the numbers. */
interface SurfaceRecipe { map: TextureNode; relief: TextureNode; tile: number; bump: number; rough: number; square: boolean; gold: boolean; weathered: boolean; params: THREE.MeshStandardMaterialParameters }

// The smallest too is a file of its own, and no text in the code that everything waits for.
const FILES = import.meta.glob<string>('./surfaces/*.avif', { query: '?url&no-inline', import: 'default', eager: true });
const loader = new THREE.TextureLoader();
const pictures = new Map<string, { node: TextureNode; here: Promise<unknown> }>();
/** One texel that leaves a stuff its own colour, as flat and as rough as it is told to be. */
function plain(colour: boolean) {
  return worn(standIn(colour ? [188, 188, 188, 255] : [128, 128, 128, 255]), colour);
}
function worn<T extends THREE.Texture<unknown>>(t: T, colour: boolean) {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = 4;
  return t;
}
/** A photograph to read with `texture(photograph(..), uv)`. Until it has come one plain texel stands in for it, and it is asked for until it does. */
export function photograph(name: string, colour: boolean): TextureNode {
  let p = pictures.get(name);
  if (!p) {
    const node = uniformTexture(plain(colour)) as TextureNode, come = async () => {
      node.value = await packPhoto(worn(await loader.loadAsync(FILES[`./surfaces/${name}.avif`]!) as THREE.Texture<unknown>, colour) as THREE.Texture<ImageBitmap>);
    };
    pictures.set(name, p = { node, here: come().catch((error) => { console.warn(`[surfaces] ${name} did not load`, error); void untilItComes(come); }) });
  }
  return p.node;
}

/** Settles once these kinds' pictures are here, or have been asked for in vain for half a minute: what is made of them stands plain then, until they come. */
export const surfacesHere = (kinds: readonly SurfaceKind[]) => Promise.all(kinds.flatMap((k) => [`${k}.color`, `${k}.normal`].map((n) => { photograph(n, n.endsWith('color')); return pictures.get(n)!.here; })));

/** The sky metal mirrors: the one the hands do (render/ViewmodelLayer.tsx repaints it as the day turns). Three filters each
 *  such picture in a hundred passes, so there is one. */
export const mirroredSky = heldSky();

// three makes a program for each node graph it has not met, so the looks of one photograph share one graph and differ only
// in what it reads off the material: a mission's twenty materials are a handful of programs. Nor does a number of one
// photograph stand in the graph, so that a card builds the same program for stone, wood and metal once.
const graphs = new Map<string, ReturnType<typeof graph>>();
function weather(p: Node<'vec3'>, n: Node<'vec3'>) {
  const broad = mx_noise_float(p.mul(0.31)), blots = mx_noise_float(p.mul(1.15).add(broad.mul(1.4))), runs = mx_noise_float(p.mul(vec3(1.5, 0.13, 1.5)).add(7)), upright = float(1).sub(abs(n.y));
  const crack = smoothstep(0.05, 0.012, abs(mx_noise_float(p.mul(vec3(0.24, 0.17, 0.24)).add(blots.mul(0.13)).add(3)))).mul(smoothstep(-0.25, 0.15, blots));
  const dark = smoothstep(0.02, 0.5, runs).mul(upright).mul(0.52).oneMinus().mul(crack.mul(0.7).oneMinus()).mul(broad.mul(0.35).add(1));
  const grown = smoothstep(0.16, 0.34, blots.add(broad.mul(0.3)));
  return mix(vec3(1), vec3(0.98, 1, 0.8), grown.mul(0.7)).mul(mix(float(1), 0.82, grown)).mul(dark);
}
function graph({ map, relief, square, weathered }: SurfaceRecipe) {
  const at = varying(vec3(positionGeometry.mul(modelScale))), own = (name: 'tile' | 'bump') => float(materialReference(`userData.${name}`, 'float') as never), tile = own('tile');
  const p = at.div(tile), n = normalize(varying(normalLocal)), way = abs(n);
  const uv = [p.zy, p.xz.add(0.37), p.xy.add(0.71)];
  const slope = (t: Node<'vec3'>) => t.xy.mul(2).sub(1).mul(own('bump'));
  const bend = [
    (s: Node<'vec2'>) => vec3(n.x, s.y.add(n.y), s.x.add(n.z)),
    (s: Node<'vec2'>) => vec3(s.x.add(n.x), n.y, s.y.add(n.z)),
    (s: Node<'vec2'>) => vec3(s.x.add(n.x), s.y.add(n.y), n.z),
  ];
  let photo: Node<'vec3'>, bent: Node<'vec3'>, rough: Node<'float'>;
  if (square) {
    // Every face looks down one axis: one way in, two reads and not six.
    const x = way.x.greaterThan(0.5), y = way.y.greaterThan(0.5), u = select(x, uv[0], select(y, uv[1], uv[2])) as Node<'vec2'>;
    const r = texture(relief, u).xyz, s = slope(r);
    photo = texture(map, u).rgb;
    bent = select(x, bend[0](s), select(y, bend[1](s), bend[2](s))) as Node<'vec3'>;
    rough = r.z;
  } else {
    const sharp = pow(way, vec3(6)), w = sharp.div(dot(sharp, vec3(1)));
    const [ca, cb, cc] = uv.map((u) => texture(map, u).rgb), [ra, rb, rc] = uv.map((u) => texture(relief, u).xyz);
    photo = ca.mul(w.x).add(cb.mul(w.y)).add(cc.mul(w.z));
    bent = bend[0](slope(ra)).mul(w.x).add(bend[1](slope(rb)).mul(w.y)).add(bend[2](slope(rc)).mul(w.z));
    rough = ra.z.mul(w.x).add(rb.z.mul(w.y)).add(rc.z.mul(w.z));
  }
  return {
    colorNode: weathered ? materialColor.mul(photo.mul(photo).mul(1.9).add(photo.mul(0.55)).mul(2)).mul(weather(at, n)) : materialColor.mul(photo).mul(2),
    normalNode: transformNormalToView(normalize(bent)),
    roughnessNode: clamp(mix(float(1), rough.mul(2), 0.6).mul(materialRoughness), 0.06, 1),
  };
}

function make(recipe: SurfaceRecipe) {
  const m = new MeshStandardNodeMaterial({ ...recipe.params, roughness: recipe.rough });
  Object.assign(m.userData, { tile: recipe.tile, bump: recipe.bump });
  const key = `${recipe.map.uuid} ${recipe.square} ${recipe.gold} ${recipe.weathered}`;
  let g = graphs.get(key);
  if (!g) {
    g = graph(recipe);
    if (recipe.gold) {
      const { colorNode, emissiveNode, roughnessNode, metalnessNode } = wearGold(Object.assign(new MeshStandardNodeMaterial(), g));
      Object.assign(g, { colorNode, emissiveNode, roughnessNode, metalnessNode });
    }
    graphs.set(key, g);
  }
  return Object.assign(m, g);
}

const made = new Map<string, MeshStandardNodeMaterial>();
/** The one material of this kind and look, shared by every mesh that asks. */
export function surface(kind: SurfaceKind, look: SurfaceLook) {
  const key = `${kind}|${JSON.stringify(look)}`;
  let m = made.get(key);
  if (!m) {
    const k = KINDS[kind], metal = look.metal ?? k.metal;
    const params: THREE.MeshStandardMaterialParameters = { color: look.color, metalness: metal, vertexColors: !!look.shaded, side: look.hollow ? THREE.DoubleSide : THREE.FrontSide };
    if (look.glow) Object.assign(params, { emissive: look.glow, emissiveIntensity: look.glowing ?? 1 });
    if (metal > 0.3) Object.assign(params, { envMap: mirroredSky, envMapIntensity: 1 });
    m = make({ map: photograph(`${kind}.color`, true), relief: photograph(`${kind}.normal`, false), tile: look.tile ?? k.tile, bump: k.bump, rough: look.rough ?? k.rough, square: !!look.square, gold: !!look.gold, weathered: !!look.weathered, params });
    if (look.opens) opens(m);
    m.name = `surface-${kind}`;
    made.set(key, m);
  }
  return m;
}
