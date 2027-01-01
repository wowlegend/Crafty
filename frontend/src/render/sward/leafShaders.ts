import { LADEN, TWIG_WORDS } from './twigs.ts';
import { BLOSSOM_WGSL } from '../lawLook.ts';
import { FRAME, HASH, WENT, WIND, type Kind } from './swardShaders.ts';
import { SMALL } from '../small.ts';
import { CARRIED } from '../trees/carriedTrees.ts';

/** The trees whose own leaves are drawn at once, counted in parts of so many twigs. */
export const TREES = SMALL ? 320 : 512, TWIGS = 256;
/** Words a tree is kept in: its place, its turn and lean, its look, and where its twigs are. */
export const TREE_WORDS = 20;
/** Rows along the leaf, points across it, and how much wider it is drawn for what fewer of them leave out.
 *  `room` is for the leaves of one level: the view down on the village from its path takes 151 thousand of the smallest, and the trees told last go bare past it. */
export const LEAVES: Kind = { words: 4, most: SMALL ? 24576 : 49152, room: SMALL ? 3 << 16 : 1 << 18, slots: TREES * TWIGS, shift: 7, lods: [[SMALL ? 4 : 6, 3, 1], [3, 3, 1], [2, 2, 1.1], [1, 2, 0.8]], get spots() { return SPOTS; } };

/** From this many points long a leaf has its own outline and a fold, and under it is three triangles. On a phone's glass a point is half as wide. */
const WHOLE_PX = SMALL ? '11.' : '6.';
/** By the picture its twigs wore: how long a leaf is, metres, how wide for that, how many a twig carries, how it is folded, and its outline. */
const OAK = [0.08, 0.42, 0.36, 0.8, 0.64, 0.92, 0], OVAL = [0.1, 0.74, 1, 0.94, 0.7, 0.38, 0], DELTA = [0.12, 0.98, 1, 0.78, 0.5, 0.24, 0], LOBED = [0.12, 0.66, 0.46, 1, 0.5, 0.44, 0], LONG = [0.07, 0.56, 0.9, 1, 0.8, 0.42, 0], SHOOT = [0.3, 1, 0.42, 0.95, 0.36, 0.7, 0], NEEDLE = [0.7, 1, 1, 1, 0.9, 0.7, 0];
const SORTS: readonly (readonly [long: number, wide: number, many: number, fold: number, outline: readonly number[]])[] = [ // twigs.ts LEAFY's order
  [0.107, 0.68, 96, 0.3, OAK], [0.096, 0.6, 96, 0.35, OVAL], [0.076, 0.86, 126, 0.25, DELTA], [0.124, 1.05, 82, 0.3, LOBED], [0.114, 1.05, 86, 0.3, LOBED], [0.19, 0.46, 86, 0.4, LONG], [0.125, 0.44, 96, 0.2, LONG], [0.21, 0.2, 96, 0.3, SHOOT], [0.24, 0.05, 96, 0.1, NEEDLE],
  [0.21, 0.2, 96, 0.3, SHOOT], // and a fir's in the snow (LADEN)
  [0.19, 0.8, 11, 0.3, DELTA], [0.3, 0.2, 26, 0.3, LONG], // a vine's and a willow's (STRANDS)
  [0.92, 0.07, 26, 0.5, LONG], // and a palm's
];
const SORT_TABLE = `const SORT = array<vec4f, ${SORTS.length}>(${SORTS.map((q) => `vec4f(${q.slice(0, 4).join(', ')})`).join(', ')});`;
const outlineAt = (o: readonly number[], t: number) => { const f = t * 6, i = Math.min(5, Math.floor(f)); return o[i] + (o[i + 1] - o[i]) * (f - i); };
/** What a level's points leave of the outline's area, so a far leaf covers what a near one does. */
const outlineTable = (rows: number) => { const n = rows + 1; return `const OUTLINE = array<f32, ${SORTS.length * n}>(${SORTS.map(([, , , , o]) => { const full = [...Array(60).keys()].reduce((a, i) => a + outlineAt(o, (i + 0.5) / 60), 0) / 60; const pts = rows === 1 ? [1, 0] : [...Array(n).keys()].map((i) => outlineAt(o, i / rows)); let area = 0; for (let i = 0; i < rows; i++) area += (pts[i] + pts[i + 1]) / 2 / rows; return pts.map((v) => (v * full / area).toFixed(4)).join(', '); }).join(', ')});`; };

const TWIG = /* wgsl */ `
struct Twig { at: vec3f, size: f32, stem: u32, face: u32, crown: u32, paint: u32, sort: u32, value: f32, own: u32, bow: f32, many: f32, lod: u32, seed: u32, look: u32, was: vec3f, shook: f32 };
fn octed(v: vec2f) -> vec3f { let n = vec3f(v, 1. - abs(v.x) - abs(v.y)); let t = max(-n.z, 0.); return normalize(vec3f(n.xy - select(vec2f(-t), vec2f(t), n.xy >= vec2f(0.)), n.z)); }
fn oct(n: vec3f) -> vec2f { let p = n.xy / (abs(n.x) + abs(n.y) + abs(n.z)); return select(p, (1. - abs(p.yx)) * select(vec2f(-1.), vec2f(1.), p >= vec2f(0.)), n.z < 0.); }
fn palm(sort: u32) -> bool { return sort == ${LADEN + 3}u; }
fn stands(sort: u32) -> f32 { return select(select(1., .3, sort == ${LADEN + 2}u), .03, palm(sort)); } // how far off its stalk a leaf stands: a willow's hang close along theirs, or its curtain is a cloud
fn fir(sort: u32) -> bool { return sort == 7u || sort == ${LADEN}u; }
${SORT_TABLE}
`;

/** Twigs carry their leaves in so many bunches. */
const BUNCHES = 13;
const SPOTS = HASH + TWIG + /* wgsl */ `
struct Near { n: u32, a: u32, b: u32, c: u32, at: array<Twig> };
fn spots(g: u32, k: u32) -> array<vec3f, 2> {
  let me = near.at[g]; let b = k % ${BUNCHES}u; let bh = dice(vec3u(me.seed, b, 11u)); let along = .1 + .9 * (f32(b) + .25 + .5 * bh.x) / ${BUNCHES}.; let stem = octed(unpack2x16snorm(me.stem)); let face = octed(unpack2x16snorm(me.face)); let side = cross(stem, face) * select(-1., 1., (b & 1u) == 0u);
  let at = me.at + (stem * along + side * select(mix(.5, .3, (along - .45) / .55), mix(.2, .5, along / .45), along < .45) * (.18 + .82 * bh.y) * stands(me.sort & 255u) + face * (bh.z - .5) * .5 * stands(me.sort & 255u)) * me.size; return array<vec3f, 2>(at, at + (stem + side) * SORT[me.sort & 255u].x * me.size * unpack2x16float(me.look).y * .6);
}
`;

/** Which twigs of the trees near the eye are in sight, where the wind has them now (trees/treeNodeMaterial.ts, the same sums), and how many of each one's leaves. */
export const TWIGS_SHADER = FRAME + WIND + TWIG + /* wgsl */ `
struct Near { n: atomic<u32>, a: u32, b: u32, c: u32, at: array<Twig> };
struct Tree { at: vec4f, turn: vec4f, look: vec4f, start: u32, count: u32, slot: u32, part: f32, keep: f32, first: u32, a: u32, b: u32 };
@group(0) @binding(1) var<storage, read_write> near: Near;
@group(0) @binding(2) var<storage, read> twigs: array<u32>;
@group(0) @binding(3) var<storage, read> trees: array<Tree>;
fn swayed(w: vec3f, t: f32, phase: f32, limb: f32, sway: vec2f) -> vec3f { let bow = sway.x * w.z * (sin(t * 1.15 + phase) * .14 + .34); let swing = sway.y * 2. * w.z * .2; let s1 = sin(t * 1.9 + limb); let s2 = sin(t * 2.7 + limb * 1.7); return vec3f(w.x * (bow + swing * (s1 * .5 + .5)), swing * s2 * .55, w.y * (bow + swing * (s1 * .5 + .5))); }
@compute @workgroup_size(64) fn choose(@builtin(workgroup_id) g: vec3u, @builtin(local_invocation_index) l: u32) {
  let tree = trees[g.y]; let i = g.x * 64u + l; if (i >= tree.count) { return; }
  let keep = tree.keep; let part = tree.part; let o = (tree.start + i) * ${TWIG_WORDS}u; let turn = tree.turn;
  let local = vec3f(bitcast<f32>(twigs[o]), bitcast<f32>(twigs[o + 1u]), bitcast<f32>(twigs[o + 2u])); let sb = unpack2x16float(twigs[o + 3u]); let more = unpack4x8unorm(twigs[o + 7u]); let sway = unpack4x8unorm(twigs[o + 8u]);
  var p = vec3f(local.x * turn.x + local.z * turn.y, local.y, local.z * turn.x - local.x * turn.y) * tree.at.w; p += vec3f(turn.z * p.y, 0., turn.w * p.y);
  let phase = tree.look.z * 6.283; let limb = sway.z * 6.283 + phase; let was = p + swayed(windWhen(tree.at.xz, F.was.x, F.was.y), F.was.x, phase, limb, sway.xy) + tree.at.xyz - F.carried.xyz * step(${CARRIED}., tree.look.z); p += swayed(windAt(tree.at.xz), F.how.z, phase, limb, sway.xy) + tree.at.xyz;
  let st = octed(unpack2x16snorm(twigs[o + 4u])); let fa = octed(unpack2x16snorm(twigs[o + 5u])); let turned = mat3x3f(vec3f(turn.x, 0., -turn.y), vec3f(0., 1., 0.), vec3f(turn.y, 0., turn.x)); let stem = turned * st; let face = turned * fa; var size = sb.x * tree.at.w; let middle = p + stem * size * .5;
  // what grows between a lens that stands off and its hero draws in, all the way there and well round them
  let out = middle - F.eye.xyz; let toward = F.hero.xyz - F.eye.xyz; let reach = max(length(toward), .001); let along = dot(out, toward) / reach; let shut = 1. - F.hero.w * max((1. - smoothstep(1.7, 2.9, length(out - toward * (along / reach)) - size * .4)) * (1. - smoothstep(reach - 1.3, reach - .3, along)), 1. - smoothstep(1.4, 3.4, length(out)));
  if (shut < .06) { return; } size *= shut;
  for (var k = 0; k < 4; k++) { if (dot(F.planes[k].xyz, middle) + F.planes[k].w < -size * .8) { return; } }
  let sort = u32(more.w * 255. + .5); let kind = SORT[sort]; let dist = max(length(middle - F.eye.xyz) - size * .4, .3); let px = kind.x * F.eye.w / dist * tree.at.w / sqrt(keep);
  let lod = select(select(select(3u, 2u, px > 3.6), 1u, px > ${WHOLE_PX}), 0u, px > 45.); let n = atomicAdd(&near.n, 1u); if (n >= ${LEAVES.most - 1}u) { return; }
  let crown = turned * octed(more.xy * 2. - 1.); let off = select(0., smoothstep(5., 16., dist), sort == 2u); // a birch's leaves are the smallest: afar larger ones stand for them
  near.at[n] = Twig(p, size, pack2x16snorm(oct(stem)), pack2x16snorm(oct(face)), pack2x16snorm(oct(crown)), twigs[o + 6u], sort | (u32(sway.w * 255.) << 8u), tree.look.y, tree.slot * ${TWIGS}u + i, sb.y, max(kind.z * mix(1., .76, off) * keep / part, 3.) * tree.look.w * shut, lod, tree.first + i, pack2x16float(vec2f(tree.look.x + (more.z - .5) * 1.6, mix(1., 1.21, off) * sqrt(1. / keep))), was, 0.);
}
`;

/** How much longer a cut leaf is, by its sort, so that it covers what the uncut one a level further off does: a crown stays as full as you walk up to it. */
const WHOLE = [1.13, 1.03, 1.01, 1.24, 1.24, 1, 0.96, 1.2, 1, 1.2, 1.01, 1, 1];
/** A leaf near enough to be seen as one (the first two levels): the strip it is drawn on is cut to its own outline, and it has ribs and veins.
 *  `at` is across and along it, in its lengths. Answers how light its green is there, and nought where it ends. */
const SHAPED = /* wgsl */ `
var<private> inner: f32; // of a fir's spray, how far in from its edge
fn arm(p: vec2f, turn: f32, long: f32, wide: f32) -> vec2f { let d = vec2f(sin(turn), cos(turn)); let y = dot(p, d); return vec2f(wide * pow(max(1. - y / long, 0.), .8) * smoothstep(-.02, .16, y) - abs(p.x * d.y - p.y * d.x), abs(p.x * d.y - p.y * d.x)); }
fn shaped(which: u32, at: vec2f, point: f32) -> f32 {
  let sort = select(which, select(5u, 2u, which == ${LADEN + 1}u), which > ${LADEN}u);
  let t = at.y; let x = abs(at.x); let clear = 1. - smoothstep(.02, .07, point); var edge = 0.; var rib = x; var vein = 1.;
  if (sort == 3u || sort == 4u) { // a maple's hand: five fingers from the foot of the leaf
    let p = vec2f(x, t - .26); let a = arm(p, 0., .74, .29); let b = arm(p, .98, .6, .25); let c = arm(p, 1.95, .36, .18); let teeth = .022 * abs(fract(length(p) * 9.) - .5);
    edge = max(max(a.x, max(b.x, c.x)), .12 - length(p)) - teeth; rib = min(a.y, min(b.y, c.y)); vein = abs(fract((length(p) - rib * .9) * 8.) - .5) * 2.; if (t < .2) { edge = .012 - x; }
  } else if (fir(sort)) { // a fir's spray: shoots down both sides of a stalk, shorter to its tip, and needles down both sides of a shoot
    let from_ = (t - x * .95) * 7. + select(0., .5, at.x < 0.); let first = (floor(from_) + .5) / 7.; let on = x * 1.38; let long = .3 * pow(clamp(1.04 - first, 0., 1.), .7) * smoothstep(-.12, .12, first);
    let off = abs(fract(from_) - .5) / 7. * .725; let needles = mix(.45 + 1.1 * abs(fract(on * 38. - off * 30.) - .5), .95, smoothstep(.006, .018, point));
    let shoot = (.038 - .014 * on / max(long, .01)) * needles * sqrt(clamp((long - on) * 16., 0., 1.)); let stalk = .03 * needles * sqrt(clamp((.995 - t) * 16., 0., 1.));
    edge = max(shoot - off, stalk - x); inner = smoothstep(-.004, .018, edge); rib = min(x, off); vein = clamp(on / max(long, .01), 0., 1.);
  } else {
    var half_ = 0.;
    if (sort == 0u) { half_ = .25 * pow(sin(3.1416 * pow(t, 1.25)), .55) * (.6 + .4 * pow(.5 + .5 * cos(6.2832 * (t * 3.7 - .62)), .7)); vein = abs(fract((t - x * .8) * 3.7 - .12) - .5) * 2.; }
    else if (sort <= 2u) { let foot = select(.2, .34, sort == 1u); let u = (t - foot) / (1. - foot); half_ = select(.3, .43, sort == 2u) * select((1. - u) * (1. + .55 * u), sqrt(max(1. - u * u * pow((1. - foot) / foot, 2.), 0.)), u < 0.) - .03 * abs(fract(t * 11. - x * 3.) - .5); vein = abs(fract((t - x * .75) * 7.) - .5) * 2.; }
    else { half_ = select(.22, .23, sort == 6u) * pow(sin(3.1416 * pow(t, .8)), .85); vein = abs(fract((t - x * 1.1) * 8.) - .5) * 2.; }
    edge = half_ - x;
  }
  if (edge < 0.) { return 0.; }
  let line = 1. - smoothstep(.006, .006 + point, rib); let fine = smoothstep(.82 - point * 6., 1., vein);
  return 1. + clear * (max(line * .26, fine * .13) - .09 * (1. - vein)) - .1 * (1. - smoothstep(0., .02, edge)) * clear;
}`;

/** One level's leaves. A twig's leaves stand in bunches along it, each its own way; what they are is worked out from the twig alone. */
export const leafShader = (lod: number) => { const [rows, across, wide] = LEAVES.lods[lod], GROUP = 256, { room, shift } = LEAVES; return FRAME + HASH + WIND + TWIG + BLOSSOM_WGSL + outlineTable(rows) + /* wgsl */ `
struct Seen { n: u32, a: u32, b: u32, c: u32, at: array<Twig> };
@group(0) @binding(1) var<storage, read> near: Seen;
@group(0) @binding(2) var<storage, read> twigs: array<u32>;
@group(0) @binding(3) var<storage, read> list: array<u32>;
@group(0) @binding(4) var<storage, read> counts: array<u32>;
struct V { @builtin(position) pos: vec4f, @location(0) n: vec3f, @location(1) col: vec4f, @location(2) at: vec2f, @location(3) @interpolate(flat) id: u32, @location(4) on: vec2f, @location(5) @interpolate(flat) sort: u32, @location(6) went: vec2f, @location(7) snow: f32 };
const NONE = V(vec4f(0., 0., 0., 1.), vec3f(0., 1., 0.), vec4f(0.), vec2f(0.), 0u, vec2f(0.), 0u, vec2f(0.), 0.);
const SNOW = vec3f(.8, .86, .95);
${WENT}
fn shiver(t: f32, own: vec2f) -> vec3f { let shake = t * (6.5 + 3. * own.y) + own.x * 40.; return sin(shake) * vec3f(1., .4, 0.) + sin(shake * 1.31) * vec3f(0., .6, 1.); }
const BUNCHES = ${BUNCHES}u; const NEEDLES = 8u; const SPRAY = 2.2;${lod > 1 ? '' : ` const WHOLE = array<f32, ${WHOLE.length}>(${WHOLE.join(', ')});`}
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  let per = ${rows * across + 1}u; let which = ii * ${GROUP}u + vi / per; if (which >= min(counts[${lod}], ${room}u)) { return NONE; } let entry = list[${lod * room}u + which]; let me = near.at[entry >> ${shift}u]; let k = entry & ${(1 << shift) - 1}u; let v = vi % per; let tip = v == per - 1u;
  let sort = me.sort & 255u; let kind = SORT[sort]; let stem = octed(unpack2x16snorm(me.stem)); let face = octed(unpack2x16snorm(me.face)); let right = cross(stem, face); let crown = octed(unpack2x16snorm(me.crown)); let paint = unpack4x8unorm(me.paint); let look = unpack2x16float(me.look);
  // its bunch: how far along the twig, how far out to the side, how far before or behind
  let b = k % BUNCHES; let bh = dice(vec3u(me.seed, b, 11u)); let h = dice(vec3u(me.seed, k, 5u)); let h2 = dice(vec3u(k, me.seed, 23u)); let along = .1 + .9 * (f32(b) + .25 + .5 * bh.x) / f32(BUNCHES); let half_ = select(mix(.5, .3, (along - .45) / .55), mix(.2, .5, along / .45), along < .45); let s = select(-1., 1., (b & 1u) == 0u);
  let comb = palm(sort); /* its leaves stand on the stalk itself */ let out = s * half_ * (.18 + .82 * bh.y) * stands(sort); let deep = ((bh.z - .5) * .5 + (h2.w - .5) * .16) * stands(sort); let down = vec3f(0., -1., 0.) - face * .35; let bunch = me.at + (stem * along + right * out + face * deep + down * me.bow * along * along) * me.size;
  // and itself in it: they fan out, and lie as the light would have them
  let fan = (f32(k / BUNCHES) - 3.2 + (h.x - .5) * 1.1) * select(select(.66, .3, fir(sort) || stands(sort) < .5), .07, comb); let ahead = normalize(stem * .62 + right * s * select(.35 + .6 * bh.w, .95, comb)); let aside = cross(face, ahead); let dir = normalize(ahead * cos(fan) + aside * sin(fan) + face * select((h.y - .42) * .8, .16 + .14 * h.y, comb) + vec3f(0., -.22, 0.)); let lay = normalize(face + (vec3f(h.z, h.w, h2.x) - .5) * select(select(1.25, .8, fir(sort)), .5, sort == ${LADEN}u || comb)); let S = normalize(cross(dir, lay)); var N = cross(S, dir);
  var L = kind.x * me.size * mix(.68, 1.22, h2.y) * look.y * clamp(me.many - f32(k), 0., 1.); let row = v / ${across}u; let t = select(f32(row) / ${rows}., 1., tip); let side = select(f32(v % ${across}u) / ${across - 1}. * 2. - 1., 0., tip);
${lod > 1 ? '' : '  if (sort != NEEDLES) { L *= WHOLE[sort]; }\n'}  L *= smoothstep(.35, .95, distance(bunch, F.eye.xyz)); // none fills the lens
  let w = select(max(L * kind.y * ${wide} * ${lod > 1 ? '' : 'select('}OUTLINE[sort * ${rows + 1}u + select(row, ${rows}u, tip)]${lod > 1 ? '' : ', select(1., SPRAY, fir(sort)), sort != NEEDLES)'}, step(1e-3, L) * distance(bunch, F.eye.xyz) / F.eye.w), 0., tip); /* a needle is a point wide at least */ let curl = (.2 + .35 * h2.z) * select(1., .5, fir(sort)); let wind = windAt(me.at.xz); let loose = (wind.z * .05 + .006) * t * L * 2.;
  let P = bunch + dir * L * (.06 + t) + N * L * (-curl * t * t + abs(side) * kind.w * .5 * w / max(L, 1e-4)) + S * side * w * .5 + shiver(F.how.z, vec2f(h.x, h2.w)) * loose; let before = P - me.at + me.was + (shiver(F.was.x, vec2f(h.x, h2.w)) - shiver(F.how.z, vec2f(h.x, h2.w))) * loose;
  N = normalize(N + dir * curl * 1.4 * t - S * side * kind.w * .8); N = select(N, -N, dot(N, P - F.eye.xyz) > 0.);
  let tone = paint.rgb; var c = tone * tone * (1. + vec3f(.2, .02, -.2) * look.x) * (1. + vec3f(.36, .07, -.3) * (h.w - .5) * 1.3) * mix(.74, 1.26, h2.x) * me.value; c = blossom(c, select(look.x, me.value * 3., F.wine.w > 2.), F.wine.w) * F.wine.xyz; c *= mix(1.16, .97, abs(side)) * mix(.92, 1.06, t);
  // rime on a spray as a whole, the more the opener it is above, and seen from over it: the snow itself lies on the bough (growTree.ts pillow), and what sticks out from under that is dark
  let snow = select(0., smoothstep(-.05, .35, N.y) * smoothstep(-.1, .35, face.y) * smoothstep(.34, .6, dice(vec3u(me.seed, 77u, 3u)).x * .26 + paint.w * .66) * .22, sort == ${LADEN}u);${lod > 1 ? ' c = mix(c, SNOW, snow * .75);' : ''}
  let sky = clamp(paint.w * (1. + deep * .7) * mix(.8, 1.08, abs(out) + .3), 0., 1.);
  let pos = F.viewProj * vec4f(P, 1.);
  return V(pos, normalize(mix(crown + vec3f(0., snow * .8, 0.), N, .52 - snow * .3)), vec4f(sqrt(clamp(c, vec3f(0.), vec3f(1.))), f32(me.sort >> 8u) / 255.), vec2f(sky, 1.), 0x80000000u | (entry + 1u), vec2f(side * kind.y * ${lod > 1 ? '.5' : 'select(.5, .5 * SPRAY, fir(sort))'}, t), sort, went(pos, before), snow);
}
struct Told { @location(0) a: vec4f, @location(1) b: vec4f, @location(2) id: u32, @location(3) went: vec2f };
${lod > 1 ? '' : SHAPED}
@fragment fn told(i: V) -> Told {
  var c = i.col;${lod > 1 ? '' : ' let point = max(length(fwidth(i.on)), .0005); if (i.sort != NEEDLES) { let l = shaped(i.sort, i.on, point); if (l == 0.) { discard; } c = vec4f(mix(c.rgb * l, sqrt(SNOW), i.snow * inner), c.a); }'}
  return Told(c, vec4f(oct(normalize(i.n)) * .5 + .5, i.at), i.id, i.went);
}
`; };
