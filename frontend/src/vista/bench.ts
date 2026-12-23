import { again, type Clock } from './clock.ts';
import type { View } from './engine.ts';
import type { Stage } from './stage.ts';
import { PLACES } from './walk.ts';

type Kit = { device: GPUDevice; adapter: GPUAdapter; stage: Stage; clock: Clock | null; surface: GPUCanvasContext; canvas: HTMLCanvasElement; wrong: string[] };
const middle = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return Math.round((s[s.length >> 1] ?? 0) * 100) / 100; };
const viewOf = (i: number, swing = 0): View => { const p = PLACES[i], c = Math.cos(swing), s = Math.sin(swing), d = [p.to[0] - p.from[0], p.to[1] - p.from[1], p.to[2] - p.from[2]]; return { eye: [...p.from], at: [p.from[0] + d[0] * c - d[2] * s, p.from[1] + d[1], p.from[2] + d[0] * s + d[2] * c], fov: 2 * Math.atan(18 * 0.5625 / p.lens) }; };

/** What this card can add up, in thousand billion sums a second: an M1 is said to do 2.6, an M3 Max 14, so times here can be read as theirs. */
async function sums(device: GPUDevice) {
  const buffer = device.createBuffer({ size: 1 << 20, usage: GPUBufferUsage.STORAGE }), module = device.createShaderModule({ code: '@group(0) @binding(0) var<storage, read_write> o: array<vec4f>; @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) { var a = vec4f(f32(g.x)) * 1e-6; let b = a * .999 + .1; for (var i = 0u; i < 256u; i++) { a = fma(a, b, a.yzwx); a = fma(a, b, a.zwxy); a = fma(a, b, a.wxyz); a = fma(a, b, a.yxwz); } o[g.x & 65535u] = a; }' });
  const pipe = device.createComputePipeline({ layout: 'auto', compute: { module } }), group = device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer } }] }), took: number[] = [];
  for (let k = 0; k < 12; k++) { const t = performance.now(), e = device.createCommandEncoder(), p = e.beginComputePass(); p.setPipeline(pipe); p.setBindGroup(0, group); for (let i = 0; i < 6; i++) p.dispatchWorkgroups(32768); p.end(); device.queue.submit([e.finish()]); await device.queue.onSubmittedWorkDone(); took.push(performance.now() - t); }
  buffer.destroy(); return Math.round(6 * 32768 * 64 * 256 * 4 * 8 / middle(took.slice(2)) / 1e7) / 100;
}

/** Times one group of things, each group in a page of its own: a driver that falls over takes only its own group along. scripts/vista/bench.mjs asks for them in turn. */
export async function bench({ device, adapter, stage, clock, surface, canvas, wrong }: Kit, group: string) {
  const out: Record<string, unknown> = { group, card: [adapter.info?.vendor, adapter.info?.architecture, adapter.info?.description].join(' '), rows: [] }, rows = out.rows as unknown[], W = 2560, H = 1440, { vista } = stage, { skip } = vista;
  const run = async (what: string, i = 0, w = W, h = H, n = 20) => {
    canvas.width = w; canvas.height = h; if (clock) clock.frames = []; const cpu: number[] = [], wall: number[] = [];
    for (let k = 0; k < n; k++) {
      const t = performance.now(); vista.time += 1 / 60; clock?.start(); const enc = device.createCommandEncoder(); stage.draw(enc, viewOf(i, Math.sin(k * 0.05) * 0.06), w, h, surface.getCurrentTexture().createView(), false, clock?.stamp); const back = clock?.finish(enc); device.queue.submit([enc.finish()]); cpu.push(performance.now() - t); back?.(); await device.queue.onSubmittedWorkDone(); wall.push(performance.now() - t); await new Promise((f) => setTimeout(f, 0));
    }
    if (clock) await new Promise((f) => setTimeout(f, 60)); const names = [...new Set(clock?.frames.flatMap(Object.keys) ?? [])], row = { what, place: PLACES[i].name, w, h, scale: stage.scale, js: middle(cpu.slice(4)), wall: middle(wall.slice(4)), mean: Math.round(wall.slice(4).reduce((a, b) => a + b, 0) / (wall.length - 4) * 100) / 100, worst: Math.round(Math.max(...wall.slice(4))), ...Object.fromEntries(names.map((m) => [m, middle(clock!.frames.slice(4).map((f) => f[m] ?? 0))])), ...vista.stats }; if (!what) return; rows.push(row); console.log('ROW', JSON.stringify(row));
  };
  if (group === 'card') console.log('ROW', JSON.stringify({ what: 'sums, thousand billion a second', tera: await sums(device), card: out.card }));
  await run(group === 'card' ? 'while the light spreads' : '', 0, 1920, 1080, 14); vista.set.airSteps = 12; while (vista.air.done < 64) { const e = device.createCommandEncoder(); for (let k = 0; k < 6; k++) vista.air.step(e); device.queue.submit([e.finish()]); await device.queue.onSubmittedWorkDone(); } stage.scale = 0.6;
  const groups: Record<string, () => Promise<void>> = {
    card: async () => { await run('', 0, W, H, 90); await run('all'); },
    sizes: async () => { for (const [w, h, scale] of [[1280, 720, 1], [1280, 720, 0.6], [1920, 1080, 0.6], [2560, 1440, 1], [2560, 1440, 0.75], [2560, 1440, 0.6], [2560, 1440, 0.5], [2560, 1440, 0.4]]) { stage.scale = scale; await run('', 0, w, h, 90); await run('all', 0, w, h, 24); } },
    // with no clock on the card, each part's cost is what a frame saves without it
    parts: async () => { await run('', 0, W, H, 90); const parts = ['light', 'plants', 'things', 'strands'] as const; for (const part of parts) { skip.add(part); await run(`without ${part}`, 0, W, H, 14); skip.delete(part); } for (const p of parts) skip.add(p); await run('steady and finish alone', 0, W, H, 14); skip.clear(); for (let i = 0; i < 4; i++) { vista.redraw = [i]; await run(`with slice ${i} of the shadow drawn anew`, 0, W, H, 12); } vista.redraw = []; },
    choices: async () => { const { set } = vista, was = { ...set }, si = vista.standIns.set, sw = { ...si }; await run('', 0, W, H, 90); await run('all'); for (const [what, change] of [['meshes twice as coarse', { meshPx: 1.6 }], ['grass 1.3 times as wide and fewer', { bladePx: 1.17 }], ['leaves 1.3 times as wide and fewer', { minPx: 2.1 }]] as const) { Object.assign(set, change); await run(what); Object.assign(set, was); } for (const near of [6, 4]) { si.near = near; await run('', 0, W, H, 90); await run(`stand-ins from ${near} m`); } Object.assign(si, sw); set.grass = false; await run('all the grass, seen or not'); set.grass = true; set.standIns = false; await run('no stand-ins'); set.standIns = true; },
    // each full-picture pass done nine times instead of once: an eighth of what that adds is what the pass costs
    passes: async () => { for (const [w, h, scale] of [[W, H, 0.6], [1920, 1080, 0.6]]) { stage.scale = scale; await run('', 0, w, h, 90); await run('all', 0, w, h, 24); for (const pass of ['light', 'around', 'moving', 'glow', 'last'] as const) { again[pass] = 9; await run(`${pass} nine times`, 0, w, h, 14); delete again[pass]; } stage.parts = 2; await run('two frames to a picture', 0, w, h, 40); again.move = 9; await run('move nine times', 0, w, h, 24); delete again.move; stage.parts = 1; } },
    // a picture spread over so many frames: the mean is what each frame costs the card
    spread: async () => { await run('', 0, W, H, 90); for (const parts of [1, 2, 3]) { stage.parts = parts; await run(`${parts} frames to a picture`, 0, W, H, 40); } stage.parts = 1; vista.set.hairPx = 0.1; await run('hairs with every bend'); },
    places: async () => { for (let i = 1; i < PLACES.length; i++) { await run('', i, W, H, 90); await run('all', i, W, H, 14); } },
  };
  await groups[group](); out.wrong = wrong; out.done = true; Object.assign(window, { __bench: out });
}
/** What one frame of the title's moving picture costs the card: drawn 4 times over and 24 times over, and the difference shared out. */
export async function titleBench() {
  const [{ living }, { WIDE, TALL }] = await Promise.all([import('../ui/title/living.ts'), import('../ui/title/meadowShots.ts')]), rows: unknown[] = [];
  for (const [what, shot, w, h] of [['title on a laptop', WIDE, 2560, 1440], ['title on a phone', TALL, 860, 1864], ['title on a phone held flat', WIDE, 1864, 860]] as const) {
    const cost: number[] = []; let size = ''; const began = performance.now(); let up = 0;
    for (const load of [4, 24]) { const canvas = document.createElement('canvas'); canvas.style.cssText = `position:fixed;left:0;top:0;width:${w}px;height:${h}px`; document.body.append(canvas); const it = await living(canvas, shot, () => { up ||= performance.now() - began; }, 1000, load), took: number[] = []; for (let k = 0; k < 50; k++) { await new Promise((f) => requestAnimationFrame(f)); took.push(it.last()); } size = `${canvas.width}x${canvas.height}`; it.stop(); canvas.remove(); cost.push(middle(took.slice(15))); }
    const one = Math.round((cost[1] - cost[0]) / 20 * 1000) / 1000, row = { what, size, up: Math.round(up), one, busyAt30: `${Math.round(one * 3 * 100) / 100}%`, cost }; rows.push(row); console.log('ROW', JSON.stringify(row));
  }
  Object.assign(window, { __bench: { group: 'title', rows, done: true } });
}
/** A walk through the meadow, frame by frame whatever the card's speed, as a VP9 film in an IVF file: smears show only when things move. */
export async function film({ device, stage, surface, canvas }: Kit, w = 1280, h = 720, seconds = 6) {
  canvas.width = w; canvas.height = h; const chunks: Uint8Array[] = []; let failed: unknown;
  const encoder = new VideoEncoder({ output: (c) => { const b = new Uint8Array(12 + c.byteLength), v = new DataView(b.buffer); v.setUint32(0, c.byteLength, true); v.setBigUint64(4, BigInt(Math.round(c.timestamp * 60 / 1e6)), true); c.copyTo(b.subarray(12)); chunks.push(b); }, error: (e) => { failed = e; } }); encoder.configure({ codec: 'vp09.00.41.08', width: w, height: h, bitrate: 14e6, framerate: 60 });
  const p = PLACES[0], smooth = (t: number) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); }, look = (t: number): View => { const go = smooth(t / 3.4) * 3.2, side = smooth((t - 2.2) / 3) * 1.9, turn = smooth((t - 2.6) / 3) * 0.5 - smooth(t / 2.4) * 0.12, eye: [number, number, number] = [p.from[0] + side, p.from[1] + 0.02 * Math.sin(t * 7) * (go > 0.05 ? 1 : 0), p.from[2] - go]; return { eye, at: [eye[0] - Math.sin(turn) * 8, eye[1] + 0.35, eye[2] - Math.cos(turn) * 8], fov: 0.72 }; }; stage.parts = Number(new URLSearchParams(location.search).get('parts') ?? 2);
  for (let i = -40; i < seconds * 60; i++) {
    const enc = device.createCommandEncoder(); stage.vista.time = i / 60; stage.draw(enc, look(Math.max(0, i / 60)), w, h, surface.getCurrentTexture().createView(), false); device.queue.submit([enc.finish()]); if (i < 0) { await device.queue.onSubmittedWorkDone(); continue; }
    // at once: after a wait the browser has taken the frame away
    const f = new VideoFrame(canvas, { timestamp: Math.round(i * 1e6 / 60), duration: Math.round(1e6 / 60) }); encoder.encode(f, { keyFrame: i % 120 === 0 }); f.close(); await device.queue.onSubmittedWorkDone(); while (encoder.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 4)); if (failed) throw failed;
  }
  await encoder.flush(); const head = new Uint8Array(32), v = new DataView(head.buffer); head.set(new TextEncoder().encode('DKIF')); v.setUint16(6, 32, true); head.set(new TextEncoder().encode('VP90'), 8); v.setUint16(12, w, true); v.setUint16(14, h, true); v.setUint32(16, 60, true); v.setUint32(20, 1, true); v.setUint32(24, chunks.length, true);
  const all = new Uint8Array(await new Blob([head, ...chunks] as BlobPart[]).arrayBuffer()); let text = ''; for (let i = 0; i < all.length; i += 32768) text += String.fromCharCode(...all.subarray(i, i + 32768)); Object.assign(window, { __film: btoa(text) }); console.log('FILM', chunks.length, all.length);
}
