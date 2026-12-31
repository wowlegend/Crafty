// The temporal filter's step (steadyTaau.ts), sixteen by sixteen points of the finished picture at a time. Drawn as a picture it read
// nine colours and nine depths for every point, almost all of them what the points beside it had just read: at a laptop's full
// size that was 8 ms of a 44 ms frame. Here a tile reads each of them once and keeps them where all its points can look; what is
// true of a shaded point and its eight neighbours is worked out once for it, not again for each of the two or more finished points that lie
// on it; and the arithmetic is what it was. The drawn one stands in until this one is built, and where the card cannot run it.
import type { Matrix4, RenderTarget, Texture, Vector2, WebGPURenderer } from 'three/webgpu';

/** Points along a tile, and room for what lies under it: as many points of the shaded picture and two more each way. */
const TILE = 16, ROOM = TILE + 4;
/** Those of them that a finished point can lie on: all but the outermost. */
const MIDS = ROOM - 2;

/** The share of its own ray in a point that has just come into sight. */
export const UNCOVERED = 0.5;

const code = (still: number, moving: number) => /* wgsl */ `enable f16;
struct Frame { size: vec2f, full: vec2f, jitter: vec2f, edge: f32, gone: f32, weight: f32, longest: f32, fresh: f32, pad: f32, again: mat4x4f }
@group(0) @binding(0) var<uniform> f: Frame;
@group(0) @binding(1) var picture: texture_2d<f32>;
@group(0) @binding(2) var depths: texture_depth_2d;
@group(0) @binding(3) var motion: texture_2d<f32>;
@group(0) @binding(4) var history: texture_2d<f32>;
@group(0) @binding(5) var depthsBefore: texture_depth_2d;
@group(0) @binding(6) var smoothly: sampler;
@group(0) @binding(7) var into: texture_storage_2d<rgba16float, write>;
/** What lies under the tile: colour and depth. */
var<workgroup> under: array<vec4<f16>, ${ROOM * ROOM}>;
var<workgroup> deep: array<f32, ${ROOM * ROOM}>;
/** Of each of those and its eight neighbours: the mean colour and the nearest depth; how far the colours spread, which one is the nearest, and 16 where an edge runs through them.
 *  A card promises 16 KB for all this, so the second half is packed. */
var<workgroup> about: array<vec4f, ${MIDS * MIDS}>;
var<workgroup> spreads: array<vec2u, ${MIDS * MIDS}>;

fn whole(c: vec3f) -> vec3f { return select(vec3f(0), min(c, vec3f(65504)), c > vec3f(0)); }
fn squeezed(c: vec3f) -> f32 { return dot(c / (max(c.r, max(c.g, c.b)) + 1), vec3f(0.2126, 0.7152, 0.0722)); }

/** How deep what the last picture showed at p is in this one, whether it stands in the world or, as the hero does, goes with the eye: the further of the two. */
fn before(was: vec2f, p: vec2i, last: vec2i) -> f32 { let d = textureLoad(depthsBefore, clamp(p, vec2i(0), last), 0); let q = f.again * vec4f(was.x * 2 - 1, 1 - was.y * 2, d, 1); return max(q.z / q.w, d); }
/** The picture so far where a point was. That falls between its points as soon as anything moves, and the plain mean of the four about it, taken picture
 *  after picture, wears all fine things away: so then it is read as a curve through sixteen, in five. */
fn sofar(at: vec2f, still: bool) -> vec3f {
  if (still) { return textureSampleLevel(history, smoothly, at, 0).rgb; }
  let p = at * f.full; let c = floor(p - 0.5) + 0.5; let t = p - c;
  let w0 = t * (-0.5 + t * (1 - 0.5 * t)); let w1 = 1 + t * t * (1.5 * t - 2.5); let w2 = t * (0.5 + t * (2 - 1.5 * t)); let w3 = t * t * (0.5 * t - 0.5); let w = w1 + w2;
  let a = (c - 1) / f.full; let m = (c + w2 / w) / f.full; let z = (c + 2) / f.full; let l = w.x * w0.y; let i = w0.x * w.y; let n = w.x * w.y; let r = w3.x * w.y; let o = w.x * w3.y;
  return (textureSampleLevel(history, smoothly, vec2f(m.x, a.y), 0).rgb * l + textureSampleLevel(history, smoothly, vec2f(a.x, m.y), 0).rgb * i + textureSampleLevel(history, smoothly, m, 0).rgb * n
    + textureSampleLevel(history, smoothly, vec2f(z.x, m.y), 0).rgb * r + textureSampleLevel(history, smoothly, vec2f(m.x, z.y), 0).rgb * o) / (l + i + n + r + o);
}

@compute @workgroup_size(${TILE}, ${TILE})
fn resolve(@builtin(workgroup_id) tile: vec3u, @builtin(local_invocation_index) hand: u32, @builtin(global_invocation_id) id: vec3u) {
  let ratio = f.size / f.full;
  let last = vec2i(f.size) - 1;
  let first = vec2i(round((vec2f(tile.xy * ${TILE}) + 0.5) * ratio - 0.5 - f.jitter)) - 2; // one for the taps round it, one for a tie that rounds the other way
  let across = min(vec2u(ceil(ratio * ${TILE})) + 4, vec2u(${ROOM}));
  for (var k = hand; k < across.x * across.y; k += ${TILE * TILE}) {
    let q = vec2u(k % across.x, k / across.x);
    let t = clamp(first + vec2i(q), vec2i(0), last);
    under[q.y * ${ROOM} + q.x] = vec4<f16>(vec4f(whole(textureLoad(picture, t, 0).rgb), 0)); deep[q.y * ${ROOM} + q.x] = textureLoad(depths, t, 0);
  }
  workgroupBarrier();
  let mids = across - 2;
  for (var k = hand; k < mids.x * mids.y; k += ${TILE * TILE}) {
    let m = vec2u(k % mids.x, k / mids.x);
    var closest = 2.0; var farthest = -1.0; var which = 0u; var one = vec3<f16>(0); var two = vec3<f16>(0);
    for (var i = 0u; i < 9u; i++) {
      let at = (m.y + i % 3) * ${ROOM} + m.x + i / 3; let u = deep[at]; let c = min(under[at].rgb, vec3<f16>(80));
      if (u < closest) { closest = u; which = i; }
      farthest = max(farthest, u); one += c; two += c * c;
    }
    let mean = vec3f(one / 9); let spread = sqrt(max(vec3f(two / 9) - mean * mean, vec3f(0)));
    about[m.y * ${MIDS} + m.x] = vec4f(mean, closest);
    spreads[m.y * ${MIDS} + m.x] = vec2u(pack2x16float(spread.xy), pack2x16float(vec2f(spread.z, f32(which + select(0u, 16u, farthest - closest > f.edge)))));
  }
  workgroupBarrier();
  if (any(vec2f(id.xy) >= f.full)) { return; }

  let at = (vec2f(id.xy) + 0.5) / f.full;
  let point = at * f.size;
  let tap = round(point - 0.5 - f.jitter);
  let mid = vec2i(tap) - first;
  let here = (mid.y - 1) * ${MIDS} + mid.x - 1;
  let mean = about[here].rgb; let closest = about[here].w;
  let more = unpack2x16float(spreads[here].y); let which = u32(more.y); let nearest = mid + vec2i(vec2u((which & 15) / 3, (which & 15) % 3)) - 1;
  let was = at - textureLoad(motion, clamp(first + nearest, vec2i(0), last), 0).xy * vec2f(0.5, -0.5);
  let stood = before(was, vec2i(was * f.size), last);
  // What stood well before all that is here now, over more than a thread's width, has moved off: a flower's stem in the wind drags no veil over the grass
  // behind it. A twig thinner than a point only fell between the rays, and stays.
  let front = (1 - closest) * 1.07; var gone = false;
  if (1 - stood > front) { let q = vec2i(round(was * f.size)); gone = true; for (var i = 0; i < 4; i++) { gone = gone && 1 - before(was, q - vec2i(i & 1, i >> 1), last) > front; } }
  let valid = f.fresh == 0 && !gone && all(was >= vec2f(0)) && all(was <= vec2f(1)) && (which >= 16 || !(closest - stood > f.gone));
  let scale = select(vec2f(1), min(f.full / f.size, vec2f(1.99)), valid);

  // of the nine only the one it lies on and the three on its own side of that come near enough to weigh anything
  let off0 = point - (tap + 0.5 + f.jitter); let side = select(vec2i(-1), vec2i(1), off0 >= vec2f(0));
  var sum = vec3<f16>(0); var weight = f16(0);
  for (var i = 0; i < 4; i++) {
    let o = side * vec2i(i & 1, i >> 1); let q = mid + o;
    let d = vec2<f16>((off0 - vec2f(o)) * scale); let d2 = dot(d, d);
    let taper = max(1 - d2 * 0.25, 0); let w = max(1 - d2, 0) * taper * taper * taper;
    sum += under[q.y * ${ROOM} + q.x].rgb * w; weight += w;
  }
  let covered = weight > 1e-4;
  let now = vec3f(select(under[mid.y * ${ROOM} + mid.x].rgb, sum / max(weight, f16(1e-4)), covered));
  let moved = saturate(length((at - was) * f.size) / f.longest);
  let held = 1 - moved;
  let spread = vec3f(unpack2x16float(spreads[here].x), more.x) * mix(${moving}, ${still}, held * held) + 1e-7;
  let kept = whole(sofar(was, all(abs(at - was) * f.full < vec2f(0.02))));
  let off = kept - mean; let far = abs(off / spread); let most = max(far.x, max(far.y, far.z));
  // what has just come into sight has no past: what stands about it now softens its one ray, or grass that moves is full of specks
  let past = select(mean, select(kept, mean + off / most, most > 1), valid);
  let share = select(${UNCOVERED}, saturate(select(0.0, f32(weight) * scale.x * scale.y, covered) * f.weight + moved), valid);
  let a = share / (squeezed(now) + 1); let b = (1 - share) / (squeezed(past) + 1);
  textureStore(into, id.xy, vec4f((now * a + past * b) / max(a + b, 0.00001), 1));
}`;

interface Backend { device: GPUDevice; get(o: object): { texture: GPUTexture } }
/** What one picture is made of, as three holds it. */
export interface Step {
  picture: Texture; depth: Texture; motion: Texture; history: Texture; depthBefore: Texture; into: Texture;
  jitter: Vector2; edge: number; gone: number; weight: number; longest: number; fresh: boolean;
  /** From where a point stood on the last screen, with its depth, to where that is on this one. */
  again: Matrix4;
}

/** Has three make `target`'s picture so that a compute step can write it. True when it had to be made. */
export function writable(renderer: WebGPURenderer, target: RenderTarget): boolean {
  const picture = target.texture as Texture & { isStorageTexture?: boolean }, held = (renderer.backend as unknown as Backend).get(picture).texture as GPUTexture | undefined;
  if (held && held.usage & GPUTextureUsage.STORAGE_BINDING) return false;
  if (held) target.dispose();
  picture.isStorageTexture = true;
  renderer.initRenderTarget(target);
  delete picture.isStorageTexture;
  return true;
}

export class TaauTiles {
  private device: GPUDevice | null = null;
  private pipe: GPUComputePipeline | null = null;
  private frame: GPUBuffer | null = null;
  private smoothly: GPUSampler | null = null;
  private data = new Float32Array(28);

  private still: number;
  private moving: number;

  constructor(still: number, moving: number) {
    this.still = still;
    this.moving = moving;
  }

  /** Whether it can take the picture now. Asked for on a device it does not know, it starts building there. */
  ready(renderer: WebGPURenderer): boolean {
    const { device } = renderer.backend as unknown as Backend;
    if (!device) return false;
    if (this.device !== device) {
      this.dispose();
      this.device = device;
      const module = device.createShaderModule({ label: 'taau tiles', code: code(this.still, this.moving) });
      device.createComputePipelineAsync({ label: 'taau tiles', layout: 'auto', compute: { module } }).then((pipe) => {
        if (this.device === device) this.pipe = pipe;
      }, (error) => { console.warn('The picture is put together the slower way.', error); });
    }
    return this.pipe !== null;
  }

  run(renderer: WebGPURenderer, s: Step) {
    const backend = renderer.backend as unknown as Backend, { device } = backend, of = (t: Texture) => backend.get(t).texture;
    const into = of(s.into), picture = of(s.picture), { data } = this;
    this.frame ??= device.createBuffer({ label: 'taau tiles', size: data.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.smoothly ??= device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    data.set([picture.width, picture.height, into.width, into.height, s.jitter.x, s.jitter.y, s.edge, s.gone, s.weight, s.longest, s.fresh ? 1 : 0, 0]);
    s.again.toArray(data, 12);
    device.queue.writeBuffer(this.frame, 0, data);
    const pipe = this.pipe!, parts = [{ buffer: this.frame }, ...[s.picture, s.depth, s.motion, s.history, s.depthBefore].map((t) => of(t).createView()), this.smoothly, into.createView()];
    const work = device.createCommandEncoder({ label: 'taau tiles' }), pass = work.beginComputePass({ label: 'taau tiles' });
    pass.setPipeline(pipe);
    pass.setBindGroup(0, device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: parts.map((resource, binding) => ({ binding, resource })) }));
    pass.dispatchWorkgroups(Math.ceil(into.width / TILE), Math.ceil(into.height / TILE));
    pass.end();
    device.queue.submit([work.finish()]);
  }

  dispose() {
    this.frame?.destroy();
    this.frame = this.pipe = this.device = this.smoothly = null;
  }
}
