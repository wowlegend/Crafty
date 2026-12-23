// deviceTest.ts — how fast this device's graphics card is, found out by asking it. A phone's best chips draw as fast as a
// laptop's, a cheap tablet draws a tenth of that, and no browser says which it is: Safari names every card "apple" and
// gives no memory, so an iPhone 16 Pro used to open on the same plain picture as a phone from 2018. Behind the title, on
// a small device of its own, this draws the kind of work the game's own pixels are (texture reads and arithmetic) for a
// few hundredths of a second. What comes out is work done per millisecond; quality.js tierFor says what it can carry.

/** One pass: this many pixels, each doing ROUNDS rounds of the loop below. */
const SIDE = 512, ROUNDS = 24;
/** The unit of speed: a million pixel rounds. */
const WORK = (SIDE * SIDE * ROUNDS) / 1e6;
/** The whole test, ms: a card wakes from a low clock, so the first draws count for nothing. */
const WAKE_MS = 24, TEST_MS = 90, LEAST_MS = 6;
/** A card this slow is not asked twice. */
const GIVE_UP_MS = 400;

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
    // As much as takes the card some milliseconds: a page's clock is coarse, and a card wakes from a low speed.
    const start = now();
    let times = 1, took = await draw(times);
    while ((took < LEAST_MS || now() - start < WAKE_MS) && took < GIVE_UP_MS) {
      if (took < LEAST_MS) times *= 2;
      took = await draw(times);
    }
    // The trip to the card and back is no part of its speed: two sizes, and what the larger one adds.
    // The quickest of each, since whatever else the machine is doing only ever adds.
    let less = Infinity, more = Infinity;
    const from = now();
    do {
      less = Math.min(less, await draw(times));
      more = Math.min(more, await draw(times * 2));
    } while (now() - from < TEST_MS && took < GIVE_UP_MS);
    return more > less ? (WORK * times) / (more - less) : null;
  } catch {
    return null;
  } finally {
    device?.destroy();
  }
}
