import {
  Fn, uniform, texture, vec2, vec3, vec4, float, sin, cos, exp, mix, clamp, max, abs, dot, smoothstep, fract, floor, length, luminance,
} from 'three/tsl';
import * as THREE from 'three';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { WATER_MAP_SIZE, WATER_NEAR_STEP, WATER_FAR_STEP } from '../world/waterMap.ts';
import { nearMoonIn } from './nearMoon.ts';
import { WATER_TILE } from './waterTextures.ts';
import { SWELL, SWELL_DEPTH, POND_SWELL, STORM_SWELL } from '../world/waterSwell.ts';
import { CALM_WAVES } from '../world/seaFace.ts';
import { WIND_DIR } from './wind.ts';
import { windTime } from './windNode.ts';
import type { Float, Tint, Vec2, Vec3 } from '../types/nodes.ts';

// What every water shader shares: the maps of the ground under the water (world/waterMap.ts), the light of the hour, the
// swell and the wash on the shore.

const mapTexture = (type: typeof THREE.HalfFloatType | typeof THREE.UnsignedByteType) => {
  const n = WATER_MAP_SIZE * WATER_MAP_SIZE * 4;
  const t = new THREE.DataTexture(type === THREE.HalfFloatType ? new Uint16Array(n) : new Uint8Array(n), WATER_MAP_SIZE, WATER_MAP_SIZE, THREE.RGBAFormat, type);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
};
// Flat until the worker has drawn them (render/waterTextures.ts), a moment after the world opens.
const tile = (texel: readonly [r: number, g: number, b: number, a: number]) => {
  const data = new Uint8Array(WATER_TILE * WATER_TILE * 4);
  for (let i = 0; i < data.length; i++) data[i] = texel[i % 4];
  const t = new THREE.DataTexture(data, WATER_TILE, WATER_TILE, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
};

/** The water's live state: textures and uniforms, one set for the page, written by WaterSurface.tsx. */
export const water = {
  nearShape: mapTexture(THREE.HalfFloatType),
  farShape: mapTexture(THREE.HalfFloatType),
  farKind: mapTexture(THREE.UnsignedByteType),
  nearOrigin: uniform(new THREE.Vector2()),
  farOrigin: uniform(new THREE.Vector2()),
  nearReady: uniform(0),
  farReady: uniform(0),
  ripples: tile([128, 128, 128, 128]),
  webs: tile([0, 60, 60, 128]),
  storm: uniform(0),
  still: uniform(0), // 1 where no wind ever stirs it: a mirror from end to end (world/law.ts, 'mirror')
  calm: uniform(new THREE.Vector4(1e6, 1e6, 0, 1)), // the harbour (x, z) that lies calm, `near` metres to `far`
  den: uniform(new THREE.Vector4(1e6, 1e6, 1, 0)), // a hollow rock (x, z) whose pool, `radius` metres of it, sees no sky; and how strongly it shines by itself
  rain: uniform(0),
  night: uniform(0),
  under: uniform(0), // 1 while the eye is under it
  // The hour's light on a flat sheet, as a diffuse surface of albedo 1 returns it.
  sunLight: uniform(new THREE.Color(1, 1, 1)) as unknown as Tint,
  skyLight: uniform(new THREE.Color(0.4, 0.45, 0.5)) as unknown as Tint,
  keyDir: uniform(new THREE.Vector3(0, 1, 0)),
  keyColor: uniform(new THREE.Color(1, 1, 1)) as unknown as Tint,
  skyTop: uniform(new THREE.Color()) as unknown as Tint,
  skyMid: uniform(new THREE.Color()) as unknown as Tint,
  skyHorizon: uniform(new THREE.Color()) as unknown as Tint,
  glow: uniform(new THREE.Color(0, 0, 0)) as unknown as Tint,
  dither: uniform(0), // a new offset for the marches' noise each frame, which the temporal filter averages
  loaded: uniform(64), // metres round the eye in which the real bed is on screen
};

const W = vec2(...WIND_DIR);
const ACROSS = vec2(-WIND_DIR[1], WIND_DIR[0]);
/** A world (x, z) in the wind's frame, and a vector there back in the world's. */
export const toWind = (p: Vec2) => vec2(dot(p, W), dot(p, ACROSS));
export const fromWind = (v: Vec2) => W.mul(v.x).add(ACROSS.mul(v.y));

/**
 * The ground under the water at a world (x, z): vec4(its depth under the still level, signed metres to the shore, the
 * current's x and z in metres a second). Deep open water until the maps have come in.
 */
export const waterShape = Fn(([xz]: [Vec2]) => {
  const uvN = xz.sub(water.nearOrigin).div(WATER_NEAR_STEP).add(0.5).div(WATER_MAP_SIZE).toVar();
  const uvF = xz.sub(water.farOrigin).div(WATER_FAR_STEP).add(0.5).div(WATER_MAP_SIZE).toVar();
  const inN = float(1).sub(smoothstep(0.42, 0.485, max(abs(uvN.x.sub(0.5)), abs(uvN.y.sub(0.5))))).mul(water.nearReady).toVar();
  const inF = float(1).sub(smoothstep(0.45, 0.495, max(abs(uvF.x.sub(0.5)), abs(uvF.y.sub(0.5))))).mul(water.farReady);
  // A river is narrower than the far map's texel, and where the far water is on screen at all it is water.
  const read = texture(water.farShape, uvF).level(0);
  const far = mix(vec4(16, 60, 0, 0), vec4(max(read.xy, vec2(1.2, 5)), read.zw), inF);
  return mix(far, texture(water.nearShape, uvN).level(0), inN);
});

/** What kind of water lies at a world (x, z): vec4(seaness, cold, swamp, how far coral and weed cover its bed), 0 to 1 each. */
export const waterKind = Fn(([xz]: [Vec2]) => {
  const uvF = xz.sub(water.farOrigin).div(WATER_FAR_STEP).add(0.5).div(WATER_MAP_SIZE);
  return mix(vec4(0.6, 0, 0, 0), texture(water.farKind, uvF).level(0), water.farReady);
});

/** How high the swell runs here: the open sea's in deep water, hardly any on a pond, gone where the bed comes up, and
 *  little in the harbour the ship keeps calm. world/waterSwell.ts swellShare is this sum on the page. */
export const swellHeight = (xz: Vec2, depth: Float, sea: Float) => mix(float(POND_SWELL), float(1), sea).mul(smoothstep(...SWELL_DEPTH, depth)).mul(water.storm.mul(STORM_SWELL).add(1)).mul(water.still.oneMinus())
  .mul(mix(float(CALM_WAVES), float(1), smoothstep(water.calm.z, water.calm.w, length(xz.sub(water.calm.xy)))));

/** The swell at a world (x, z), `amp` from swellHeight: { disp (metres, x y z), slope (dh/dx, dh/dz), lift (-1..1) }. */
export function swell(p: Vec2, amp: Float) {
  let dx: Float = float(0), dz: Float = float(0), h: Float = float(0), sx: Float = float(0), sz: Float = float(0);
  for (const { nx: x, nz: z, k, amp: a, rate } of SWELL) {
    const ph = p.x.mul(x * k).add(p.y.mul(z * k)).add(windTime.mul(rate)).toVar();
    const c = cos(ph).toVar();
    h = h.add(sin(ph).mul(a));
    dx = dx.add(c.mul(a * x)); dz = dz.add(c.mul(a * z));
    sx = sx.add(c.mul(a * k * x)); sz = sz.add(c.mul(a * k * z));
  }
  return { disp: vec3(dx, h, dz).mul(amp), slope: vec2(sx, sz).mul(amp), lift: h.div(SWELL.reduce((s, v) => s + v.amp, 0)) };
}

/** Where along its cycle the wash is at a place: 0 to 1, rising as a front runs in. Beaches a few tens of metres apart take turns. */
export const washPhase = (xz: Vec2, shore: Float) => shore.mul(0.14).add(windTime.mul(0.13))
  .add(sin(xz.x.mul(0.047).add(cos(xz.y.mul(0.031)).mul(1.3))).mul(0.32)).add(sin(xz.y.mul(0.06)).mul(0.2));
/** Metres the wash climbs over the still level at its height. */
const washReach = (sea: Float) => mix(float(0.025), float(0.11), sea).mul(water.storm.mul(1.2).add(1));
/** The lift of the sheet by the wash, metres, at `shore` metres off the waterline (negative on the sand). */
export const wash = (xz: Vec2, shore: Float, sea: Float) => sin(washPhase(xz, shore).mul(Math.PI * 2)).mul(washReach(sea))
  .mul(smoothstep(-9, -3, shore)).mul(float(1).sub(smoothstep(3, 14, shore)));

/**
 * How far the sea wets the ground at a vertex: vec2(metres the wash climbs over the still level, 1 by water to 0 inland), for
 * wetByShore in the pixels. The maps are coarser than the land's metre, so its vertices lose nothing by reading them.
 */
export const shoreReach = (xz: Vec2) => vec2(washReach(waterKind(xz).x), smoothstep(-3, -1.2, waterShape(xz).x));
/** How wet the ground is at height `y`, 0 dry to 1 soaked, from shoreReach's answer; `ragged` 0 to 1 frays the edge. */
export const wetByShore = (reach: Vec2, y: Float, ragged: Float) => float(1).sub(smoothstep(reach.x.mul(0.9), reach.x.mul(2.2).add(0.05), y.sub(SEA_LEVEL).div(ragged.mul(0.6).add(0.7))))
  .mul(reach.y); // a cave under dry land is not a beach

/**
 * Sunlight gathered by the ripples on the bed at a world position: 0 between the threads, about 1 on them. Two webs that
 * slide over each other, kept where both are bright, so threads join and part as they do in clear water.
 */
export const caustics = (at: Vec3, level: number | { x: Vec2; y: Vec2 } | null = null) => {
  const slant = at.xz.sub(water.keyDir.xz.div(max(water.keyDir.y, 0.35)).mul(at.y.sub(SEA_LEVEL)));
  const t = windTime;
  const a = texture(water.webs, slant.div(6.4).add(vec2(t.mul(0.021), t.mul(0.013))));
  const b = texture(water.webs, vec2(slant.y, slant.x.negate()).div(8.3).add(vec2(t.mul(-0.017), t.mul(0.019))));
  const turned = (v: Vec2) => vec2(v.y, v.x.negate()).div(8.3);
  const x = level === null ? a.r : typeof level === 'number' ? a.level(level).r : a.grad(level.x.div(6.4), level.y.div(6.4)).r;
  const y = level === null ? b.r : typeof level === 'number' ? b.level(level).r : b.grad(turned(level.x), turned(level.y)).r;
  return x.mul(y).mul(3).add(x.add(y).mul(0.16));
};

/** The dome's own gradient along a direction, with the sun's glow in it. */
export const skyAlong = (dir: Vec3) => {
  const h = max(dir.y, 0);
  const g = mix(mix(water.skyHorizon, water.skyMid, smoothstep(0, 0.22, h)), water.skyTop, smoothstep(0.28, 0.85, h));
  const s = max(dot(dir, water.keyDir), 0);
  return g.add(water.glow.mul(s.pow(8))).add(nearMoonIn(dir));
};

const hash2 = (p: Vec2) => fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))).mul(43758.5453));
/** Rings from raindrops: the slope they lend the sheet at a world (x, z). One drop a cell, each in its own time. */
export const rainRings = Fn(([p]: [Vec2]) => {
  const out = vec2(0).toVar();
  for (const [size, rate, ox] of [[0.62, 1.15, 0], [0.41, 1.45, 37.2]]) {
    const q = p.div(size).add(ox);
    const cell = floor(q), local = fract(q).sub(0.5);
    const h = hash2(cell);
    const age = fract(windTime.mul(rate).add(h.x.mul(7.13)));
    const at = local.sub(hash2(cell.add(floor(windTime.mul(rate).add(h.x.mul(7.13))))).sub(0.5).mul(0.5));
    const r = length(at).toVar();
    const front = r.sub(age.mul(0.42)).toVar();
    const ring = sin(front.mul(58)).mul(exp(front.mul(front).mul(-420))).mul(float(1).sub(age));
    out.addAssign(at.div(max(r, 0.02)).mul(ring));
  }
  return out;
});

/**
 * A colour kept inside what the grade can take: its saturation step carries a channel that is almost absent below zero,
 * and a deep water has almost no red.
 */
export const gradable = (c: Vec3) => max(c, vec3(luminance(c).mul(0.16)));

/** Clamp to the screen's own texels, so a bent read never leaves the picture. */
export const onScreen = (uv: Vec2) => clamp(uv, 0.002, 0.998);
