import { GUST_PALE, WIND_DIR } from '../wind.ts';
import { COVER_SIZE } from '../coverMap.ts';
import { BEND_SLOTS } from '../../game/grassBend.ts';
import { WAKE } from '../grassPatch.ts';
import { SMALL } from '../small.ts';

/** Metres between tufts (a phone's lists are as long as its smaller view needs: 16 MB in place of 24), and how many a side the field round the eye holds; two layers of them, the tall and what fills in at its foot, and round both a
 *  field of wider tufts further apart, and round that, but on a phone, the clumps that stand on the hills. */
export const CELL = 0.36, FAR_CELL = 0.9, HILL_CELL = 2.1, SIDE = SMALL ? 96 : 128, LAYERS = SMALL ? 3 : 4, SLOTS = SIDE * SIDE * LAYERS;
/** How far the clumps reach for each metre the wider tufts do. */
export const HILLS = 2.05;
/** Blades a word of bits, words a tuft, blades an instance, the most blades one level of detail draws, the most tufts in sight. */
export const WORDS = 25, GROUP = 256, ROOM = SMALL ? 1 << 16 : 1 << 17, MOST = SMALL ? 8192 : 16384;
/** The levels of detail: rows up the blade, points across a row, and how much wider it is drawn for the area fewer rows leave out. */
export const LODS = [[SMALL ? 4 : 6, 3, 1], [4, 2, 1.04], [3, 2, 1.09], [2, 2, 1.22], [1, 2, 1.18]] as const;
export const trianglesOf = (rows: number, across: number) => (rows - 1) * (across - 1) * 2 + across - 1;
export const TUFTS = 14;
/** A flower's petals let no light through that is worth drawing; what is written for how much does says how far their own is up instead, from 0 to this. No blade says so little. */
export const PETAL = 0.4;
/** Where flowers stand thickest, this share of the blades are one. */
const FLOWERS = 0.17;
const BODIES = BEND_SLOTS + WAKE;

export const FRAME_FLOATS = 16 + 4 + 16 + 4 + 4 + 4 + 4 + BODIES * 4 + 8 + 4 + 16 + 4 + (1 + BODIES + 2) * 4 + 4;
/** Where in it what blew and trod at the last picture begins, that picture's own, and the rest. */
export const CARRIED_WENT = FRAME_FLOATS - 4, WAS = CARRIED_WENT - (1 + BODIES + 2) * 4, PAST = WAS - 20, HERO = PAST - 4, BLAST = HERO - 8, TREAD = BLAST - BODIES * 4;
/** How far a blade may have moved on the screen since the last picture for the filter over time to follow it, points. */
export const FASTEST = 12;
export const FRAME = /* wgsl */ `
struct Frame {
  viewProj: mat4x4f,
  eye: vec4f,                 // w: points a metre covers a metre off
  planes: array<vec4f, 4>,
  how: vec4f,                 // least points across a blade, where the field ends, the wind's time, how strong it blows
  size: vec4f,                // the picture's, where the far field ends, and how far the lens stands off from the player's own eyes, 0 to 1
  grid: vec4i,                // the least cell of the field, what frame it is, whether all of it is drawn
  wine: vec4f,                // what a red moon's night leaves of the leaves' colour, and how far the trees are in blossom (lawLook.ts)
  bodies: array<vec4f, ${BODIES}>,
  blasts: array<vec4f, 2>,    // wind.ts: what blows on the ground drive out
  hero: vec4f,                // where whom the lens looks at stands, and how far it stands off from their own eyes, 0 to 1
  past: mat4x4f,              // the last picture's viewProj
  lens: vec4f,                // what turns its depths into metres, and whether there is one
  was: vec4f,                 // the wind's time and strength then, and who trod there and what blew
  trod: array<vec4f, ${BODIES}>,
  blew: array<vec4f, 2>,
  carried: vec4f,             // how far what moves has carried the trees on it since the last picture (trees/carriedTrees.ts)
};
@group(0) @binding(0) var<uniform> F: Frame;
struct Tuft { at: vec3f, turn: u32, tip: u32, root: u32, scale: f32, high: f32, tilt: vec2f, own: u32, kind: u32, many: f32, lod: u32, grown: u32, wind: u32, was: u32, a: u32, b: u32, c: u32 };
`;
export const HASH = /* wgsl */ `
fn dice(p: vec3u) -> vec4f { var v = vec4u(p, p.x ^ (p.y << 7u)) * 1664525u + 1013904223u; v.x += v.y * v.w; v.y += v.z * v.x; v.z += v.x * v.y; v.w += v.y * v.z; v ^= v >> vec4u(16u); v.x += v.y * v.w; v.y += v.z * v.x; v.z += v.x * v.y; v.w += v.y * v.z; return vec4f(v & vec4u(65535u)) / 65536.; }
`;
/** render/windNode.ts, the same sums. */
export const WIND = /* wgsl */ `
fn windWhen(xz: vec2f, t: f32, strength: f32) -> vec3f {
  let dir = vec2f(${WIND_DIR[0]}, ${WIND_DIR[1]}); let along = dot(xz, dir); let across = dot(xz, vec2f(-dir.y, dir.x));
  let front = sin(along * .21 - t * 1.7 + sin(across * .09 + t * .23) * 1.6); let lull = sin(along * .031 - t * .31 + across * .017); let gust = smoothstep(-.7, 1., front * .7 + lull * .5); let turn = sin(across * .05 + t * .4) * .35;
  return vec3f(dir.x - dir.y * turn, dir.y + dir.x * turn, mix(.25, 1., gust) * strength);
}
fn windAt(xz: vec2f) -> vec3f { return windWhen(xz, F.how.z, F.how.w); }
fn stirred(xz: vec2f, wind: vec3f, blasts: array<vec4f, 2>) -> vec3f {
  var blows = wind;
  for (var i = 0; i < 2; i++) { let blast = blasts[i]; if (blast.w <= 0.) { continue; }
    let off = xz - blast.xy; let r = max(length(off), .05); let k = (r - blast.z) / .8; let back = k + 1.7; let flow = blows.xy * blows.z + off / r * (exp(-k * k) - .45 * exp(-back * back)) * blast.w; let hard = max(length(flow), .001);
    blows = vec3f(flow / hard, hard); }
  return blows;
}
`;

/** Which tufts stand in sight, and how many of each one's blades. */
export const CHOOSE = FRAME + HASH + WIND + /* wgsl */ `
struct Near { n: atomic<u32>, a: u32, b: u32, c: u32, at: array<Tuft> };
@group(0) @binding(1) var<storage, read_write> near: Near;
@group(0) @binding(2) var<storage, read> tufts: array<u32>;
@group(0) @binding(3) var heights: texture_2d<f32>;
@group(0) @binding(4) var shapes: texture_2d<f32>;
@group(0) @binding(5) var tips: texture_2d<f32>;
@group(0) @binding(6) var roots: texture_2d<f32>;
@group(0) @binding(7) var blooms: texture_2d<f32>;
@group(0) @binding(8) var smooth_: sampler;
fn high(c: vec2i) -> f32 { return textureLoad(heights, c & vec2i(${COVER_SIZE - 1}), 0).r; }
fn groundAt(xz: vec2f) -> f32 { let p = xz - .5; let c = vec2i(floor(p)); let f = fract(p); return mix(mix(high(c), high(c + vec2i(1, 0)), f.x), mix(high(c + vec2i(0, 1)), high(c + vec2i(1, 1)), f.x), f.y); }
/** By layer: metres from tuft to tuft, and how much wider one is. */
const APART = array<f32, 4>(${CELL}, ${CELL}, ${FAR_CELL}, ${HILL_CELL}); const WIDER = array<f32, 4>(1., 1., 2.5, 5.);
@compute @workgroup_size(8, 8, ${LAYERS}) fn choose(@builtin(global_invocation_id) g: vec3u) {
  let far = g.z >= 2u; let apart = APART[g.z]; let slot = vec2i(g.xy); let lo = select(F.grid.xy, vec2i(floor(F.eye.xz / apart)) - ${SIDE / 2}, far); let cell = lo + ((slot - lo) % ${SIDE} + ${SIDE}) % ${SIDE}; let d = dice(vec3u(vec2u(cell + 1048576), g.z)); let e = dice(vec3u(vec2u(cell + 2097152), g.z + 7u)); let xz = (vec2f(cell) + .5 + (d.xy - .5) * 1.1) * apart;
  // by how far off it truly is: from high up all of the ground around is in sight at once, and grass so far down is the hill's own
  let y = groundAt(xz); let away = length(vec3f(xz.x, y, xz.y) - F.eye.xyz); let from_ = select(F.how.y, F.size.z, g.z == 3u); let end = select(F.how.y, from_ * select(F.size.z / F.how.y, ${HILLS}, g.z == 3u), far); if (away > end || (far && away < from_ * .68) || (g.z == 1u && away > F.how.y * .55)) { return; }
  let uv = xz / ${COVER_SIZE}.; let shape = textureSampleLevel(shapes, smooth_, uv, 0.); let tip = textureSampleLevel(tips, smooth_, uv, 0.); let root = textureSampleLevel(roots, smooth_, uv, 0.); let bloom = textureSampleLevel(blooms, smooth_, uv, 0.);
  // where the ground is dry or cold whole tufts are missing
  if (shape.w * 1.15 < mix(d.z * .9, d.z, root.w) + .02) { return; } var tall = shape.z * 1.38 * mix(.72, 1.22, e.x); tall = tall / pow(1. + pow(tall / .85, 3.), 1. / 3.); if (g.z == 1u) { tall = min(tall * .45, .1); } if (tall < .025) { return; }
  // which tuft stands here goes by what it grows to: sunk, it is the same one lower
  let grows = tall;
  // and round a lens that stands behind the player: a blade before it is a third of the picture. The short turf under the blades stays, or one looks down on bare ground
  if (g.z != 1u) { tall *= mix(1., smoothstep(.7, 2.2, length(vec3f(xz.x, y + tall * .5, xz.y) - F.eye.xyz)), F.size.w); } if (tall < .03) { return; }
  // the field sinks at its end into the plainer grass beyond
  tall *= 1. - smoothstep(select(.72, .6, far), 1., (away + e.y * 1.5) / end); if (far) { tall *= smoothstep(.68, .92, (away + e.y * 1.5) / from_); } if (tall < .02) { return; }
  var kind = u32(e.z * 3.999); if (grows > .42) { kind = 8u + u32(e.z * 2.999); } else if (grows > .13) { kind = 4u + u32(e.z * 3.999); } if (tip.w > .55 && grows > .2 && e.w < .5) { kind = 11u + u32(e.z * 2.999); }
  let own = bitcast<f32>(tufts[kind * 4u + 2u]); let full = clamp(grows / own, .35, 2.2); let up = full * tall / grows; let wide = clamp(mix(full, 1.25, .55), .8, 1.7) * WIDER[g.z]; let at = vec3f(xz.x, y, xz.y); let reach = .4 * wide + tall;
  for (var i = 0; i < 4; i++) { if (dot(F.planes[i].xyz, at + vec3f(0., tall * .5, 0.)) + F.planes[i].w < -reach) { return; } }
  let dist = max(length(at - F.eye.xyz) - .3, .3); let px = tall * F.eye.w / dist; let count = f32(tufts[kind * 4u + 1u]); let keep = min(1., .0047 * wide * F.eye.w / dist / F.how.x); let many = max(6., count * keep);
  let lod = select(select(select(select(4u, 3u, px > 10.), 2u, px > 34.), 1u, px > 100.), 0u, dist < ${SMALL ? '1.2' : '1.6'}); let n2 = shape.xy * 2. - 1.;
  var pressed = 0u; for (var i = 0; i < ${BODIES}; i++) { let b = F.bodies[i]; if (length(at.xz - b.xz) < 1.5 * max(b.w, 1.) + wide && b.w > 0.) { pressed = 1u; } } let gust = stirred(at.xz, windAt(at.xz), F.blasts); let past = stirred(at.xz, windWhen(at.xz, F.was.x, F.was.y), F.blew);
  let i = atomicAdd(&near.n, 1u); if (i >= ${MOST - 1}u) { return; } near.at[i] = Tuft(at, pack2x16snorm(vec2f(cos(d.w * 6.2831853), sin(d.w * 6.2831853))), pack4x8unorm(vec4f(sqrt(tip.rgb), tip.w)), pack4x8unorm(vec4f(sqrt(root.rgb), e.y)), wide, up, n2 / sqrt(max(1. - dot(n2, n2), .05)), (g.z * ${SIDE}u + g.y) * ${SIDE}u + g.x, kind | (pressed << 8u), many, lod, pack2x16float(vec2f(tall, d.z)), pack2x16float(gust.xy * gust.z), pack2x16float(past.xy * past.z), pack4x8unorm(vec4f(sqrt(bloom.rgb), bloom.w)), 0u, 0u);
}
`;

/** How far a point went on the screen by itself since the last picture, the eye held still: finest near nothing. */
export const WENT = /* wgsl */ `
fn went(pos: vec4f, before: vec3f) -> vec2f { let b = F.viewProj * vec4f(before, 1.); if (pos.w < .05 || b.w < .05) { return vec2f(128. / 255.); } let m = (pos.xy / pos.w - b.xy / b.w) * F.size.xy * .5 / ${FASTEST}.; return (sign(m) * sqrt(min(abs(m), vec2f(1.))) * 127. + 128.) / 255.; }
`;
export const BLADES = /* wgsl */ `
struct Now { n: u32, a: u32, b: u32, c: u32, at: array<Tuft> };
`;
/** What is drawn piece by piece: tufts of blades, twigs of leaves. `words` of bits each holds, `most` of them in sight, `room` pieces a level of detail,
 *  `shift` bits for which piece of its bunch one is. */
export interface Kind { words: number; most: number; room: number; slots: number; shift: number; lods: readonly (readonly [number, number, number])[];
  /** WGSL, `spots(g, k) -> array<vec3f, 2>`: two points of piece `k` of the `g`th bunch in sight, nearly enough, from `near` and the kind's `table`; `Near` is what a bunch is. */
  spots: string }
export const GRASS: Kind = { words: WORDS, most: MOST, room: ROOM, slots: SLOTS, shift: 10, lods: LODS, spots: /* wgsl */ `
struct Near { n: u32, a: u32, b: u32, c: u32, at: array<Tuft> };
fn spots(g: u32, k: u32) -> array<vec3f, 2> {
  let me = near.at[g]; let o = ${TUFTS * 4}u + (table[(me.kind & 255u) * 4u] + k) * 7u; let rt = unpack2x16snorm(table[o]); let h = unpack2x16float(table[o + 1u]).x * me.high; let f = unpack4x8unorm(table[o + 2u]); let cs = unpack2x16snorm(me.turn); let az = f.x * 6.2584;
  let ha = vec2f(cos(az), -sin(az)) * f.z * 2. * h; let H = vec2f(ha.x * cs.x + ha.y * cs.y, ha.y * cs.x - ha.x * cs.y) + unpack2x16float(me.wind) * .5 * h; let foot = vec2f(rt.x * cs.x + rt.y * cs.y, rt.y * cs.x - rt.x * cs.y) * me.scale; let at = me.at + vec3f(foot.x, -dot(foot, me.tilt), foot.y);
  return array<vec3f, 2>(at + vec3f(H.x, h * (1. - f.w), H.y) * .92, at + vec3f(H.x * .31, h * (.5 - f.w * .11), H.y * .31));
}
` };
/** Of those, the pieces that could be seen in the last few pictures, and an eighth of the rest in turn, to find what has come into sight. */
export const expandShader = ({ words: WORDS, most: MOST, room: ROOM, shift, lods: LODS, spots }: Kind) => FRAME + spots + /* wgsl */ `
@group(0) @binding(1) var<storage, read_write> near: Near;
@group(0) @binding(2) var<storage, read_write> bitsNow: array<atomic<u32>>;
@group(0) @binding(3) var<storage, read> bitsPast: array<u32>;
@group(0) @binding(4) var<storage, read_write> last: array<u32>;
@group(0) @binding(5) var<storage, read_write> list: array<u32>;
@group(0) @binding(6) var<storage, read_write> counts: array<atomic<u32>, ${LODS.length}>;
@group(0) @binding(7) var<storage, read_write> args: array<u32>;
@group(0) @binding(8) var<storage, read> table: array<u32>;
@group(0) @binding(9) var<storage, read_write> go: array<u32>;
@group(1) @binding(0) var before: texture_depth_2d;
/** Whether the last picture had nothing much nearer before a point. */
fn open(p: vec3f) -> bool {
  let c = F.past * vec4f(p, 1.); let at = c.xy / c.w * vec2f(.5, -.5) + .5; if (c.w < .1 || any(at < vec2f(0.)) || any(at >= vec2f(1.))) { return true; }
  let front = F.lens.y / (textureLoad(before, vec2u(at * vec2f(textureDimensions(before))), 0) + F.lens.x); return c.w < front + .07 + front * .012;
}
const TRIS = array<u32, ${LODS.length}>(${LODS.map(([r, a]) => `${trianglesOf(r, a)}u`).join(', ')});
/** Every card takes its threads by the thirty-two at least: a word of bits to each of 64, and the notes at the end the same way. */
@compute @workgroup_size(1) fn count() { let n = min(near.n, ${MOST - 1}u); go[0] = (n * ${WORDS}u + 63u) / 64u; go[1] = 1u; go[2] = 1u; go[4] = max((n + 63u) / 64u, 1u); go[5] = 1u; go[6] = 1u; for (var i = 0; i < ${LODS.length}; i++) { atomicStore(&counts[i], 0u); } }
@compute @workgroup_size(64) fn expand(@builtin(global_invocation_id) id: vec3u) {
  let g = id.x / ${WORDS}u; let w = id.x % ${WORDS}u; if (g >= min(near.n, ${MOST - 1}u)) { return; } let me = near.at[g]; let k = me.own * ${WORDS}u + w; let first = w * 32u; let most = u32(ceil(me.many)); if (first >= most) { return; } let frame = u32(F.grid.z);
  var mask = select((1u << ((most - first) & 31u)) - 1u, 0xffffffffu, most - first >= 32u); let known = frame - last[me.own] < 16u;
  if (known && F.grid.w == 0) {
    // of those in turn only the ones with nothing before them: most hide behind others and would be drawn for nothing
    let shown = mask & (atomicLoad(&bitsNow[k]) | bitsPast[k]); var turn = mask & ~shown & (0x01010101u << ((frame + me.own + w * 3u) & 7u)); mask = shown;
    for (; turn != 0u; turn &= turn - 1u) { let bit = firstTrailingBit(turn); if (F.lens.z == 0.) { mask |= 1u << bit; continue; } let s = spots(g, first + bit); if (open(s[0]) || open(s[1])) { mask |= 1u << bit; } }
  }
  let n = countOneBits(mask); if (n == 0u) { return; } var at = atomicAdd(&counts[me.lod], n); let lane = me.lod * ${ROOM}u;
  for (; mask != 0u; mask &= mask - 1u) { if (at < ${ROOM}u) { list[lane + at] = (g << ${shift}u) | (first + firstTrailingBit(mask)); } at++; }
}
@compute @workgroup_size(64) fn finish(@builtin(global_invocation_id) id: vec3u) {
  if (id.x < min(near.n, ${MOST - 1}u)) { last[near.at[id.x].own] = u32(F.grid.z); } if (id.x != 0u) { return; }
  for (var i = 0u; i < ${LODS.length}u; i++) { let n = min(atomicLoad(&counts[i]), ${ROOM}u); let o = i * 5u; args[o] = ${GROUP}u * TRIS[i] * 3u; args[o + 1u] = (n + ${GROUP - 1}u) / ${GROUP}u; args[o + 2u] = 0u; args[o + 3u] = 0u; args[o + 4u] = 0u; }
}
`;

/** What the last picture showed of either kind: one point in eight, the others in the seven pictures after. What stood behind a hill or a wall was not seen. */
export const markShader = (a: Kind, b: Kind) => FRAME + BLADES + /* wgsl */ `
@group(0) @binding(1) var<storage, read> near0: Now;
@group(0) @binding(2) var<storage, read_write> bits0: array<atomic<u32>>;
@group(0) @binding(3) var<storage, read> near1: Now;
@group(0) @binding(4) var<storage, read_write> bits1: array<atomic<u32>>;
@group(1) @binding(0) var ids: texture_2d<u32>;
@group(1) @binding(1) var ours: texture_depth_2d;
@group(1) @binding(2) var worlds: texture_depth_2d;
/** From this level on a leaf is a point or two, which one point in eight misses, and a crown thinned out: seeing one shows the three beside it too. */
const SMALL = 2u;
const TURNS = array<vec2u, 8>(vec2u(0u, 0u), vec2u(2u, 1u), vec2u(1u, 1u), vec2u(3u, 0u), vec2u(1u, 0u), vec2u(3u, 1u), vec2u(0u, 1u), vec2u(2u, 0u));
@compute @workgroup_size(8, 8) fn mark(@builtin(global_invocation_id) g: vec3u) {
  let at = g.xy * vec2u(4u, 2u) + TURNS[(u32(F.grid.z) + g.y * 3u) & 7u]; let size = textureDimensions(ids); if (at.x >= size.x || at.y >= size.y) { return; } let told = textureLoad(ids, at, 0).r; if (told == 0u) { return; }
  if (all(textureDimensions(worlds) == size) && textureLoad(worlds, at, 0) < textureLoad(ours, at, 0) - 1e-6) { return; }
  let i = (told & 0x7fffffffu) - 1u;
  if ((told >> 31u) == 0u) { let k = i & ${(1 << a.shift) - 1}u; let w = near0.at[i >> ${a.shift}u].own * ${a.words}u + (k >> 5u); let bit = 1u << (k & 31u); if ((atomicLoad(&bits0[w]) & bit) != bit) { atomicOr(&bits0[w], bit); } }
  else { let k = i & ${(1 << b.shift) - 1}u; let me = near1.at[i >> ${b.shift}u]; let w = me.own * ${b.words}u + (k >> 5u); let bit = select(1u << (k & 31u), 15u << (k & 28u), me.lod >= SMALL); if ((atomicLoad(&bits1[w]) & bit) != bit) { atomicOr(&bits1[w], bit); } }
}
`;

const rowsOf = (rows: number) => Array.from({ length: rows + 1 }, (_, i) => i / rows).map((t) => `vec4f(${[t ** 1.7, t ** 3.2, 1.7 * Math.max(t, 0.001) ** 0.7, 3.2 * Math.max(t, 0.001) ** 2.2].map((v) => v.toFixed(5)).join(', ')})`).join(', ');
/** One level's blades, each as it grew in its tuft: bent, twisted, folded near the eye. What is known of each point is kept for the light (swardMaterial.ts). */
export const drawShader = (lod: number) => { const [rows, across, wide] = LODS[lod], florets = rows > 1, bunch = rows === 1; return FRAME + BLADES + /* wgsl */ `
@group(0) @binding(1) var<storage, read> near: Now;
@group(0) @binding(2) var<storage, read> tufts: array<u32>;
@group(0) @binding(3) var<storage, read> list: array<u32>;
@group(0) @binding(4) var<storage, read> counts: array<u32>;
const ROW = array<vec4f, ${rows + 1}>(${rowsOf(rows)});
struct V { @builtin(position) pos: vec4f, @location(0) n: vec3f, @location(1) col: vec4f, @location(2) at: vec2f, @location(3) @interpolate(flat) id: u32, @location(4) went: vec2f${florets || bunch ? ', @location(5) floret: vec3f' : ''} };
fn colour(c: u32) -> vec3f { let q = unpack4x8unorm(c).rgb; return q * q; }
const NONE = V(vec4f(0., 0., 0., 1.), vec3f(0., 1., 0.), vec4f(0.), vec2f(0.), 0u, vec2f(0.)${florets || bunch ? ', vec3f(0.)' : ''});
${WENT}
/** How far whoever walks through it pushes a blade aside. */
fn trodden(p: vec3f, foot: f32, by: array<vec4f, ${BODIES}>) -> vec2f { var push = vec2f(0.); for (var i = 0; i < ${BODIES}; i++) { let b = by[i]; let off = p.xz - b.xz; let far = length(off); let q = clamp(1. - far / (1.15 * max(b.w, 1.)), 0., 1.) * (1. - smoothstep(1.6, 3., abs(b.y - foot))) * min(b.w, 1.); push += off / max(far, .05) * q * q * 2.4; } return push; }
/** The short waves that run in a gust. */
fn paws(xz: vec2f, t: f32) -> f32 { let d = vec2f(${WIND_DIR[0]}, ${WIND_DIR[1]}); return .2 + .8 * smoothstep(-.2, .95, sin(dot(xz, d) * .78 - t * 6.3 + sin(dot(xz, vec2f(-d.y, d.x)) * .24 + t * .5) * 1.9)); }
/** How far the light of the flowers is up at a place by night, 0 to 1: render/petalLight.ts, and more round whom the lens looks at and where a blade is pushed. */
fn shines(xz: vec2f, t: f32, gust: f32, pushed: f32) -> f32 { let swell = sin(xz.x * .047 + xz.y * .071 - t * .42 + sin(xz.y * .029 + t * .13) * 2.) * .5 + .5; let near = distance(xz, F.hero.xz) / 3.4; return min(.3 + swell * .25 + gust * .4 + exp(-near * near) * .4 + min(pushed, 1.) * .5, 1.); }
/** The wind lays a blade over, and it flutters across that. */
fn blown(wind: vec2f, time: f32, own: f32, xz: vec2f) -> vec2f { return wind * .56 + vec2f(-wind.y, wind.x) * sin(time * 5.5 + own * 31. - dot(xz, vec2f(${WIND_DIR[0]}, ${WIND_DIR[1]})) * .5) * .12; }
/** It bends as a blade does, in an arc that keeps its length: how far a point goes that stands so far up it, and the angle there. */
fn bent(push: vec2f, up: f32, t: f32) -> vec4f { let force = length(push); let dir = push / max(force, 1e-4); let a = clamp(force * 2. * min(t, 1.), .001, 1.9); let arc = up * vec2f(1. - cos(a), sin(a)) / a; return vec4f(dir.x * arc.x, arc.y - up, dir.y * arc.x, a); }
/** The tuft's own colours were taken from a meadow in June; the land says what colour grass is here. Dry grass is straw from its tip to its foot: only how light and dark each blade is comes from June, or its green hearts would turn blue. */
const LIGHT = vec3f(.3, .6, .1); const JUNE = vec3f(.25, .43, .047);
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  let per = ${rows * across + 1}u; let which = ii * ${GROUP}u + vi / per; if (which >= min(counts[${lod}], ${ROOM}u)) { return NONE; } let entry = list[${lod * ROOM}u + which]; let me = near.at[entry >> 10u]; let k = entry & 1023u; let v = vi % per; let tip = v == per - 1u;
  let head = (me.kind & 255u) * 4u; let count = f32(tufts[head + 1u]); let o = ${TUFTS * 4}u + (tufts[head] + k) * 7u;
  let rt = unpack2x16snorm(tufts[o]); let hw = unpack2x16float(tufts[o + 1u]); let f = unpack4x8unorm(tufts[o + 2u]); let g = unpack4x8unorm(tufts[o + 3u]);
  var h = hw.x * me.high; let az = f.x * 6.2584; let tw = f.y * 6.2584; let cs = unpack2x16snorm(me.turn); var lean = f.z * 2.; var droop = f.w; let fold = ${across === 3 ? 'g.x' : '0.'}; let taper = g.y * 4.;
  // so many of the blades are flowers: a bare stalk that stands straighter and higher than the grass, and a spike of colour on it
  let bloom = unpack4x8unorm(me.a); let lot = fract(g.z * 61.7 + f32(me.own & 1023u) * .3819); let blooms = lot < bloom.w * ${FLOWERS};
  if (blooms) { h *= 1.3 + .3 * lot; lean *= .32; droop *= .2; }
  let row = v / ${across}u; let t = select(f32(row) / ${rows}., 1., tip); let ha = vec2f(cos(az), -sin(az)); let sa = vec2f(-sin(az + tw), -cos(az + tw)); let H = vec3f(ha.x * cs.x + ha.y * cs.y, 0., ha.y * cs.x - ha.x * cs.y); let S = vec3f(sa.x * cs.x + sa.y * cs.y, 0., sa.y * cs.x - sa.x * cs.y); let q = ROW[select(row, ${rows}u, tip)];
  let x = lean * h * q.x; let y = h * (t - droop * q.y); let T = normalize(H * lean * h * q.z + vec3f(0., h * (1. - droop * q.w), 0.)); var N = normalize(cross(S, T)); let left = clamp(me.many - f32(k), 0., 1.);
  let foot = vec2f(rt.x * cs.x + rt.y * cs.y, rt.y * cs.x - rt.x * cs.y) * me.scale;
  let off_ = distance(me.at + vec3f(foot.x, y, foot.y) + H * x, F.eye.xyz); var w = smoothstep(.35, .75, off_) * max(select(.75, 0., tip) * off_ / F.eye.w, hw.y * ${wide} * me.scale * ${rows === 1 ? 'select(1., 0., tip)' : 'min(1., .55 + 2.2 * t) * (1. - pow(t, taper))'} * min(count / max(me.many, 1.), 9.)) * left;
  let spike = ${rows === 1 ? 'select(1., 0., tip)' : 'smoothstep(.32, .5, t) * (1. - .85 * smoothstep(.55, 1., t)) * select(.8, 1.2, (row & 1u) == 1u)'};
  if (blooms) { w = smoothstep(.35, .75, off_) * max(select(.9, 0., tip) * off_ / F.eye.w, (.004 + .042 * spike) * clamp(h / .9, .5, 1.4) * min(count / max(me.many, 1.), 3.) * me.scale) * left; }
  let side = select(f32(v % ${across}u) / ${across - 1}. * 2. - 1., 0., tip);
  var P = me.at + vec3f(foot.x, -dot(foot, me.tilt) - .012, foot.y) + H * x + vec3f(0., y, 0.) + S * side * w * .5 + N * w * fold * select(-.35, .5, side != 0.);
  // the wind lays it over, and so does whoever walks through it
  let own = g.z; var push = blown(unpack2x16float(me.wind), F.how.z, own, me.at.xz); var past = blown(unpack2x16float(me.was), F.was.x, own, me.at.xz);
  if ((me.kind >> 8u) != 0u) { let stiff = mix(.22, 1., smoothstep(.07, .3, unpack2x16float(me.grown).x)); push += trodden(P, me.at.y, F.bodies) * stiff; past += trodden(P, me.at.y, F.trod) * stiff; } // short turf only leans from a foot
  let up = max(y, 0.); let over = bent(push, up, t); let dir = push / max(length(push), 1e-4); let a = over.w; let before = P + bent(past, up, t).xyz; P += over.xyz;
  let nd = dot(N.xz, dir); let flat = N.xz - dir * nd; let nt = vec2f(nd * cos(a) + N.y * sin(a), N.y * cos(a) - nd * sin(a)); N = vec3f(flat + dir * nt.x, nt.y).xzy;
  var c = mix(mix(colour(tufts[o + 4u]), colour(tufts[o + 5u]), clamp(t / .4, 0., 1.)), colour(tufts[o + 6u]), clamp((t - .4) / .6, 0., 1.));
  let grown = unpack2x16float(me.grown); let whole = grown.x; let stray = grown.y; let high = clamp((P.y - me.at.y) / max(whole, .05), 0., 1.2); let ground = unpack4x8unorm(me.tip); let here = ground.rgb * ground.rgb * vec3f(1.22, 1.14, .98);
  let june = dot(c, LIGHT) / dot(JUNE, LIGHT);
  c *= mix(here / JUNE, vec3f(1.), max(smoothstep(.72, .95, c.r / max(c.g, .001)), select(0., .75, (me.kind & 255u) > 10u))); c = mix(c, here * vec3f(1.05, .97, .84) * june, .9 * smoothstep(.3, .8, ground.w)); c = mix(c, here * .72, .6 * (1. - smoothstep(.1, .34, whole))); c = mix(c, here * .95, select(0., .62, me.scale > 1.9)); /* afar it is the hill's own colour */
  let grey = dot(c, vec3f(.3, .6, .1)); c = mix(vec3f(grey), c, 1. + .15 * stray) * mix(.8, 1.2, own) * vec3f(1. + .16 * (stray - .4), 1., 1. - .2 * (stray - .4));
  let gust = smoothstep(${GUST_PALE}, 1., (length(unpack2x16float(me.wind)) / max(F.how.w, .05) - .25) / .75) * paws(me.at.xz, F.how.z) * t; c *= mix(vec3f(1. - .07 * t), vec3f(1.55, 1.5, 1.7), gust); // where a gust lays it over it shows its pale back (windNode.ts paleAt)
  var sap = 1. - .12 * ground.w; // what comes through it from behind: a petal passes less than a blade, and none of its yellow; straw lets nearly as much through as a green one
  if (blooms) { c = mix(c, mix(bloom.rgb * bloom.rgb * mix(.72, 1.12, fract(lot * 97.)), vec3f(.92, .9, .95), .24 * smoothstep(.55, 1., t)), ${rows === 1 ? '.85' : 'smoothstep(.3, .44, t)'}); sap = ${PETAL} * shines(me.at.xz, F.how.z, gust, length(push - blown(unpack2x16float(me.wind), F.how.z, own, me.at.xz))); }
  let pos = F.viewProj * vec4f(P, 1.);
  return V(pos, normalize(N - S * side * fold * .9), vec4f(sqrt(clamp(c, vec3f(0.), vec3f(1.))), sap), vec2f(high / 1.2, clamp(whole / 1.6 * (1. - .7 * smoothstep(.8, 1., ground.w)), 0., 1.)), entry + 1u, went(pos, before)${florets ? `, vec3f(side, t * ${[24, 24, 15, 11][lod]}. * clamp(h, .5, 1.3), select(0., 1., blooms))` : bunch ? ', vec3f(side, t, select(0., 1., blooms))' : ''});
}
struct Told { @location(0) a: vec4f, @location(1) b: vec4f, @location(2) id: u32, @location(3) went: vec2f };
fn oct(n: vec3f) -> vec2f { let p = n.xy / (abs(n.x) + abs(n.y) + abs(n.z)); return select(p, (1. - abs(p.yx)) * select(vec2f(-1.), vec2f(1.), p >= vec2f(0.)), n.z < 0.); }
@fragment fn told(i: V) -> Told { var c = i.col;
  ${florets ? `// a spike is florets in rings up its stalk, green between them, each hanging a little and no spike's rings beside its neighbour's: in one line they were a woven cloth
  if (i.floret.z > .5) {
    let ring = i.floret.y + fract(f32(i.id & 63u) * .618) + abs(i.floret.x) * .34 + select(0., .5, i.floret.x > 0.); let f = abs(fract(ring) * 2. - 1.); let own = fract(sin(floor(ring) * 12.99 + f32(i.id & 63u) + select(0., 3., i.floret.x > 0.)) * 437.5); let gap = abs(i.floret.x) > 1.08 - .8 * f * f;
    ${lod === 0 ? 'if (gap && i.floret.y > 6.) { discard; }' : ''}
    c = vec4f(mix(c.rgb * mix(1.06, .72, f * f) * mix(.86, 1.12, own), vec3f(.36, .52, .24), select(0., .85, gap)), c.a);
  }` : ''}
  ${bunch ? `// afar one blade stands for several, and a spike as wide as that would be a shard: it is a bunch of three, each to a height of its own, in the leaves they stand in
  if (i.floret.z > .5) {
    let nth = min(floor((i.floret.x + 1.) * 1.5), 2.); let mid = (nth + .5) / 1.5 - 1.; let own = fract(sin(nth * 78.23 + f32(i.id & 1023u) * 3.17) * 437.5); let up = i.floret.y / ((1.02 - abs(mid)) * mix(.72, 1., own));
    let on = smoothstep(0., .3, 1.05 * sqrt(max(1. - up, 0.)) * smoothstep(.02, .22, up) - abs(i.floret.x - mid) * 2.);
    c = vec4f(mix(mix(vec3f(.36, .52, .24) * mix(.7, 1.1, i.floret.y), c.rgb, .3), c.rgb * mix(.8, 1.1, own), on), c.a); // so far off some of the colour of each lies on its neighbours
  }` : ''}
  return Told(c, vec4f(oct(normalize(i.n)) * .5 + .5, i.at), i.id, i.went); }
`; };
