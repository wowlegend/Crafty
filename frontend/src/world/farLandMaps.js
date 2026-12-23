import {
  Fn, If, uniform, uniformArray, texture, textureLoad, ivec2, float, int, floor, max, mix, dot, clamp, log2,
  smoothstep, cameraPosition, vec4,
} from 'three/tsl';
import * as THREE from 'three';
import { FAR_N, FAR_LEVELS, HORIZON_DIRS, farCell } from './farLevels.js';
import { RING_CELLS } from './farPatches.js';
import { TILE_N } from './farTextures.js';

// The far land's maps on the GPU (world/farLevels.js), and the nodes that read them. One set for the page: the far
// land, its trees and anything else that wants to know how the hills stand round a point read the same textures. Only the
// WebGPU path imports this module.

/** One layer more than there are maps: a map that moves is written to the spare one and then takes its place whole, so
 *  no frame shows half a map. */
const LAYERS = FAR_LEVELS + 1;
/** @type {Record<string, [any, any, any, number]>} */
const arrays = {
  h: [new Float32Array(FAR_N * FAR_N * LAYERS), THREE.RedFormat, THREE.FloatType, 1],
  a: [new Uint16Array(FAR_N * FAR_N * 4 * LAYERS), THREE.RGBAFormat, THREE.HalfFloatType, 4],
  b: [new Uint8Array(FAR_N * FAR_N * 4 * LAYERS), THREE.RGBAFormat, THREE.UnsignedByteType, 4],
  c: [new Uint8Array(FAR_N * FAR_N * 4 * LAYERS), THREE.RGBAFormat, THREE.UnsignedByteType, 4],
  d0: [new Uint8Array(FAR_N * FAR_N * 4 * LAYERS), THREE.RGBAFormat, THREE.UnsignedByteType, 4],
  d1: [new Uint8Array(FAR_N * FAR_N * 4 * LAYERS), THREE.RGBAFormat, THREE.UnsignedByteType, 4],
};
const maps = {};
for (const [name, [data, format, type]] of Object.entries(arrays)) {
  const t = new THREE.DataArrayTexture(data, FAR_N, FAR_N, LAYERS);
  t.format = format; t.type = type;
  t.minFilter = t.magFilter = name === 'h' ? THREE.NearestFilter : THREE.LinearFilter;
  if (name === 'b') t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  maps[name] = t;
}

/** Write one of a map's arrays to `layer`. */
export function writeLayer(name, layer, data) {
  const [all, , , k] = arrays[name];
  all.set(data, layer * FAR_N * FAR_N * k);
  maps[name].addLayerUpdate(layer);
  maps[name].needsUpdate = true;
}

const tile = (data) => {
  const t = new THREE.DataTexture(data, TILE_N, TILE_N, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
};
const blank = (...v) => { const d = new Uint8Array(TILE_N * TILE_N * 4); for (let i = 0; i < d.length; i++) d[i] = v[i & 3]; return d; };
/** The painter's cloths (world/farTextures.js), even until the worker sends them. */
export const cloths = { cloth: tile(blank(128, 128, 128, 128)), slope: tile(blank(128, 128, 128, 128)), roof: tile(blank(128, 128, 0, 255)) };
export function writeCloths(from) {
  for (const name of Object.keys(cloths)) { cloths[name].image.data.set(from[name]); cloths[name].needsUpdate = true; }
}

// x, y the map's corner in its texels, z its layer, w its cell in metres.
const places = Array.from({ length: FAR_LEVELS }, (_, l) => new THREE.Vector4(0, 0, 0, farCell(l)));
const place = uniformArray(places, 'vec4');
/** The finest map in place: a ring inside it is drawn by none. */
export const finest = uniform(FAR_LEVELS, 'int');
export function setPlace(level, ox, oz, layer) { places[level].set(ox, oz, layer, farCell(level)); }

// The key light's bearing as weights on the two of HORIZON_DIRS either side of it, and its height's sine.
const w0 = uniform(new THREE.Vector4()), w1 = uniform(new THREE.Vector4());
const keySin = uniform(1);
export function setKeyLight([x, y, z]) {
  const turns = ((Math.atan2(x, z) / (Math.PI * 2)) * HORIZON_DIRS + HORIZON_DIRS) % HORIZON_DIRS;
  const i = Math.floor(turns) % HORIZON_DIRS, f = turns - Math.floor(turns);
  const w = new Array(HORIZON_DIRS).fill(0);
  w[i] = 1 - f; w[(i + 1) % HORIZON_DIRS] += f;
  w0.value.fromArray(w, 0); w1.value.fromArray(w, 4);
  keySin.value = y / (Math.hypot(x, y, z) || 1);
}

/** The ground's height at map `level`'s texel under `xz`, unfiltered: for vertices, which stand on texels. */
export const heightAtTexel = (xz, level) => {
  const p = place.element(level);
  const at = clamp(xz.div(p.w).sub(p.xy).add(0.5).floor(), 0, FAR_N - 1);
  return textureLoad(maps.h, ivec2(at)).depth(int(p.z)).r;
};

const uvOn = (p, xz) => xz.div(p.w).sub(p.xy).add(0.5).div(FAR_N);

/** The ground's height at `xz` on map `level`, filtered by hand (32-bit floats have no filter everywhere). */
export const heightOn = Fn(([xz, level]) => {
  const p = place.element(level);
  const at = clamp(xz.div(p.w).sub(p.xy), 0, FAR_N - 1.001).toVar();
  const i = ivec2(floor(at)).toVar(), f = at.sub(floor(at)).toVar(), layer = int(p.z);
  const read = (x, y) => textureLoad(maps.h, i.add(ivec2(x, y))).depth(layer).r;
  return mix(mix(read(0, 0), read(1, 0), f.x), mix(read(0, 1), read(1, 1), f.x), f.y);
});

/** The map a point `d` metres from the eye is drawn from. */
export const levelFor = (d) => clamp(int(floor(log2(max(d, 1).div(RING_CELLS * farCell(0) * 0.86))).add(1)), finest, FAR_LEVELS - 1);

/**
 * What the maps say at `xz`, blending map `level` toward the next by `k`: { a, b, c } as world/farLevels.js makeLevel names
 * them.
 */
export const readLand = (xz, level, k) => ({ a: readMap('a', xz, level, k), b: readMap('b', xz, level, k), c: readMap('c', xz, level, k) });
/** How much of the key light clears the hills round `xz`: for the vertex stage, whose vertices stand on the map's texels. */
export const readKey = (xz, level, k) => keyClears(readMap('d0', xz, level, k), readMap('d1', xz, level, k));
function readMap(name, xz, level, k) {
  return Fn(() => {
    const p = place.element(level);
    const v = texture(maps[name], uvOn(p, xz)).depth(int(p.z)).level(0).toVar();
    If(k.greaterThan(0.001), () => {
      const q = place.element(level.add(1).min(FAR_LEVELS - 1));
      v.assign(mix(v, texture(maps[name], uvOn(q, xz)).depth(int(q.z)).level(0), k));
    });
    return v;
  })().toVar();
}

/** The share of the key light that clears the land round a point, from its horizon: a soft edge the sun's own width and
 *  the hills' blur wide. */
const keyClears = (d0, d1) => {
  const rise = dot(d0, w0).add(dot(d1, w1));
  return smoothstep(-0.015, 0.05, keySin.sub(rise).add(0.012));
};

/** The crowns that stand between `xz` and the key light, where the maps show single trees: the ground's tree shadows. */
export const crownsOver = (xz, level) => {
  const p = place.element(level);
  return texture(maps.b, uvOn(p, xz)).depth(int(p.z)).level(0).a;
};

/**
 * How much of the key light reaches a world point past the hills: 1 in the open, 0 in a mountain's shadow. For anything
 * that stands in the world (the near ground, trees, buildings, the sea); 1 until the maps are in.
 */
export const landShadowNode = Fn(([point]) => {
  const out = float(1).toVar();
  If(finest.lessThan(FAR_LEVELS), () => {
    const level = levelFor(point.xz.sub(cameraPosition.xz).length()).toVar();
    const p = place.element(level);
    const uv = uvOn(p, point.xz), layer = int(p.z);
    out.assign(keyClears(texture(maps.d0, uv).depth(layer).level(0), texture(maps.d1, uv).depth(layer).level(0)));
  });
  return out;
});

/** The far land's own ground colour at a point `far` metres off, and 1 where the maps are in: what the near ground's turf
 *  turns to before the loaded chunks end, so that no line shows where they do. For the vertex stage. */
export const farColour = Fn(([xz, far]) => {
  const out = vec4(0).toVar();
  If(finest.lessThan(FAR_LEVELS), () => {
    const p = place.element(levelFor(far));
    out.assign(vec4(texture(maps.b, uvOn(p, xz)).depth(int(p.z)).level(0).rgb, 1));
  });
  return out;
});
