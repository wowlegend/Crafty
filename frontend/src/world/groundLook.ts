// The ground's photographed surfaces: two texture arrays (world/ground, cut by groundSheets.job.ts), and
// the nodes that lay them over the land.
//
// A pixel of ground takes the two surfaces that weigh most there, read once each from above, and rock from the sides it
// faces, so nothing stretches down a cliff. Where two meet, the higher texels of the one stand through the other: pebbles
// out of the earth, grass out of the snow. Each surface is read small up close and turned and large from afar, and slow
// noise drifts over it, so no tile is ever seen.
//
// TEXTURE READS a pixel at high: two of noise and two a surface; meadow, sand or snow 4, a border of two 6, rock 4 a side it
// faces. At med: rock 3 a side close by and 2 far off, and fewer sides at once.
import { HOLLOW_M, troddenAt } from '../render/trodden.ts';
import { pebbles } from './pebbles.ts';
import { SEA_LEVEL } from './oceanProfile.ts';
import { farSward } from './farSward.ts';
import {
  If, Loop, abs, array, cameraPosition, clamp, cos, dot, float, floor, fract, int, length, max, min, mix, normalize, pow, select, sin, smoothstep, texture, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import * as THREE from 'three';
import { helper } from '../utils/helpers.ts';
import { dataCopy, letGo, together } from '../render/letGo.ts';
import { keptArray, packArray } from '../render/packPictures.ts';
import colourSheet from './ground/colour.avif?url';
import detailSheet from './ground/detail.avif?url';
import slopeSheet from './ground/slope.small.avif?url';
import { GROUND_LAYERS, GROUND_TEXELS, LAYER, LAYER_ROWS } from './groundLayers.ts';
import { hexLinear } from './farPalette.js';
import type { Photographed } from './materialGrammar.ts';
import { cloths } from './farLandMaps.js';
import { bedAt, painted } from './paintedHills.ts';
import { SMALL } from '../render/small.ts';
import { WIND_DIR } from '../render/wind.ts';
import { useGameStore } from '../store/useGameStore';

// three's node types cannot follow a graph this size.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const arrayOf = (data: Uint8Array, side: number, colour: boolean) => {
  const t = new THREE.DataArrayTexture(data as Uint8Array<ArrayBuffer>, side, side, GROUND_LAYERS);
  t.format = THREE.RGBAFormat;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  if (colour) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
};
const even = (...v: number[]) => { const d = new Uint8Array(4 * 4 * 4 * GROUND_LAYERS); for (let i = 0; i < d.length; i++) d[i] = v[i & 3]!; return d; };
/** Every layer's mean until the pictures come: the land in its plain colours. */
const colours: N = texture(arrayOf(even(137, 137, 137, 128), 4, true));
const details: N = texture(arrayOf(even(128, 128, 170, 255), 4, false));

interface Sheets { colour: Uint8Array<ArrayBuffer>; detail: Uint8Array<ArrayBuffer> }
const readSheets = together(() => new Promise<Sheets>((done, failed) => {
  const worker = helper('sheets');
  worker.onmessage = ({ data }: MessageEvent<Sheets>) => { done(data); };
  worker.onerror = ({ message }) => { failed(message); };
  worker.postMessage({ small: SMALL });
}));
/** Both are cut from both files (groundSheets.job.ts). */
const nameOf = (name: keyof Sheets) => `${name} ${colourSheet} ${SMALL ? slopeSheet : detailSheet}`;
/** Its own function, so that what reads it again holds on to nothing of what was read. */
const sheet = async (name: keyof Sheets, data: Uint8Array<ArrayBuffer>) => {
  const t = arrayOf(data, GROUND_TEXELS, name === 'colour'), packed = await packArray(t, nameOf(name));
  return packed !== t ? packed : letGo(t, dataCopy([t.image], async () => [(await readSheets())[name]]));
};
let asked = false;
let since = Infinity;
/** Fetch the pictures, once. */
export function fetchGround() {
  if (asked) return;
  asked = true;
  if (typeof Worker === 'undefined') return;
  const kept = (name: keyof Sheets) => keptArray(nameOf(name), arrayOf(new Uint8Array(0), GROUND_TEXELS, name === 'colour'));
  Promise.all([kept('colour'), kept('detail')]).then(async ([colour, detail]) => {
    if (!colour || !detail) { const sheets = await readSheets(); [colour, detail] = await Promise.all([sheet('colour', sheets.colour), sheet('detail', sheets.detail)]); }
    [colours.value, details.value] = [colour, detail];
    since = performance.now();
  }, (error) => console.warn('ground pictures:', error));
}
/** 0 while the pictures are away, rising to 1 as they are laid. The first frame that asks fetches them. */
export const laid: N = uniform(0).onFrameUpdate(() => {
  fetchGround();
  return since === Infinity ? 0 : Math.min(1, (performance.now() - since) / 500);
});
/** 1 where the tier pays for every read. */
const fine: N = uniform(1).onFrameUpdate(() => (useGameStore.getState().qualityTier === 'high' ? 1 : 0));

const c3 = (hex: string): N => vec3(...(hexLinear(hex) as [number, number, number]));
const TILE: N = array(LAYER_ROWS.map((l) => float(1 / l.tile)));
const BUMP: N = array(LAYER_ROWS.map((l) => float(l.bump)));

/** One read of a layer: `rel` its colour over its mean, `h` its height, `slope` the way it leans on the picture, `rough`, `ao`. */
const read = (uv: N, dx: N, dy: N, layer: N) => {
  const c = colours.sample(uv).depth(int(layer)).grad(dx, dy).toVar(), d = details.sample(uv).depth(int(layer)).grad(dx, dy).toVar();
  return { c, d };
};
/** A layer's colour over its mean, and its lean, at `uv` metres along any plane, whose own changes from one point of the screen to the next are `dx` and `dy`. */
export const layerAt = (uv: N, dx: N, dy: N, layer: N): { rel: N; lean: N } => {
  const k = TILE.element(int(layer)), { c, d } = read(uv.mul(k), dx.mul(k), dy.mul(k), layer);
  return { rel: mix(vec3(1), c.rgb.mul(4), laid), lean: vec2(d.x.mul(2).sub(1), d.y.mul(-2).add(1)).mul(BUMP.element(int(layer))).mul(laid) };
};
// The large copy's turn, and how much larger it is.
const COS = Math.cos(0.62), SIN = Math.sin(0.62), LARGE = 1 / 4.3;
/** The finest copy of rock, of `turn`. */
const GRAIN = 5.2 / LARGE;
const turn = (p: N) => vec2(p.x.mul(COS).sub(p.y.mul(SIN)), p.x.mul(SIN).add(p.y.mul(COS))).mul(LARGE);

/**
 * A layer laid flat at world (x, z): vec4(colour over its mean, height) into `c`, and (lean in x, lean in z, roughness,
 * occlusion) into `d`. `away` 0 to 1 is how far the large copy has taken over.
 */
const layFlat = (xz: N, dx: N, dy: N, layer: N, away: N, c: N, d: N) => {
  const k = TILE.element(int(layer)), p = xz.mul(k).toVar(), px = dx.mul(k).toVar(), py = dy.mul(k).toVar();
  If(away.lessThan(0.99), () => {
    const r = read(p, px, py, layer);
    c.assign(r.c);
    d.assign(vec4(r.d.x.mul(2).sub(1), r.d.y.mul(-2).add(1), r.d.zw));
  });
  If(away.greaterThan(0.01), () => {
    const r = read(turn(p).add(0.37), turn(px), turn(py), layer);
    const lean = vec2(r.d.x.mul(2).sub(1), r.d.y.mul(-2).add(1)).toVar();
    c.assign(mix(c, r.c, away));
    d.assign(mix(d, vec4(lean.x.mul(COS).add(lean.y.mul(SIN)), lean.y.mul(COS).sub(lean.x.mul(SIN)), r.d.zw), away));
  });
};

export const SURFACE = {
  litter: c3('#8E775B'), dirt: c3('#AD876A'), path: c3('#E0C193'), moss: c3('#7C9A3C'), sand: c3('#F4D5A6'), redSand: c3('#D9A074'),
  snow: c3('#EAF2FF'), gravel: c3('#AFA595'), redGravel: c3('#CF9A6A'),
  grey: [c3('#87827A'), c3('#B4AFA4')], rust: [c3('#DEA06E'), c3('#F3D2A2')],
};
/** Bare rock's own colour: grey, or sandstone where the land is arid; `bed` 0 to 1 the bed it is cut from. */
export const rockColour = (bed: N, arid: N): N => mix(mix(SURFACE.grey[0], SURFACE.grey[1], bed), mix(SURFACE.rust[0], SURFACE.rust[1], bed), arid);

const MACRO = 1 / 14, GRAND = 1 / 61, CRAG = 1 / LAYER_ROWS[LAYER.crag]!.tile;
/** And of a cave's roof, whose stones are hollows. */
const HOLLOW = 1 / 9;
/** How far a cliff's picture has grown from its size close by to the size of a mountainside: its tile is never seen side by side with itself. */
export const grandAt = (far: N) => smoothstep(40, 105, far);
/** Where the mountainside's picture is read: its rows bend with the slow noise (`drift`, the cloth at a place over 31 m), or they would lie like tiles on a roof. */
const grandly = (uv: N, drift: N) => vec2(uv.x, uv.y.negate()).mul(GRAND).add(vec2(drift.a, drift.r).sub(0.5).mul(vec2(0.24, 0.075)));
const flip = (v: N, by: number) => vec2(v.x, v.y.negate()).mul(by);
/** A cliff's great shapes, on one upright face: `uv` in metres along it and up, `grand` as grandAt says (left out: far off). The far land reads this too. */
export const cliffMacro = (uv: N, dx: N, dy: N, drift: N, grand?: N) => {
  // So large, its cracks are clefts and its steps are ledges: they shade each other more.
  const mountainside = () => { const m = read(grandly(uv, drift), flip(dx, GRAND), flip(dy, GRAND), LAYER.cliff); return { c: vec4(pow(m.c.rgb.mul(4), vec3(1.3)).div(4), m.c.w), d: vec4(m.d.xy.sub(0.5).mul(1.7).add(0.5), m.d.zw) }; };
  if (grand === undefined) return mountainside();
  const c = vec4(0.25, 0.25, 0.25, 0.5).toVar(), d = vec4(0.5, 0.5, 0.7, 1).toVar();
  If(grand.lessThan(0.99), () => { const m = read(flip(uv, MACRO), flip(dx, MACRO), flip(dy, MACRO), LAYER.cliff); c.assign(m.c); d.assign(m.d); });
  If(grand.greaterThan(0.01), () => { const m = mountainside(); c.assign(mix(c, m.c, grand)); d.assign(mix(d, m.d, grand)); });
  return { c, d };
};

export interface GroundIn {
  p: N; n: N; dx: N; dy: N; far: N; /** noise by the few metres. */ small: N;
  /** snow, sand, rock, soil; the rest is turf. */ mat: N;
  /** leaf litter, arid, red, worn. */ wild: N;
  /** the turf's colour, and how thick the grass stands. */ turf: N; bed: N; open: N; wet: N;
  /** 1 where the sky's light does not come: rock there is water's work, laid in soft beds and wet, and none of it is split by frost. */ cave: N;
  /** 1 on what is cut from a cliff (world/relief.ts), as far off as it is seen cut. */ ledge: N;
}

/**
 * What the wind writes into sand and (`snowy`) into snow: ripples as wide as a hand, seen by one's feet, and waves of a few steps, seen from afar, each steep on its lee side. Where the sand
 * falls over a crest it lies smooth. `lean` is how the ground turns by them, `crest` 0 to 1 how high in the wave a point lies. `size`: metres a point of the picture covers.
 */
function windCarves(p: N, n: N, broad: N, small: N, size: N, snowy: N) {
  const [wx, wz] = WIND_DIR, along: N = p.x.mul(wx).add(p.z.mul(wz)), across: N = p.x.mul(-wz).add(p.z.mul(wx));
  const lee = smoothstep(0.08, 0.26, n.x.mul(wx).add(n.z.mul(wz))), lies = smoothstep(0.72, 0.9, n.y), open = lee.oneMinus().mul(lies); // on what is steep it slides, and keeps no wave
  const wave = (long: N, bend: N, tall: N) => {
    const at = along.mul(float(6.2832).div(long)).add(bend).toVar(), skew = at.add(sin(at).mul(0.55)).toVar();
    return { turn: (cos(skew) as N).mul((cos(at) as N).mul(0.55).add(1)).mul(tall), high: (sin(skew) as N).mul(0.5).add(0.5) };
  };
  const fineBend = broad.a.mul(34).add(small.r.mul(7)).add((sin(across.mul(1.7).add(small.a.mul(5))) as N).mul(0.8)), greatBend = broad.a.mul(9).add(broad.r.mul(7)).add((sin(across.mul(0.23)) as N).mul(0.9));
  // Snow is carved longer and softer.
  const near = smoothstep(mix(float(0.05), float(0.2), snowy), mix(float(0.014), float(0.05), snowy), size).mul(open), wide = smoothstep(1, 0.2, size).mul(open.mul(0.8).add(lies.mul(0.2))).mul(smoothstep(0.32, 0.6, broad.r.mul(0.6).add(small.a.mul(0.4))).mul(0.8).add(0.2));
  const a = wave(mix(float(0.17), float(1.15), snowy), fineBend.mul(mix(float(1), float(0.2), snowy)), near.mul(mix(float(0.34), float(0.1), snowy))), b = wave(mix(float(2.7), float(5.2), snowy), greatBend, wide.mul(0.2)), turn = a.turn.add(b.turn).negate();
  return { lean: vec3(turn.mul(wx), 0, turn.mul(wz)), crest: mix(float(0.5), a.high, near.mul(0.45)).add(b.high.sub(0.5).mul(wide).mul(0.8)), lee };
}

/** The land at a point: { albedo, normal (world), rough, ao, glow (its own light) }, assigned into the given variables. */
export function layGround({ p, n, dx, dy, far, small, mat, wild, turf, bed, open, wet, cave, ledge }: GroundIn, out: { albedo: N; normal: N; rough: N; ao: N; glow: N }) {
  const broad: N = texture(cloths.cloth, p.xz.div(31)).toVar('groundDrift');
  const point = max(max(abs(dx.x).add(abs(dx.z)), abs(dy.x).add(abs(dy.z))), 1e-4).toVar();
  const wander = broad.a.sub(0.5).mul(1.5).add(small.r.sub(0.5).mul(1.1)).toVar();
  // A border wanders, and breaks into patches, only where there is one.
  const ragged = (w: N) => clamp(w.add(wander.mul(w).mul(float(1).sub(w)).mul(2.6)), 0, 1);
  const slope = float(1).sub(n.y).toVar();
  // Feet wear a trail through snow and sand too, less.
  const trail = wild.w.mul(smoothstep(0.3, 0.6, wild.w.add(wander.mul(0.4)))).toVar();
  // Snow that gives out lies in patches with an edge, thick or not at all: half snow, half turf over ten steps, each blade of the one stood through the other like brushed fur.
  const snow = smoothstep(0.3, 0.7, ragged(mat.x)).mul(float(1).sub(trail.mul(0.75))).toVar(), sand = ragged(mat.y).mul(float(1).sub(trail.mul(0.45))).toVar(), stone = ragged(mat.z).toVar(), soil = ragged(mat.w).toVar();
  const arid = wild.y, red = wild.z;
  const strata = vec3(0).toVar();
  // A country of dunes: sand lies on all but its cliffs, and those are cut in beds as a mesa is, paler.
  const dunes = sand.mul(smoothstep(0.5, 0.75, arid)).mul(red.oneMinus()).toVar();
  If(red.add(dunes).greaterThan(0.01), () => { strata.assign(bedAt(p, n, dx, dy)); });

  // ROCK breaks through where the ground is too steep to hold what lies on it: turf first, sand and snow later.
  const holds: N = mix(float(0.31), float(0.34), max(snow.mul(0.6), sand)).add(dunes.mul(0.14));
  // And where somebody has turfed it: grass stands as thick there as it can, and holds the bank of a terraced field (world/coverTile.ts).
  const sod = smoothstep(0.94, 0.995, turf.w).oneMinus().toVar();
  const steep: N = smoothstep(holds.sub(0.05), holds.add(0.06), slope.add(wander.mul(0.06))).mul(sod);
  // On a cliff's ledges turf holds in clumps, thick where the ledge is broad, with the stone between them: whole, each ledge was a strip of green carpet with a cut edge. Sand lies whole on them: in clumps it was lichen as wide as a cart.
  const clumps: N = float(0).toVar();
  If(ledge.greaterThan(0.01), () => {
    const sharp = point.mul(512 / 2.3).log2().max(0), patch: N = texture(cloths.cloth, p.xz.div(2.3).add(p.y.div(9))).level(sharp), fine: N = texture(cloths.cloth, p.zx.div(0.83)).level(sharp.add(1.5));
    clumps.assign(smoothstep(0.41, 0.53, patch.a.mul(0.55).add(fine.r.mul(0.3)).add(small.r.mul(0.15))).mul(0.96).mul(ledge).mul(sand.mul(0.9).oneMinus()));
  });
  const bare = max(max(steep, clumps), stone.mul(mix(float(0.55), float(1), smoothstep(0.03, 0.16, slope.add(wander.mul(0.05)))))).toVar();

  const grown = max(float(1).sub(snow).sub(sand).sub(stone).sub(soil), 0).toVar();
  const thin = smoothstep(0.1, 0.24, slope.add(wander.mul(0.07))).mul(mix(float(0.75), float(0.45), smoothstep(20, 55, far))).mul(sod);
  // What is over three quarters is the heart of a wood (world/coverTile.ts): moss lies on the level ground there, and old leaves over more of it.
  const wooded = min(wild.x.div(0.75), 1).toVar(), heart = smoothstep(0.76, 0.96, wild.x).mul(smoothstep(70, 30, far)).toVar();
  const leaves = wooded.mul(mix(float(1), float(0.4), smoothstep(20, 55, far))).mul(smoothstep(float(0.5).sub(heart.mul(0.1)), float(0.68).sub(heart.mul(0.1)), broad.r.mul(0.45).add(small.a.mul(0.55)))).mul(0.8);
  const kept = grown.mul(float(1).sub(trail));
  const mossy = float(1).sub(arid).mul(smoothstep(0.08, 0.2, slope)).mul(0.55).add(wooded.mul(0.12));
  // Under the sea sand lies pale and fine, in the long ripples of the swell and not in the wind's: the rippled sheet, laid over them, was a leopard's skin.
  const sunk = smoothstep(SEA_LEVEL - 0.4, SEA_LEVEL - 1.8, p.y).toVar();
  const ripples = smoothstep(0.56, 0.72, broad.r.add(small.a.sub(0.5).mul(0.3))).mul(sunk.oneMinus());
  const w: N[] = [];
  const carpet = kept.mul(float(1).sub(thin)).mul(float(1).sub(leaves)).toVar(), moss = heart.mul(smoothstep(0.62, 0.42, small.r.mul(0.5).add(broad.a.mul(0.5)))).toVar();
  w[LAYER.turf] = carpet.mul(float(1).sub(moss));
  w[LAYER.litter] = kept.mul(float(1).sub(thin)).mul(leaves);
  w[LAYER.dirt] = soil.add(stone.mul(cave).mul(0.55)).add(kept.mul(thin).mul(float(1).sub(mossy)));
  w[LAYER.path] = grown.mul(trail);
  w[LAYER.moss] = kept.mul(thin).mul(mossy).add(carpet.mul(moss));
  w[LAYER.sand] = sand.mul(ripples);
  w[LAYER.dune] = sand.mul(float(1).sub(ripples));
  w[LAYER.snow] = snow;
  w[LAYER.gravel] = stone.mul(cave.mul(0.45).oneMinus()).mul(mix(float(1), smoothstep(0.35, 0.65, small.a.mul(0.5).add(broad.r.mul(0.5))).mul(1.6), cave));
  const first = float(0).toVar(), second = float(0).toVar(), most = float(-1).toVar(), next = float(-1).toVar();
  w.forEach((share, i) => {
    const s = share.toVar();
    If(s.greaterThan(most), () => { next.assign(most); second.assign(first); most.assign(s); first.assign(i); })
      .ElseIf(s.greaterThan(next), () => { next.assign(s); second.assign(i); });
  });
  const wetland = wet.mul(open).toVar();
  const away = smoothstep(14, 36, far).toVar();
  const plainness = (layer: N): N => smoothstep(8, 26, far).mul(smoothstep(6.5, 7, layer)).mul(smoothstep(9.5, 9, layer));
  const tone = (layer: N, rel: N): N => {
    const colour = select(layer.lessThan(0.5), turf.rgb, select(layer.lessThan(1.5), SURFACE.litter, select(layer.lessThan(2.5), mix(SURFACE.dirt, SURFACE.redSand, arid.mul(0.6)).mul(mix(vec3(1), vec3(0.66, 0.74, 0.82), cave)),
      select(layer.lessThan(3.5), SURFACE.path, select(layer.lessThan(6.5), mix(SURFACE.moss, turf.rgb, 0.5), select(layer.lessThan(8.5), mix(SURFACE.sand, SURFACE.redSand, wild.z),
        select(layer.lessThan(9.5), SURFACE.snow, mix(SURFACE.gravel, SURFACE.redGravel, arid).mul(mix(vec3(1), vec3(0.5, 0.53, 0.58), cave)))))))));
    // Sand and snow go smooth with distance: their ripples, read large, would be blots.
    const plain = plainness(layer).mul(0.6);
    // Loose earth and sand of a mesa have the colour of the bed they came from. The turf has its own.
    return painted(colour, strata, red.mul(smoothstep(0.5, 1.5, layer)), slope).mul(mix(vec3(1), rel.mul(4), laid.mul(float(1).sub(plain))));
  };

  const albedo = vec3(0).toVar(), lean = vec3(0).toVar(), rough = float(0.8).toVar(), ao = float(1).toVar(), high = float(0.5).toVar();
  const lying = float(1).sub(smoothstep(60, 220, far).mul(0.6)).toVar();
  If(bare.lessThan(0.98), () => {
    const edge = most.sub(next).toVar();
    // The first of them, and over it the second where the two are near each other.
    Loop(2, ({ i }: { i: N }) => {
      const again: N = i.equal(1), layer: N = select(again, second, first).toVar();
      If(i.equal(0).or(edge.lessThan(0.5).and(next.greaterThan(0.02))), () => {
        const c = vec4(0.25, 0.25, 0.25, 0.5).toVar(), d = vec4(0, 0, 0.7, 1).toVar();
        layFlat(p.xz, dx.xz, dy.xz, layer, away, c, d);
        // Even at the seam, and each surface's own from half a share off it.
        const seam: N = smoothstep(float(-0.16).sub(away.mul(0.2)), float(0.16).add(away.mul(0.2)), c.w.sub(high).mul(0.7).mul(laid).sub(edge.mul(0.75))).mul(smoothstep(0.02, 0.1, next));
        const over: N = select(again, seam, float(1)).toVar();
        albedo.assign(mix(albedo, tone(layer, c.rgb), over));
        lean.assign(mix(lean, vec3(d.x, 0, d.y).mul(BUMP.element(int(layer))).mul(float(1).sub(plainness(layer).mul(0.65))), over));
        rough.assign(mix(rough, d.z, over)); ao.assign(mix(ao, d.w, over)); high.assign(mix(high, c.w, over));
      });
    });
  });

  If(bare.greaterThan(0.02), () => {
    const way = abs(n).toVar(), cut = mix(float(0.16), float(0.06), fine);
    const sharp = pow(way, vec3(5)).toVar();
    const share0 = max(sharp.div(max(sharp.x.add(sharp.y).add(sharp.z), 1e-4)).sub(cut), 0).toVar();
    const share = share0.div(max(share0.x.add(share0.y).add(share0.z), 1e-4)).toVar();
    // The earth on the wall of a hole is cut soil, read from the side as rock is.
    const earth = smoothstep(0.35, 0.65, min(soil.add(grown), 1).mul(min(float(1).sub(open).mul(3), 1)).add(wander.mul(0.12))).toVar();
    const grit = select(earth.greaterThan(0.5), float(LAYER.dirt), float(LAYER.crag)).toVar();
    const rel = vec3(0).toVar(), bent = vec3(0).toVar(), r = float(0).toVar(), o = float(0).toVar(), h = float(0).toVar();
    const close = float(1).sub(smoothstep(22, 46, far)).toVar(), grand = grandAt(far).toVar();
    // From a step or two away the crag's own points are as large as the screen's. There it is read once more, turned and a fifth the size, for the grain in its grain.
    const grain = fine.mul(smoothstep(0.95, 0.4, max(length(dx), length(dy)).mul(CRAG * GROUND_TEXELS))).toVar();
    // The grain bends with the slow noise, so its tile never lines up with itself.
    const warp = vec2(broad.r, broad.a).mul(0.55).toVar();
    // Seen along x, y and z, by one text gone round: written out three times it was a quarter of the land's program, which the first picture waits for.
    Loop(3, ({ i }: { i: N }) => {
      const on: N = (share as N).element(i).toVar(), alongX: N = i.equal(0), alongY: N = i.equal(1);
      const seen = (v: N) => vec2(select(alongX, v.z, v.x), select(alongY, v.z.negate(), v.y)).toVar(), toWorld = (v: N) => vec3(select(alongX, 0, v.x), select(alongY, 0, v.y), select(alongX, v.x, select(alongY, v.y.negate(), 0)));
      If(on.greaterThan(0), () => {
        const uv: N = seen(p), ux: N = seen(dx), uy: N = seen(dy);
        const mrel = vec3(1).toVar(), mlean = vec2(0).toVar(), mrough = float(0.7).toVar(), mao = float(1).toVar(), mh = float(0.5).toVar();
        // A roof is the underside of one bed: hollows that water has licked out, as wide as a shield. The beds of a wall, read from below, were combed hair; and read from above, on a cave's floor, they were a smear.
        const roof = alongY.and(n.y.lessThan(0).or(cave.greaterThan(0.5))).toVar();
        If(roof, () => {
          const f = (q: N) => vec2(q.x, q.y.negate()).mul(HOLLOW), m = read(f(uv).add(warp.mul(0.12)), f(ux), f(uy), float(LAYER.gravel));
          mrel.assign(mix(vec3(1), m.c.rgb.mul(4), 0.6)); mlean.assign(m.d.xy.mul(2).sub(1).mul(1.3)); mrough.assign(m.d.z); mao.assign(m.d.w); mh.assign(m.c.w);
        }).ElseIf(fine.greaterThan(0.5).or(close.lessThan(0.99)), () => {
          const m = cliffMacro(uv, ux, uy, broad, grand);
          mrel.assign(mix(m.c.rgb.mul(4), vec3(1), earth.mul(0.8))); mlean.assign(m.d.xy.mul(2).sub(1).mul(float(1).sub(earth.mul(0.7)))); mrough.assign(m.d.z); mao.assign(m.d.w); mh.assign(m.c.w);
        }).Else(() => {
          const big = grand.greaterThan(0.5), by = select(big, float(GRAND), float(MACRO)), f = (q: N) => vec2(q.x, q.y.negate()).mul(by);
          const m = colours.sample(select(big, grandly(uv, broad), f(uv))).depth(LAYER.cliff).grad(f(ux), f(uy)).toVar();
          mrel.assign(mix(m.rgb.mul(4), vec3(1), earth.mul(0.8))); mh.assign(m.w);
        });
        // On the lesser tiers a roof has its hollows alone: they are fine enough there, and a phone in a great cave is at its limit.
        If(close.greaterThan(0.01).and(fine.greaterThan(0.5).or(roof.not())), () => {
          const f = (q: N) => vec2(q.x, q.y.negate()).mul(CRAG);
          const kind: N = select(roof, float(LAYER.dirt), grit).toVar(), s = read(f(uv).add(select(roof, warp.mul(0.3), warp)), f(ux), f(uy), kind);
          mrel.mulAssign(mix(vec3(1), s.c.rgb.mul(4), close));
          mlean.addAssign(s.d.xy.mul(2).sub(1).mul(close));
          If(grain.greaterThan(0.02), () => {
            const t = (q: N) => turn(q).mul(GRAIN), g = read(t(f(uv)), t(f(ux)), t(f(uy)), kind);
            mrel.mulAssign(mix(vec3(1), g.c.rgb.mul(4), grain.mul(0.75)));
            mlean.addAssign(g.d.xy.mul(2).sub(1).mul(grain.mul(0.8)));
          });
          mrough.assign(mix(mrough, s.d.z, close.mul(0.6))); mao.mulAssign(mix(float(1), s.d.w, close)); mh.assign(mix(mh, s.c.w, close.mul(0.6)));
        });
        rel.addAssign(mrel.mul(on)); bent.addAssign(toWorld(mlean).mul(on)); r.addAssign(mrough.mul(on)); o.addAssign(mao.mul(on)); h.addAssign(mh.mul(on));
      });
    });
    // What lies on the ledges: the turf or the snow above creeps over the stone that is flat enough to hold it.
    const up = normalize(n.add(bent.mul(1.2))).y;
    const over = smoothstep(0.34, 0.66, bare.add(h.sub(high).mul(0.7).mul(laid).mul(bare).mul(float(1).sub(bare)).mul(4)).sub(smoothstep(0.62, 0.9, up).mul(0.28).mul(float(1).sub(stone))));
    const stained = mix(vec3(1), mix(vec3(0.93, 0.98, 0.86), vec3(1.05, 1, 0.94), broad.r), float(1).sub(arid));
    const rock = mix(painted(rockColour(bed, arid), strata, max(red.mul(0.85), dunes.mul(0.5)), slope), mix(SURFACE.dirt, SURFACE.redSand, arid.mul(0.6)), earth).mul(mix(vec3(1.05), rel.mul(1.12), laid.mul(0.9))).mul(stained).mul(mix(vec3(1), vec3(0.86, 0.8, 0.74), cave)).toVar();
    // Moss on the kinder faces, lichen high on the bare ones.
    const damp = smoothstep(0.5, 0.72, broad.r.mul(0.6).add(small.r.mul(0.4))).mul(smoothstep(0.1, 0.6, n.y)).mul(float(1).sub(arid)).mul(float(1).sub(max(snow, stone)));
    rock.assign(mix(rock, SURFACE.moss.mul(mix(vec3(1), rel, 0.7)), damp.mul(smoothstep(0.75, 0.35, h)).mul(0.7)));
    // Where it is just too steep for turf blades stand still, each tuft in what has gathered in the stone's hollows: out of bare rock they grew like hair out of a wall.
    const crept = grown.mul(smoothstep(0.48, 0.32, slope)).mul(smoothstep(0.66, 0.42, h.mul(0.7).add(small.a.mul(0.45)))).mul(0.8);
    rock.assign(mix(rock, mix(turf.rgb, SURFACE.moss, 0.5).mul(mix(vec3(0.85), rel, 0.6)), crept));
    // Snow keeps to every ledge.
    const cap = snow.mul(smoothstep(0.52, 0.7, up.add(h.sub(0.5).mul(0.25)))).toVar();
    rock.assign(mix(rock, SURFACE.snow, cap));
    albedo.assign(mix(albedo, rock, over));
    lean.assign(mix(lean, bent.mul(mix(float(1.2), float(0.6), cap)).mul(cave.mul(0.8).add(1)), over));
    rough.assign(mix(rough, r.mul(cave.mul(-0.45).add(1)), over)); ao.assign(mix(ao, mix(float(1), o, 0.75), over));
  });

  // A PATH's loose stones: kicked aside from its middle, lying in drifts along its sides.
  const strewn = max(trail.mul(grown), soil.mul(0.8)).mul(float(1).sub(bare)).mul(smoothstep(0.36, 0.62, small.a.mul(0.6).add(small.r.mul(0.4)))).mul(mix(float(1), float(0.4), smoothstep(0.75, 1, wild.w))).toVar();
  If(strewn.greaterThan(0.02).and(far.lessThan(45)), () => {
    const s = pebbles(p.xz, strewn, point).toVar(), on = smoothstep(0.02, 0.3, s.z).toVar();
    const own = mix(mix(c3('#8F8B88'), c3('#CDBFAE'), fract(s.w.mul(7.3))), c3('#B98E72'), smoothstep(0.7, 0.95, s.w)).mul(mix(float(0.6), float(1.1), s.z));
    albedo.assign(mix(albedo.mul(float(1).sub(max(s.z.negate(), 0).mul(0.75))), own, on));
    lean.assign(mix(lean, vec3(s.x, 0, s.y), on)); rough.assign(mix(rough, 0.45, on)); high.assign(mix(high, 0.9, on));
  });
  // Grass goes on past its drawn blades (farSward.ts).
  const sward = farSward({ p, n, dx, dy, far, grown: kept.mul(float(1).sub(bare)), land: turf.rgb });
  albedo.mulAssign(sward.tint);
  // Between the blades close by one looks down into the turf: tufts and hollows as wide as a hand or a foot, old straw and dark damp. Its picture is a fine lawn, and three steps off
  // that was one smooth green.
  const tufted = carpet.mul(float(1).sub(moss)).mul(float(1).sub(bare)).mul(smoothstep(48, 20, far)).toVar();
  If(tufted.greaterThan(0.02), () => {
    const sharp = point.mul(512 / 1.6).log2().max(0), wide: N = texture(cloths.cloth, p.xz.div(1.6)).level(sharp), hand: N = texture(cloths.cloth, p.zx.div(0.52).add(0.3)).level(sharp.add(1.6));
    const tuft = smoothstep(0.3, 0.68, wide.a.mul(0.5).add(hand.r.mul(0.5))).toVar();
    albedo.mulAssign(mix(vec3(1), mix(vec3(0.5, 0.56, 0.6), vec3(1.2, 1.13, 0.98), tuft), tufted));
    ao.mulAssign(mix(float(1), tuft.mul(0.45).add(0.62), tufted));
  });
  // Slow light and dark over all of it, and the large rise and fall of dunes and drifts.
  albedo.mulAssign(mix(mix(float(0.88), float(1.1), broad.r).mul(mix(float(0.95), float(1.05), small.a)), 1, snow.mul(0.75)));
  const blown = max(sand, snow).mul(float(1).sub(bare)).toVar();
  If(blown.greaterThan(0.05), () => {
    const snowy: N = smoothstep(0.4, 0.6, snow.div(max(snow.add(sand), 0.01))).toVar(), wind = windCarves(p, n, broad, small, point, max(snowy, sunk.mul(0.42)));
    // Heavy red grains lie in the troughs of sand, light dry ones on its crests and down the lee. The hollows of snow are blue with the snow's own light.
    const hollow = mix(vec3(0.9, 0.8, 0.7), vec3(0.8, 0.88, 0.98), snowy), crest = mix(vec3(1.07, 1.06, 1.03), vec3(1.03, 1.02, 1), snowy);
    albedo.mulAssign(mix(vec3(1), mix(mix(hollow, vec3(0.74, 0.8, 0.82), sunk), mix(crest, vec3(1.16, 1.15, 1.1), sunk), clamp(wind.crest.add(wind.lee.mul(0.3)), 0, 1)), blown));
    lean.assign(mix(lean, lean.mul(0.45).add(wind.lean), blown));
    // Whoever walks leaves tracks (render/trodden.ts), hollows with a rim of what they threw up: blue in snow, and in sand as dark as it is a hand deep.
    const feet = troddenAt(p.xz).toVar(), pressed = feet.x.mul(blown).toVar();
    lean.assign(lean.mul(float(1).sub(pressed.mul(0.75))).sub(vec3(feet.y, 0, feet.z).mul(mix(float(HOLLOW_M * 0.5), float(HOLLOW_M), snowy)).mul(blown)));
    albedo.mulAssign(mix(vec3(1), mix(vec3(0.8, 0.73, 0.66), vec3(0.56, 0.72, 0.96), snowy), pressed.mul(0.85)).add(feet.w.mul(blown).mul(mix(float(0.6), float(1), snowy))));
    ao.mulAssign(pressed.mul(-0.42).add(1));
  });
  // WET ground is darker and shines; standing water gathers in the low places of the level. Not under grass: what the eye
  // sees there is blades, and a mirror among them throws the low sun back as a white sheet.
  const bladed = kept.mul(float(1).sub(bare)).mul(turf.a).toVar();
  const pool = smoothstep(0.67, 0.75, wetland.mul(0.75).add(small.r.sub(0.5).mul(0.55)).add(broad.a.sub(0.5).mul(0.22)).sub(high.sub(0.5).mul(0.35))).mul(smoothstep(0.03, 0.008, slope)).mul(float(1).sub(max(snow, sand))).mul(smoothstep(0.7, 0.2, bladed)).toVar();
  // And a film of it runs over what is bare, on a slope as well: the sky lies in it.
  const film = wetland.mul(smoothstep(0.62, 0.4, high.mul(0.55).add(small.r.mul(0.45)))).mul(float(1).sub(max(snow, sand))).mul(bladed.oneMinus()).mul(smoothstep(0.35, 0.12, slope)).toVar();
  const soaked = max(wetland, pool).mul(float(1).sub(snow.mul(0.8))).toVar();
  albedo.mulAssign(mix(float(1), mix(float(0.6), float(1.05), blown.mul(sunk)), soaked)); // the sea's own sand is as pale as it is dry
  albedo.mulAssign(float(1).sub(pool.mul(sunk.oneMinus()).mul(0.62))); // and what lies under standing water is darker still
  lean.mulAssign(float(1).sub(max(pool.mul(0.95), film.mul(0.6))));

  // Snow glitters: here and there a crystal faces the sun.
  const grain: N = floor(p.xz.mul(90)).toVar();
  const spark: N = fract((sin(dot(grain, vec2(12.9898, 78.233))) as N).mul(43758.5453)).toVar();
  const glint = snow.mul(float(1).sub(bare)).mul(smoothstep(0.985, 0.99, spark)).mul(float(1).sub(smoothstep(5, 14, far))).mul(fine).toVar();
  const crystal = vec3(fract(spark.mul(917)).sub(0.5), 0, fract(spark.mul(5113)).sub(0.5)).mul(1.4);

  out.albedo.assign(min(albedo, vec3(0.94, 0.95, 0.99)));
  // A leaning texel never turns its back on the eye: seen from behind, its highlight has no bound and sparks white.
  const toEye = normalize(cameraPosition.sub(p)).toVar(), leant = normalize(n.add(lean.mul(laid).mul(lying)).add(sward.bend).add(crystal.mul(glint))).toVar();
  out.normal.assign(normalize(leant.add(toEye.mul(max(float(0.14).sub(dot(leant, toEye) as N), 0)))));
  out.rough.assign(clamp(mix(mix(rough.mul(0.55).add(0.42), mix(float(0.32), float(0.14), film), soaked.mul(bladed.oneMinus())), 0.06, pool), 0.05, 1).mul(float(1).sub(glint.mul(0.75))));
  out.ao.assign(mix(float(1), ao, laid));
  out.glow.assign(sward.glow);
}

/** Which photograph a block's face wears, by block id: [top, sides]; -1 keeps the block's own painted tile. */
export const BLOCK_WEARS: Readonly<Record<Photographed, [top: number, sides: number]>> = {
  grass: [LAYER.turf, LAYER.dirt], dirt: [LAYER.dirt, LAYER.dirt], stone: [LAYER.paving, LAYER.wall], sand: [LAYER.sand, LAYER.sand],
  snow: [LAYER.snow, LAYER.snow], cobblestone: [LAYER.wall, LAYER.wall],
};

/** A square block's face at a point, its layer read down the axis it faces; assigned like layGround's. */
export function layBlock({ p, n, dx, dy, far, layer, turf, wild, turfed, lip, crease }: { p: N; n: N; dx: N; dy: N; far: N; layer: N; turf: N; wild: N; turfed: N; lip: N; crease: N }, out: { albedo: N; normal: N; rough: N; ao: N }) {
  const way: N = abs(n), onY = way.y.greaterThan(0.5), onX = way.x.greaterThan(0.5);
  const flat = (v: N) => select(onY, v.xz, select(onX, vec2(v.z, v.y.negate()), vec2(v.x, v.y.negate())));
  const k = TILE.element(int(layer)), r = read(flat(p).mul(k), flat(dx).mul(k), flat(dy).mul(k), layer);
  const s = vec2(r.d.x.mul(2).sub(1), r.d.y.mul(-2).add(1)).mul(BUMP.element(int(layer))).mul(laid);
  const stone = layer.greaterThan(10.5);
  const colour = select(layer.lessThan(0.5), turf.rgb, select(layer.lessThan(2.5), SURFACE.dirt, select(layer.lessThan(8.5), mix(SURFACE.sand, SURFACE.redSand, wild.z), select(layer.lessThan(9.5), SURFACE.snow, c3('#C2B7A4')))));
  const face = colour.mul(mix(vec3(1), r.c.rgb.mul(4), laid)).toVar();
  // Turf hangs over a block's top edge.
  const hang = smoothstep(-0.05, 0.05, lip.sub(0.8).add(r.c.w.sub(0.5).mul(0.3)));
  face.assign(mix(face, turf.rgb.mul(r.c.rgb.mul(4).x), select(turfed.and(onY.not()), hang, float(0))));
  // A joint round each block, so a builder can count them; dressed stone has joints of its own.
  const joint = select(stone, float(1), mix(float(0.72), float(1), max(crease, smoothstep(14, 40, far))));
  out.albedo.assign(min(face.mul(joint), vec3(0.94)));
  out.normal.assign(normalize(n.add(select(onY, vec3(s.x, 0, s.y), select(onX, vec3(0, s.y.negate(), s.x), vec3(s.x, s.y.negate(), 0))))));
  out.rough.assign(clamp(r.d.z.mul(0.55).add(0.42), 0.2, 1));
  out.ao.assign(mix(float(1), r.d.w, laid));
}
