import type { Clock } from './clock.ts';
import type { View } from './engine.ts';
import type { Stage } from './stage.ts';
import { PLACES } from './walk.ts';

type Kit = { device: GPUDevice; adapter: GPUAdapter; stage: Stage; clock: Clock | null; surface: GPUCanvasContext; canvas: HTMLCanvasElement; wrong: string[] };
const middle = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return Math.round((s[s.length >> 1] ?? 0) * 100) / 100; };
const viewOf = (i: number, swing = 0): View => { const p = PLACES[i], c = Math.cos(swing), s = Math.sin(swing), d = [p.to[0] - p.from[0], p.to[1] - p.from[1], p.to[2] - p.from[2]]; return { eye: [...p.from], at: [p.from[0] + d[0] * c - d[2] * s, p.from[1] + d[1], p.from[2] + d[0] * s + d[2] * c], fov: 2 * Math.atan(18 * 0.5625 / p.lens) }; };

/** Times the vista pass by pass, at every place and three sizes, while the eye turns. scripts/vista/bench.mjs reads the answer. */
export async function bench({ device, adapter, stage, clock, surface, canvas, wrong }: Kit) {
  const out: Record<string, unknown> = { card: [adapter.info?.vendor, adapter.info?.architecture, adapter.info?.description].join(' '), stamps: !!clock, rows: [] }, rows = out.rows as unknown[]; Object.assign(window, { __bench: out });
  const run = async (what: string, i: number, w: number, h: number, n: number) => {
    canvas.width = w; canvas.height = h; if (clock) clock.frames = []; const cpu: number[] = [], wall: number[] = [];
    for (let k = 0; k < n; k++) {
      const t = performance.now(); clock?.start(); const enc = device.createCommandEncoder(); stage.draw(enc, viewOf(i, Math.sin(k * 0.05) * 0.06), w, h, surface.getCurrentTexture().createView(), false, clock?.stamp); const back = clock?.finish(enc); device.queue.submit([enc.finish()]); cpu.push(performance.now() - t); back?.(); await device.queue.onSubmittedWorkDone(); wall.push(performance.now() - t); await new Promise((f) => setTimeout(f, 0));
    }
    if (clock) await new Promise((f) => setTimeout(f, 60)); const names = [...new Set(clock?.frames.flatMap(Object.keys) ?? [])]; const row = { what, place: PLACES[i].name, w, h, js: middle(cpu.slice(4)), wall: middle(wall.slice(4)), ...Object.fromEntries(names.map((m) => [m, middle(clock!.frames.slice(4).map((f) => f[m] ?? 0))])), ...stage.vista.stats }; if (!what) return; rows.push(row); console.log('ROW', JSON.stringify(row));
  };
  const { vista } = stage, { skip } = vista; await run('while the light spreads', 0, 1920, 1080, 14); vista.set.airSteps = 12; while (vista.air.done < 64) { const e = device.createCommandEncoder(); for (let k = 0; k < 6; k++) vista.air.step(e); device.queue.submit([e.finish()]); await device.queue.onSubmittedWorkDone(); }
  vista.set.standIns = false; for (const [w, h, scale] of [[1280, 720, 1], [2560, 1440, 1], [2560, 1440, 0.6]]) { stage.scale = scale; await run(`no stand-ins, frames ${scale} of the picture`, 0, w, h, 14); } vista.set.standIns = true; stage.scale = 0.6; await run('stand-ins being made', 0, 2560, 1440, 40);
  for (const [w, h, scale] of [[1280, 720, 1], [1280, 720, 0.6], [1920, 1080, 0.6], [2560, 1440, 1], [2560, 1440, 0.75], [2560, 1440, 0.6], [2560, 1440, 0.5]]) { stage.scale = scale; await run('', 0, w, h, 14); await run(`all, frames ${scale} of the picture`, 0, w, h, 24); } stage.scale = 0.6; await run('', 0, 2560, 1440, 24);
  // with no clock on the card, each part's cost is what a frame saves without it
  const parts = ['light', 'plants', 'things', 'strands'] as const, W = 2560, H = 1440; for (const part of parts) { skip.add(part); await run(`without ${part}`, 0, W, H, 14); skip.delete(part); } for (const p of parts) skip.add(p); await run('finish alone', 0, W, H, 14); skip.clear();
  for (let i = 0; i < 4; i++) { vista.redraw = [i]; await run(`with slice ${i} of the shadow drawn anew`, 0, W, H, 12); } vista.redraw = [];
  for (let i = 1; i < PLACES.length; i++) { await run('', i, W, H, 40); await run('all', i, W, H, 14); }
  out.wrong = wrong; out.done = true; console.log('BENCH', JSON.stringify(out));
}

/** A walk through the meadow, frame by frame whatever the card's speed, as a VP9 film in an IVF file: smears show only when things move. */
export async function film({ device, stage, surface, canvas }: Kit, w = 1280, h = 720, seconds = 6) {
  canvas.width = w; canvas.height = h; const chunks: Uint8Array[] = []; let failed: unknown;
  const encoder = new VideoEncoder({ output: (c) => { const b = new Uint8Array(12 + c.byteLength), v = new DataView(b.buffer); v.setUint32(0, c.byteLength, true); v.setBigUint64(4, BigInt(Math.round(c.timestamp * 60 / 1e6)), true); c.copyTo(b.subarray(12)); chunks.push(b); }, error: (e) => { failed = e; } }); encoder.configure({ codec: 'vp09.00.41.08', width: w, height: h, bitrate: 14e6, framerate: 60 });
  const p = PLACES[0], smooth = (t: number) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); }, look = (t: number): View => { const go = smooth(t / 3.4) * 3.2, side = smooth((t - 2.2) / 3) * 1.9, turn = smooth((t - 2.6) / 3) * 0.5 - smooth(t / 2.4) * 0.12, eye: [number, number, number] = [p.from[0] + side, p.from[1] + 0.02 * Math.sin(t * 7) * (go > 0.05 ? 1 : 0), p.from[2] - go]; return { eye, at: [eye[0] - Math.sin(turn) * 8, eye[1] + 0.35, eye[2] - Math.cos(turn) * 8], fov: 0.72 }; };
  for (let i = -40; i < seconds * 60; i++) {
    const enc = device.createCommandEncoder(); stage.vista.time = i / 60; stage.draw(enc, look(Math.max(0, i / 60)), w, h, surface.getCurrentTexture().createView(), false); device.queue.submit([enc.finish()]); await device.queue.onSubmittedWorkDone(); if (i < 0) continue;
    const f = new VideoFrame(canvas, { timestamp: Math.round(i * 1e6 / 60), duration: Math.round(1e6 / 60) }); encoder.encode(f, { keyFrame: i % 120 === 0 }); f.close(); while (encoder.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 4)); if (failed) throw failed;
  }
  await encoder.flush(); const head = new Uint8Array(32), v = new DataView(head.buffer); head.set(new TextEncoder().encode('DKIF')); v.setUint16(6, 32, true); head.set(new TextEncoder().encode('VP90'), 8); v.setUint16(12, w, true); v.setUint16(14, h, true); v.setUint32(16, 60, true); v.setUint32(20, 1, true); v.setUint32(24, chunks.length, true);
  const all = new Uint8Array(await new Blob([head, ...chunks] as BlobPart[]).arrayBuffer()); let text = ''; for (let i = 0; i < all.length; i += 32768) text += String.fromCharCode(...all.subarray(i, i + 32768)); Object.assign(window, { __film: btoa(text) }); console.log('FILM', chunks.length, all.length);
}
