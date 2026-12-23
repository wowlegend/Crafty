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
    if (clock) await new Promise((f) => setTimeout(f, 60)); const names = [...new Set(clock?.frames.flatMap(Object.keys) ?? [])]; const row = { what, place: PLACES[i].name, w, h, js: middle(cpu.slice(4)), wall: middle(wall.slice(4)), ...Object.fromEntries(names.map((m) => [m, middle(clock!.frames.slice(4).map((f) => f[m] ?? 0))])), ...stage.vista.stats }; rows.push(row); console.log('ROW', JSON.stringify(row));
  };
  const { vista } = stage, { skip } = vista; await run('while the light spreads', 0, 1920, 1080, 14); vista.set.airSteps = 12; while (vista.air.done < 64) { const e = device.createCommandEncoder(); for (let k = 0; k < 6; k++) vista.air.step(e); device.queue.submit([e.finish()]); await device.queue.onSubmittedWorkDone(); }
  for (const [w, h] of [[1280, 720], [1920, 1080], [2560, 1440]]) await run('all', 0, w, h, 20);
  // with no clock on the card, each part's cost is what a frame saves without it
  for (const part of ['light', 'plants', 'things', 'strands'] as const) { skip.add(part); await run(`without ${part}`, 0, 1920, 1080, 14); skip.delete(part); } for (const p of ['light', 'plants', 'things', 'strands'] as const) skip.add(p); await run('finish alone', 0, 1920, 1080, 14); skip.clear();
  for (let i = 0; i < 4; i++) { vista.redraw = [i]; await run(`with slice ${i} of the shadow drawn anew`, 0, 1920, 1080, 12); } vista.redraw = [];
  for (let i = 1; i < PLACES.length; i++) await run('all', i, 1920, 1080, 12);
  out.wrong = wrong; out.done = true; console.log('BENCH', JSON.stringify(out));
}
