/**
 * All that stands more than some 25 metres off, drawn into a ring of pictures round the eye, each a slice of the view 15 degrees wide that knows how
 * far off each of its points is. A frame looks its far points up there, moved to where they are from here; one slice a picture is drawn anew, the
 * one the eye has moved most since. What stands there costs a frame nothing.
 */
type V3 = [number, number, number];
/** Anything that can go over to the ring: where, how big, which slices have it now. */
export type Far = { centre: V3; reach: number; high: number; far: boolean; mask: number; need: number; always?: boolean };
export const SLICES = 24;
const HALF = 9 * Math.PI / 180, WIDE = Math.tan(HALF), LOW = 0.18, HIGH = 0.66, IN = 26, OUT = 23, TURN = 2 * Math.PI;

export const RING = /* wgsl */ `
struct RingBox { slices: array<vec4f, ${SLICES}>, size: vec4f, was: vec4f };   // where the eye was for each slice, 1 once it is drawn | width and height of one, how many side by side, 1 if there is a ring | where the eye was a frame ago
@group(1) @binding(4) var<uniform> R: RingBox;
@group(1) @binding(5) var ringLight: texture_2d<f32>;
@group(1) @binding(6) var ringFar: texture_2d<f32>;
struct Beyond { light: vec3f, t: f32, sway: vec3f };
/** What the ring has along v: its light, and how many metres off, none if nothing is there. */
fn beyond(E: vec3f, v: vec3f, by: vec2f) -> Beyond {
  let k = fract(atan2(v.x, -v.z) / 6.2831853) * ${SLICES}.; let s = i32(k); let me = R.slices[s]; var out = Beyond(vec3f(0.), 0., vec3f(0.)); if (me.w < .5) { return out; }
  let a = (f32(s) + .5) / ${SLICES}. * 6.2831853; let f = vec3f(sin(a), 0., -cos(a)); let r = vec3f(cos(a), 0., sin(a)); let tile = vec2f(f32(s % i32(R.size.z)), f32(s / i32(R.size.z))) * R.size.xy; let span = vec2f(${(2 * WIDE).toFixed(6)}, ${LOW + HIGH}); let vf = dot(v, f); var t = 90. / vf;
  for (var i = 0; i < 4; i++) {
    let P = E + v * t; let push = swayTree(P, clamp(P.y - me.y + 1.5, 0., 14.), F.eye.w); let q = P - push - me.xyz; let zf = max(dot(q, f), 1.); let uv = vec2f(dot(q, r) / zf / span.x + .5, (${HIGH} - q.y / zf) / span.y); if (any(uv < vec2f(0.)) || any(uv >= vec2f(1.))) { return out; }
    let at = vec2i(tile + clamp(uv * R.size.xy + by, vec2f(0.), R.size.xy - 1.)); let z = textureLoad(ringFar, at, 0).r; let d = select(z, 4000., z <= 0.); out.t = select(d / vf + dot(me.xyz - E, f) / vf, 0., z <= 0.); out.sway = push; if (i == 3) { let c = textureLoad(ringLight, at, 0); if (c.a < .03 + .94 * fract(by.x * 7.31 + by.y * 3.17 + .5)) { out.t = 0.; } out.light = untuck(c); } t = (d + dot(me.xyz - E, f)) / vf;
  }
  return out;
}
`;

export class Ring {
  private device: GPUDevice; items: Far[] = []; box: GPUBuffer; private data = new Float32Array((SLICES + 2) * 4); light!: GPUTexture; off!: GPUTexture; w = 0; h = 0; private across = 0; private px = 0; private drawn: (V3 | undefined)[] = []; private stale = new Set<number>();
  /** How many looks each slice is made of. While nothing moves it gets more. */
  looks: number[] = [];
  /** How far the eye may go before a slice in sight is drawn anew, metres. */
  set = { move: 0.25, fine: 1 }; stats = { ring: 0 };
  constructor(device: GPUDevice) { this.device = device; this.box = device.createBuffer({ size: this.data.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); this.make(8); }
  private make(px: number) {
    this.px = px; this.light?.destroy(); this.off?.destroy(); this.w = Math.ceil(2 * WIDE * px * this.set.fine); this.h = Math.ceil((LOW + HIGH) * px * this.set.fine); this.across = Math.max(1, Math.min(SLICES, Math.floor(4096 / this.w))); const size = [this.w * this.across, this.h * Math.ceil(SLICES / this.across)], usage = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT;
    this.light = this.device.createTexture({ size, format: 'rgba8unorm', usage }); this.off = this.device.createTexture({ size, format: 'r16float', usage }); this.drawn = []; for (const i of this.items) i.mask = 0; this.data.fill(0);
  }
  place(s: number): [number, number] { return [(s % this.across) * this.w, Math.floor(s / this.across) * this.h]; }
  /** The light has changed: every slice is drawn anew as its turn comes. */
  changed() { for (let s = 0; s < SLICES; s++) this.stale.add(s); }
  clear() { this.drawn = []; for (const i of this.items) { i.mask = 0; i.far = false; } this.data.fill(0); }
  /** Which slices something reaches into, seen from here. */
  private into(i: Far, eye: V3): number {
    const x = i.centre[0] - eye[0], z = i.centre[2] - eye[2], d = Math.hypot(x, z); if (d <= i.reach * 1.05) return (1 << SLICES) - 1; const a = (Math.atan2(x, -z) / TURN + 1) % 1 * SLICES, w = (Math.asin(i.reach / d) + HALF) / TURN * SLICES; let m = 0; for (let k = Math.ceil(a - w - 0.5); k <= Math.floor(a + w - 0.5); k++) m |= 1 << ((k % SLICES + SLICES) % SLICES); return m;
  }
  /** Whether each thing is in the ring now, in every slice it reaches into: then a frame need not draw it. */
  has(i: Far): boolean { return i.far && i.mask !== 0 && (i.need & ~i.mask) === 0; }
  /** Sorts out what is far from here, and says which slice to draw next, if any. */
  plan(eye: V3, px: number, yaw: number, fov: number): number {
    if (Math.abs(this.px - px) > 0.5) this.make(px);
    for (const i of this.items) { const d = Math.hypot(i.centre[0] - eye[0], i.centre[2] - eye[2]); i.far = i.always || (d > (i.far ? OUT : IN) + i.reach * 0.3 && i.high - eye[1] < HIGH * 0.94 * (d - i.reach * 0.5)); i.need = i.far ? this.into(i, eye) : 0; }
    let best = -1, worth = 0, again = -1, fine = 0;
    for (let s = 0; s < SLICES; s++) {
      const a = (s + 0.5) / SLICES * TURN, off = Math.abs(((a - yaw) % TURN + TURN * 1.5) % TURN - Math.PI), seen = off < fov / 2 + HALF * 1.6, was = this.drawn[s], moved = was ? Math.hypot(eye[0] - was[0], eye[1] - was[1], eye[2] - was[2]) : 1e3, need = moved + (this.stale.has(s) ? 2 : 0), w = need > this.set.move ? need * (seen ? 1 : was ? 0.02 : 0.0009) : 0; if (w > worth) { worth = w; best = s; }
      else if (!worth && seen && was && moved < 1e-4 && this.looks[s] < 8) { const more = 1e-6 * (9 - this.looks[s]); if (more > fine) { fine = more; again = s; } }
    }
    if (best < 0) best = again;
    this.stats.ring = best < 0 ? 0 : 1; return best;
  }
  /** From here on slice s is what is seen from eye: marks what it holds, and answers with the view it is drawn in. */
  take(s: number, eye: V3): { x: V3; y: V3; back: V3; l: number; r: number; b: number; t: number } {
    const was = this.drawn[s]; this.looks[s] = was && !this.stale.has(s) && Math.hypot(eye[0] - was[0], eye[1] - was[1], eye[2] - was[2]) < 1e-4 ? this.looks[s] + 1 : 1; this.drawn[s] = [...eye]; this.stale.delete(s); const bit = 1 << s; for (const i of this.items) i.mask = i.need & bit ? i.mask | bit : i.mask & ~bit;
    this.data.set([...eye, 1], s * 4); const a = (s + 0.5) / SLICES * TURN; return { x: [Math.cos(a), 0, Math.sin(a)], y: [0, 1, 0], back: [-Math.sin(a), 0, Math.cos(a)], l: -WIDE, r: WIDE, b: -LOW, t: HIGH };
  }
  write(was: V3) { this.data.set([this.w, this.h, this.across, 1, ...was, 0], SLICES * 4); this.device.queue.writeBuffer(this.box, 0, this.data); }
  destroy() { this.light.destroy(); this.off.destroy(); this.box.destroy(); }
}
