import {
  Break, Fn, If, Loop, uniform, uniformArray, vec2, texture, textureLoad, ivec2, float, int, floor, max, min, mix, dot, clamp, log2,
  smoothstep, cameraPosition, vec4,
} from 'three/tsl';
import * as THREE from 'three';
import type { Node } from 'three/webgpu';
import type { Bytes } from './texelFile.ts';
import { FAR_N, FAR_LEVELS, HORIZON_DIRS, farCell, type Level, type LevelArray } from './farLevels.ts';
import { RING_CELLS } from './farPatches.ts';
import { TILE_N } from './farTextures.ts';

// The far land's maps on the GPU (world/farLevels.ts), and the nodes that read them. One set for the page: the far
// land, its trees and anything else that wants to know how the hills stand round a point read the same textures.

/** One layer more than there are maps: a map that moves is written to the spare one and then takes its place whole, so
 *  no frame shows half a map. */
const LAYERS = FAR_LEVELS + 1;
const FORMATS: Readonly<Record<LevelArray, readonly [format: THREE.PixelFormat, type: THREE.TextureDataType]>> = {
  h: [THREE.RedFormat, THREE.FloatType],
  a: [THREE.RGBAFormat, THREE.HalfFloatType],
  b: [THREE.RGBAFormat, THREE.UnsignedByteType],
  c: [THREE.RGBAFormat, THREE.UnsignedByteType],
  d0: [THREE.RGBAFormat, THREE.UnsignedByteType],
  d1: [THREE.RGBAFormat, THREE.UnsignedByteType],
};
const maps = {} as Record<LevelArray, THREE.DataArrayTexture>; // one for each of a map's arrays, below
for (const name of Object.keys(FORMATS) as LevelArray[]) {
  const t = new THREE.DataArrayTexture(null, FAR_N, FAR_N, LAYERS);
  [t.format, t.type] = FORMATS[name];
  t.minFilter = t.magFilter = name === 'h' ? THREE.NearestFilter : THREE.LinearFilter;
  if (name === 'b') t.colorSpace = THREE.SRGBColorSpace;
  t.source.dataReady = false; // three makes room for it on the card and sends nothing: writeLayer does
  t.needsUpdate = true;
  maps[name] = t;
}

/** three's renderer, as far as a map is written through it. */
export interface Card { initTexture(texture: THREE.Texture): void; backend: { device?: GPUDevice; get(texture: THREE.Texture): { texture?: GPUTexture } } }
/** Write one of a map's arrays to `layer` on the card. The page keeps none of it, 25 MB for the lot: the worker has them, and sends them again to a card
 *  that lost them (FarLand.tsx). */
export function writeLayer(card: Card, name: LevelArray, layer: number, data: Level[LevelArray]) {
  card.initTexture(maps[name]);
  const { texture: on } = card.backend.get(maps[name]), { device } = card.backend;
  if (!on || !device) return; // it is gone, and the next one is sent all of them
  device.queue.writeTexture({ texture: on, origin: [0, 0, layer] }, data as BufferSource, { bytesPerRow: data.byteLength / FAR_N, rowsPerImage: FAR_N }, [FAR_N, FAR_N]);
}

const tile = (data: Bytes) => {
  const t = new THREE.DataTexture(data, TILE_N, TILE_N, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
};
const blank = (...v: [number, number, number, number]) => { const d = new Uint8Array(TILE_N * TILE_N * 4); for (let i = 0; i < d.length; i++) d[i] = v[i & 3]; return d; };
/** Seen from above, a layer each: the forest's crowns, and a meadow's tufts. One picture, as a stage may bind only so many. */
export const TOPS = { crowns: 0, tufts: 1, crags: 2 } as const;
function tops() {
  const all = new Uint8Array(TILE_N * TILE_N * 4 * 3);
  all.set(blank(128, 128, 0, 255)); all.set(blank(128, 128, 102, 128), TILE_N * TILE_N * 4); all.set(blank(128, 128, 128, 255), TILE_N * TILE_N * 8);
  const t = new THREE.DataArrayTexture(all, TILE_N, TILE_N, 3);
  t.format = THREE.RGBAFormat;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
/** The painter's cloths (world/farTextures.ts), even until the worker sends them. */
export const cloths = { cloth: tile(blank(128, 128, 128, 128)), slope: tile(blank(128, 128, 128, 128)), tops: tops() };
export function writeCloths(from: Record<keyof typeof cloths, Bytes>) {
  for (const name of Object.keys(cloths) as (keyof typeof cloths)[]) { cloths[name].image.data?.set(from[name]); cloths[name].needsUpdate = true; }
}
/** The mountains' gullies (world/farCrags.ts), which come once the land is up. */
export function writeCrags(from: Bytes) {
  cloths.tops.image.data?.set(from, TOPS.crags * TILE_N * TILE_N * 4);
  cloths.tops.needsUpdate = true;
}

// x, y the map's corner in its texels, z its layer, w its cell in metres.
const places = Array.from({ length: FAR_LEVELS }, (_, l) => new THREE.Vector4(0, 0, 0, farCell(l)));
const placeNodes = uniformArray(places, 'vec4');
const placeOf = (level: Node<'int'>) => placeNodes.element(level) as Node as Node<'vec4'>; // its types say only that it is a node
/** The finest map in place: a ring inside it is drawn by none. */
export const finest = uniform(FAR_LEVELS, 'int');
/** Whether any map is in. */
export const FAR_LEVELS_IN = finest.lessThan(FAR_LEVELS);
export function setPlace(level: number, ox: number, oz: number, layer: number) { places[level].set(ox, oz, layer, farCell(level)); }

// The key light's bearing as weights on the two of HORIZON_DIRS either side of it, and its height's sine.
const w0 = uniform(new THREE.Vector4()), w1 = uniform(new THREE.Vector4());
const keySin = uniform(1);
const weigh = (dir: number, w: number) => { (dir < 4 ? w0 : w1).value.setComponent(dir & 3, w); };
export function setKeyLight([x, y, z]: readonly number[]) {
  const turns = ((Math.atan2(x, z) / (Math.PI * 2)) * HORIZON_DIRS + HORIZON_DIRS) % HORIZON_DIRS;
  const i = Math.floor(turns) % HORIZON_DIRS, f = turns - Math.floor(turns);
  w0.value.set(0, 0, 0, 0); w1.value.set(0, 0, 0, 0);
  weigh(i, 1 - f); weigh((i + 1) % HORIZON_DIRS, f);
  keySin.value = y / (Math.hypot(x, y, z) || 1);
}

/** The finest map from `level` on that holds `xz`. An eye that outran the worker (a slow machine, a fast ride) stands past the finer maps' edges, where the
 *  last row went on and on as a wall. */
export const holding = Fn(([xz, level]: [Node<'vec2'>, Node<'int'>]) => {
  const l = level.toVar();
  Loop(FAR_LEVELS - 1, () => {
    const p = placeOf(l), q = xz.div(p.w).sub(p.xy).toVar();
    If(max(max(q.x.negate(), q.y.negate()), max(q.x, q.y).sub(FAR_N - 1)).lessThan(0.5), () => { Break(); });
    l.assign(coarser(l));
  });
  return l;
});
/** The ground's height under `xz` on map `held`: at its own texel, unfiltered, for a vertex of its own ring stands on one (`own`); smoothly for one that fell back on it. */
export const heightAtTexel = Fn(([xz, held, own]: [Node<'vec2'>, Node<'int'>, Node<'int'>]) => {
  const p = placeOf(held).toVar(), at = xz.div(p.w).sub(p.xy).toVar();
  const read = (q: Node<'vec2'>) => textureLoad(maps.h, ivec2(clamp(q, 0, FAR_N - 1))).depth(int(p.z)).r;
  const h = read(at.add(0.5).floor()).toVar();
  If(held.notEqual(own), () => {
    const i = at.floor().toVar(), f = at.sub(i).toVar();
    h.assign(mix(mix(read(i), read(i.add(vec2(1, 0))), f.x), mix(read(i.add(vec2(0, 1))), read(i.add(1)), f.x), f.y));
  });
  return h;
});

const uvOn = (p: Node<'vec4'>, xz: Node<'vec2'>) => xz.div(p.w).sub(p.xy).add(0.5).div(FAR_N);

// WGSL clamps whole numbers as readily as floats; three's types name only the floats.
const clampInt = clamp as unknown as (v: Node<'int'>, lo: Node<'int'>, hi: number) => Node<'int'>;
const minInt = min as unknown as (a: Node<'int'>, b: number) => Node<'int'>;
/** The next coarser map than `level`, or the last. */
export const coarser = (level: Node<'int'>) => minInt(level.add(1), FAR_LEVELS - 1);
/** The map a point `d` metres from the eye is drawn from. */
export const levelFor = (d: Node<'float'>) => clampInt(int(floor(log2(max(d, 1).div(RING_CELLS * farCell(0) * 0.86))).add(1)), finest, FAR_LEVELS - 1);

/**
 * What the maps say at `xz`, blending map `level` toward the next by `k`: { a, b, c } as world/farLevels.ts makeLevel names
 * them.
 */
export const readLand = (xz: Node<'vec2'>, level: Node<'int'>, k: Node<'float'>) => ({ a: readMap('a', xz, level, k), b: readMap('b', xz, level, k), c: readMap('c', xz, level, k) });
/** How much of the key light clears the hills round `xz`: for the vertex stage, whose vertices stand on the map's texels. */
export const readKey = (xz: Node<'vec2'>, level: Node<'int'>, k: Node<'float'>) => keyClears(readMap('d0', xz, level, k), readMap('d1', xz, level, k));
function readMap(name: LevelArray, xz: Node<'vec2'>, level: Node<'int'>, k: Node<'float'>) {
  return Fn(() => {
    const p = placeOf(level);
    const v = texture(maps[name], uvOn(p, xz)).depth(int(p.z)).level(float(0)).toVar();
    If(k.greaterThan(0.001), () => {
      const q = placeOf(coarser(level));
      v.assign(mix(v, texture(maps[name], uvOn(q, xz)).depth(int(q.z)).level(float(0)), k));
    });
    return v;
  })().toVar();
}

/** The share of the key light that clears the land round a point, from its horizon: a soft edge the sun's own width and
 *  the hills' blur wide. */
const keyClears = (d0: Node<'vec4'>, d1: Node<'vec4'>) => {
  const rise = dot(d0, w0).add(dot(d1, w1));
  return smoothstep(-0.015, 0.05, keySin.sub(rise).add(0.012));
};

/** The crowns that stand between `xz` and the key light, where the maps show single trees: the ground's tree shadows. */
export const crownsOver = (xz: Node<'vec2'>, level: Node<'int'>) => {
  const p = placeOf(level);
  return texture(maps.b, uvOn(p, xz)).depth(int(p.z)).level(float(0)).a;
};

/** How deep the key light's shadows are: 1 under the sun; by night the far eye fills in part of what the moon leaves dark (render/Atmosphere.tsx). */
export const keyShade = uniform(1);

/**
 * How much of the key light reaches a world point past the hills: 1 in the open, 0 in a mountain's shadow. For anything
 * that stands in the world (the near ground, trees, buildings, the sea); 1 until the maps are in.
 */
export const landShadowNode = Fn(([point]: [Node<'vec3'>]) => {
  const out = float(1).toVar();
  If(finest.lessThan(FAR_LEVELS), () => {
    const level = levelFor(point.xz.sub(cameraPosition.xz).length()).toVar();
    const p = placeOf(level);
    const uv = uvOn(p, point.xz), layer = int(p.z);
    out.assign(mix(float(1), keyClears(texture(maps.d0, uv).depth(layer).level(float(0)), texture(maps.d1, uv).depth(layer).level(float(0))), keyShade));
  });
  return out;
});

/** The far land's own ground colour at a point `far` metres off, and 1 where the maps are in: what the near ground's turf
 *  turns to before the loaded chunks end, so that no line shows where they do. For the vertex stage. */
export const farColour = Fn(([xz, far]: [Node<'vec2'>, Node<'float'>]) => {
  const out = vec4(0).toVar();
  If(finest.lessThan(FAR_LEVELS), () => {
    const p = placeOf(levelFor(far));
    out.assign(vec4(texture(maps.b, uvOn(p, xz)).depth(int(p.z)).level(float(0)).rgb, 1));
  });
  return out;
});
