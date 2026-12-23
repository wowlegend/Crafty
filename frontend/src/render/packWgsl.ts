// packWgsl.ts: the graphics chip packs a picture for itself, sixteen texels at a time into 128 bits (render/packPictures.ts).
// A block becomes two colours and how far each texel lies between them: ASTC 4x4 where the chip reads that (phones, tablets, Apple),
// BC7's sixth mode elsewhere. About 40 dB from the picture it was, where a picture packed beforehand small enough to send is 29.

/** One mip step: four texels' mean, a colour's taken in the light it stands for. */
export const HALVE_WGSL = /* wgsl */`
@group(0) @binding(0) var plain: texture_2d<f32>;
@group(0) @binding(1) var to: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(2) var<uniform> colour: vec4u;

fn light(c: vec3f) -> vec3f { return select(pow((c + 0.055) / 1.055, vec3f(2.4)), c / 12.92, c <= vec3f(0.04045)); }
fn code(c: vec3f) -> vec3f { return select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308)); }

@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(to))) { return; }
  let last = textureDimensions(plain) - 1u;
  var sum = vec4f(0.0);
  for (var i = 0u; i < 4u; i++) {
    let c = textureLoad(plain, min(id.xy * 2u + vec2u(i & 1u, i >> 1u), last), 0);
    sum += select(c, vec4f(light(c.rgb), c.a), colour.x == 1u);
  }
  sum *= 0.25;
  textureStore(to, id.xy, select(sum, vec4f(code(sum.rgb), sum.a), colour.x == 1u));
}`;

export const packWgsl = (astc: boolean) => /* wgsl */`
@group(0) @binding(0) var plain: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> blocks: array<vec4u>;
@group(0) @binding(2) var<uniform> job: vec4u; // the block it begins at

var<private> px: array<vec4f, 16>;
var<private> at: array<u32, 16>;
var<private> bits: array<u32, 5>;
var<private> cut: bool;    // some of it is see-through
var<private> steps: f32;   // how many a texel can lie at between the two, less one

fn put(spot: u32, n: u32, v: u32) {
  let w = spot >> 5u;
  let s = spot & 31u;
  bits[w] |= v << s;
  if (s + n > 32u) { bits[w + 1u] |= v >> (32u - s); }
}

/** How far of 64 step i lies. */
fn weight(i: u32) -> f32 {
${astc ? `  let w = select((i << 3u) | i, i * 21u, cut);
  return f32(select(w, w + 1u, w > 32u));` : '  return f32((i * 64u + 7u) / 15u);'}
}

/** The two ends as the block can hold them. */
fn held(e: vec4f) -> vec4f {
${astc ? '  return clamp(round(e), vec4f(0.0), vec4f(255.0));' : `  // Seven bits a channel and one they share.
  let odd = clamp(round((e - 1.0) * 0.5), vec4f(0.0), vec4f(127.0)) * 2.0 + 1.0;
  let even = clamp(round(e * 0.5), vec4f(0.0), vec4f(127.0)) * 2.0;
  return select(even, odd, !cut || dot(odd - e, odd - e) < dot(even - e, even - e));`}
}

struct Ends { a: vec4f, b: vec4f }

/** Lay every texel at its nearest step; how far off they are in all. */
fn lay(e: Ends) -> f32 {
  let d = e.b - e.a;
  let long = max(dot(d, d), 1e-6);
  var off = 0.0;
  for (var i = 0u; i < 16u; i++) {
    at[i] = u32(clamp(round(dot(px[i] - e.a, d) / long * steps), 0.0, steps));
    let miss = px[i] - floor(mix(e.a, e.b, weight(at[i]) / 64.0) + 0.5);
    off += dot(miss, miss);
  }
  return off;
}

/** The two ends that suit the steps the texels lie at best. */
fn suit(e: Ends) -> Ends {
  var aa = 0.0; var ab = 0.0; var bb = 0.0;
  var ax = vec4f(0.0); var bx = vec4f(0.0);
  for (var i = 0u; i < 16u; i++) {
    let w = weight(at[i]) / 64.0;
    aa += (1.0 - w) * (1.0 - w); ab += (1.0 - w) * w; bb += w * w;
    ax += (1.0 - w) * px[i]; bx += w * px[i];
  }
  let det = aa * bb - ab * ab;
  if (abs(det) < 1e-4) { return e; }
  return Ends(held((ax * bb - bx * ab) / det), held((bx * aa - ax * ab) / det));
}

@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(plain);
  let wide = (size.x + 3u) / 4u;
  if (id.x >= wide || id.y >= (size.y + 3u) / 4u) { return; }
  var mean = vec4f(0.0);
  var least = 255.0;
  for (var i = 0u; i < 16u; i++) {
    px[i] = round(textureLoad(plain, min(id.xy * 4u + vec2u(i & 3u, i >> 2u), size - 1u), 0) * 255.0);
    mean += px[i] / 16.0;
    least = min(least, px[i].a);
  }
  cut = least < 255.0;
  steps = ${astc ? 'select(7.0, 3.0, cut)' : '15.0'};

  // The line the texels lie along.
  var m = mat4x4f();
  for (var i = 0u; i < 16u; i++) { let d = px[i] - mean; m += mat4x4f(d * d.x, d * d.y, d * d.z, d * d.w); }
  let own = vec4f(m[0][0], m[1][1], m[2][2], m[3][3]);
  let most = max(max(own.x, own.y), max(own.z, own.w));
  var line = select(select(select(m[3], m[2], own.z == most), m[1], own.y == most), m[0], own.x == most);
  for (var i = 0u; i < 6u; i++) { line = m * (line / max(length(line), 1e-6)); }
  line /= max(length(line), 1e-6);
  var lo = 0.0; var hi = 0.0;
  for (var i = 0u; i < 16u; i++) { let t = dot(px[i] - mean, line); lo = min(lo, t); hi = max(hi, t); }

  var e = Ends(held(mean + line * lo), held(mean + line * hi));
  var best = e;
  var off = lay(e);
  for (var i = 0u; i < 3u && off > 0.0; i++) {
    e = suit(e);
    let now = lay(e);
    if (now < off) { off = now; best = e; }
  }
  lay(best);
  let n = u32(steps);
${astc ? `
  // A decoder takes the darker end first; the other way round means another kind of block.
  let turn = dot(best.b.rgb, vec3f(1.0)) < dot(best.a.rgb, vec3f(1.0));
  let a = vec4u(select(best.a, best.b, turn));
  let b = vec4u(select(best.b, best.a, turn));
  bits[0] = select(0x53u, 0x42u, cut) | (select(8u, 12u, cut) << 13u);
  for (var c = 0u; c < select(3u, 4u, cut); c++) { put(17u + c * 16u, 8u, a[c]); put(25u + c * 16u, 8u, b[c]); }
  let own_bits = select(3u, 2u, cut);
  for (var i = 0u; i < 16u; i++) {
    let v = select(at[i], n - at[i], turn);
    for (var k = 0u; k < own_bits; k++) { put(127u - i * own_bits - k, 1u, (v >> k) & 1u); } // from the far end, back to front
  }` : `
  let turn = at[0] > 7u; // the first texel's step has its top bit left out
  let a = vec4u(select(best.a, best.b, turn));
  let b = vec4u(select(best.b, best.a, turn));
  bits[0] = 0x40u;
  for (var c = 0u; c < 4u; c++) { put(7u + c * 14u, 7u, a[c] >> 1u); put(14u + c * 14u, 7u, b[c] >> 1u); }
  put(63u, 1u, a.x & 1u);
  put(64u, 1u, b.x & 1u);
  for (var i = 0u; i < 16u; i++) { put(select(64u + i * 4u, 65u, i == 0u), select(4u, 3u, i == 0u), select(at[i], n - at[i], turn)); }`}
  blocks[job.x + id.y * wide + id.x] = vec4u(bits[0], bits[1], bits[2], bits[3]);
}`;
