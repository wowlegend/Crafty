// deviceTest.ts — how fast this device's graphics card is, found out by asking it. A phone's best chips draw as fast as a
// laptop's, a cheap tablet draws a tenth of that, and no browser says which it is: Safari names every card "apple" and
// gives no memory, so an iPhone 16 Pro used to open on the same plain picture as a phone from 2018. Behind the title, on
// a small device of its own, this draws the kind of work the game's own pixels are (texture reads and arithmetic) for a
// tenth of a second. What comes out is work done per millisecond; quality.js tierFor says what it can carry.

/** One pass: this many pixels, each doing ROUNDS rounds of the loop below. */
const SIDE = 512, ROUNDS = 24;
/** The unit of speed: a million pixel rounds. */
const WORK = (SIDE * SIDE * ROUNDS) / 1e6;
/** The test lasts this long at least, ms: a card wakes from a low clock. And no longer than that, sure or not. */
const TEST_MS = 110, GIVE_UP_MS = 500;
/** What the larger size takes beyond the trip to the card and back, ms: some browsers' clocks count whole ones. */
const LEAST_MS = 10;
/** Past this many draws it is no card that answers. */
const MOST = 1 << 14;

type Answers = Map<number, number[]>;
const quickest = (seen: Answers, size: number) => Math.min(...seen.get(size)!);
/** How far apart two answers may be and still say the same, ms. */
const near = (took: number) => Math.max(1.5, took * 0.05);
/** PURE. What `size` draws take the card beyond one draw, ms, or null while that is not sure. The page is busy as this is asked, and a wait of
 *  its own only ever adds. So the quickest answers count: the line from one draw to `size` draws. Each end has to have been as quick twice, three
 *  answers past one draw have to lie on the line, and none under it, which one does as soon as either end holds a wait. */
export function cardAdds(seen: Answers, size: number): number | null {
  const one = quickest(seen, 1), adds = quickest(seen, size) - one;
  let first = 0, last = 0, past = 0;
  for (const [n, all] of seen) for (const took of all) {
    const line = one + (adds * (n - 1)) / (size - 1), off = took - line;
    if (off < -near(line)) return null;
    if (off > near(line)) continue;
    if (n === 1) first += 1; else past += 1;
    if (n === size) last += 1;
  }
  return first > 1 && last > 1 && past > 2 ? adds : null;
}

// Each draw adds to the ones under it: a phone's card, and a Mac's, shades only the front one of those that cover each other.
const ADD = { srcFactor: 'one', dstFactor: 'one' } as const;

const SHADER = /* wgsl */`
@group(0) @binding(0) var pic: texture_2d<f32>;
@group(0) @binding(1) var near: sampler;
@vertex fn corner(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0);
}
@fragment fn shade(@builtin(position) p: vec4f) -> @location(0) vec4f {
  var at = p.xy / ${SIDE}.0;
  var sum = vec4f(0.0);
  for (var i = 0; i < ${ROUNDS}; i++) {
    let t = textureSampleLevel(pic, near, at, 0.0);
    let n = normalize(t.xyz + vec3f(at, 0.5));
    let l = max(dot(n, vec3f(0.36, 0.8, 0.48)), 0.0);
    sum += vec4f(t.xyz * l + pow(l, 9.0), 1.0);
    at = fract(at * 1.37 + n.xy * 0.11 + 0.17);
  }
  return sum / ${ROUNDS}.0;
}`;

/** Millions of pixel rounds a millisecond, or null where the browser gives no hardware card or no answer. */
export async function gpuSpeed(gpu: GPU | undefined, now = () => performance.now()): Promise<number | null> {
  let device: GPUDevice | undefined;
  try {
    const adapter = await gpu?.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter || adapter.info?.isFallbackAdapter) return null;
    device = await adapter.requestDevice();
    const { queue } = device;
    const module = device.createShaderModule({ code: SHADER });
    const format = 'rgba16float';
    const pipeline = await device.createRenderPipelineAsync({
      layout: 'auto', vertex: { module, entryPoint: 'corner' }, fragment: { module, entryPoint: 'shade', targets: [{ format, blend: { color: ADD, alpha: ADD } }] },
    });
    const picture = (size: number, kind: GPUTextureFormat, usage: number) => device!.createTexture({ size: [size, size], format: kind, usage });
    const pic = picture(256, 'rgba8unorm', 0x04 | 0x02), target = picture(SIDE, format, 0x10); // TEXTURE_BINDING | COPY_DST, RENDER_ATTACHMENT
    const bytes = new Uint8Array(256 * 256 * 4);
    for (let i = 0, s = 1; i < bytes.length; i++) { s = (s * 48271) % 2147483647; bytes[i] = s; }
    queue.writeTexture({ texture: pic }, bytes, { bytesPerRow: 1024 }, [256, 256]);
    const group = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [
      { binding: 0, resource: pic.createView() },
      { binding: 1, resource: device.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat' }) },
    ] });
    const view = target.createView();
    /** Draws `times` and waits for the card, ms. */
    const draw = async (times: number) => {
      const from = now(), encoder = device!.createCommandEncoder();
      const pass = encoder.beginRenderPass({ colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store' }] });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, group);
      for (let i = 0; i < times; i++) pass.draw(3);
      pass.end();
      queue.submit([encoder.finish()]);
      await queue.onSubmittedWorkDone();
      return now() - from;
    };
    let lost = false; // a lost card answers at once, and would read as endlessly fast
    device.lost.then(() => { lost = true; }, () => {});
    // One draw is the trip to the card and back, which is no part of its speed; and as many more as take the card some milliseconds.
    const seen: Answers = new Map(), start = now();
    const ask = async (size: number) => { const took = await draw(size); seen.set(size, [...seen.get(size) ?? [], took]); };
    for (let size = 1; !lost && size <= MOST && now() - start < GIVE_UP_MS;) {
      await ask(size);
      const took = quickest(seen, size), trip = Math.min(...[...seen.values()].flat());
      if (took - trip < LEAST_MS) { size *= took < LEAST_MS / 2 ? 4 : 2; continue; }
      await ask(1);
      const adds = now() - start < TEST_MS ? null : cardAdds(seen, size);
      if (adds !== null && !lost) return (WORK * (size - 1)) / adds;
    }
    return null;
  } catch {
    return null;
  } finally {
    device?.destroy();
  }
}
