import { Clock } from './clock.ts';
import type { View } from './engine.ts';
import { loadPack } from './load.ts';
import { need, Stage } from './stage.ts';
import { Walker, PLACES } from './walk.ts';
import { bench, film, titleBench } from './bench.ts';

/** The page round the vista: brings the files, walks, and puts Blender's own picture of a place one key away. */
const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = el<HTMLCanvasElement>('view'), words = el('words'), bar = el('bar').firstElementChild as HTMLElement, say = el('say'), foot = el('foot'), count = el('count'), blender = el<HTMLImageElement>('blender');
const ask = new URLSearchParams(location.search), at = ask.get('pack') ?? '/vista/';

async function picture(file: ArrayBuffer) {
  const b = await createImageBitmap(new Blob([file]), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), c = new OffscreenCanvas(b.width, b.height).getContext('2d', { willReadFrequently: true })!; c.drawImage(b, 0, 0);
  const d = c.getImageData(0, 0, b.width, b.height); return { w: b.width, h: b.height, rgba: new Uint8Array(d.data.buffer) };
}
const SIZE = 64e6; let brought = 0;
async function get(name: string): Promise<ArrayBuffer> {
  const r = await fetch(at + name); if (!r.ok || !r.body) throw new Error(`${name}: ${r.status}`); const bits: Uint8Array<ArrayBuffer>[] = [];
  for (const reader = r.body.getReader(); ;) { const { done, value } = await reader.read(); if (done) break; bits.push(value); brought += value.length; bar.style.width = `${Math.min(100, brought / SIZE * 100)}%`; }
  return new Blob(bits).arrayBuffer();
}

async function start() {
  if (ask.get('bench') === 'title') { words.textContent = 'Timing the title'; await titleBench(); return; }
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' }); if (!adapter) { words.textContent = 'This needs a browser with WebGPU: a current Chrome, Edge or Safari on a computer.'; return; }
  const device = await adapter.requestDevice(need(adapter)); void device.lost.then((l) => { if (l.reason !== 'destroyed') { console.error(`the card stopped: ${l.reason} ${l.message}`); Object.assign(window, { __bench: { failed: l.message || l.reason } }); words.textContent = 'The graphics card stopped. Reload the page to go back in.'; say.hidden = false; } });
  const wrong: string[] = []; device.addEventListener('uncapturederror', (e) => { if (wrong.push(e.error.message) < 5) console.error(e.error.message); });
  const pack = await loadPack(get, picture); words.textContent = 'Planting it'; await new Promise((f) => setTimeout(f, 30));
  const format = navigator.gpu.getPreferredCanvasFormat(), surface = canvas.getContext('webgpu')!; surface.configure({ device, format, alphaMode: 'opaque' });
  const stage = new Stage(device, pack, format), clock = device.features.has('timestamp-query') ? new Clock(device) : null, walker = new Walker(canvas, pack.floor); stage.scale = Number(ask.get('fine') ?? 0.6); stage.parts = Number(ask.get('parts') ?? 2); let paused = ask.has('still');
  if (ask.has('film')) { stage.vista.set.airSteps = 8; await film({ device, adapter, stage, clock, surface, canvas, wrong }); return; }
  if (ask.has('bench')) { words.textContent = 'Timing it'; await bench({ device, adapter, stage, clock, surface, canvas, wrong }, ask.get('bench') || 'card'); return; }

  const buttons = PLACES.map((p, i) => { const b = document.createElement('button'); b.textContent = p.label; b.onclick = () => { walker.go(i); show(false); }; foot.append(b); return b; });
  const other = document.createElement('button'); other.textContent = 'Blender\u2019s picture (C)'; other.onclick = () => show(blender.style.visibility !== 'visible'); foot.append(other);
  const hint = document.createElement('span'); hint.textContent = matchMedia('(pointer: coarse)').matches ? 'Left thumb walks, right thumb looks' : 'WASD walks, drag looks, Shift runs'; foot.append(hint);
  /** Blender drew these places from these very spots, so its picture lies over the live one point for point. */
  function show(on: boolean) { paused = on || ask.has('still'); if (on) { walker.go(walker.place); blender.src = `${at}blender-${PLACES[walker.place].name}.webp`; } blender.style.visibility = on ? 'visible' : 'hidden'; other.setAttribute('aria-pressed', String(on)); }
  addEventListener('keydown', (e) => { if (e.repeat) return; if (e.code === 'KeyC') show(blender.style.visibility !== 'visible'); else if (/^Digit[1-9]$/.test(e.code) && PLACES[Number(e.code[5]) - 1]) { walker.go(Number(e.code[5]) - 1); show(false); } });

  let last = performance.now(), before = '', shown = 0; const times: number[] = []; let scale = Number(ask.get('scale') ?? 0);
  function frame(now: number) {
    requestAnimationFrame(frame); const dt = Math.min(0.1, (now - last) / 1000); times.push(now - last); if (times.length > 60) times.shift(); last = now; walker.step(dt); if (!paused) stage.vista.time += dt;
    const box = [canvas.clientWidth * devicePixelRatio, canvas.clientHeight * devicePixelRatio], fit = scale || Math.min(1, Math.sqrt(2560 * 1440 / (box[0] * box[1]))), w = Math.max(8, Math.round(box[0] * fit)), h = Math.max(8, Math.round(box[1] * fit)); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; before = ''; }
    const view: View = walker.view(w / h), key = JSON.stringify(view), still = key === before && paused; before = key; if (still && stage.steady.depthOf > 400) return;
    clock?.start(); const enc = device.createCommandEncoder(); stage.draw(enc, view, w, h, surface.getCurrentTexture().createView(), still, clock?.stamp); const back = clock?.finish(enc); device.queue.submit([enc.finish()]); back?.();
    if (now - shown > 500) { shown = now; const f = clock?.frames.at(-1), mean = times.reduce((a, b) => a + b, 0) / times.length; count.textContent = `${Math.round(1000 / mean)} frames a second${f ? `\n${f.whole.toFixed(1)} ms on the card` : ''}\n${w} x ${h}`; }
  }
  buttons[0].focus({ preventScroll: true }); requestAnimationFrame((n) => { last = n; frame(n); }); say.hidden = true;
  Object.assign(window, { __vista: { stage, walker, clock, device } });
}
start().catch((e: unknown) => { words.textContent = 'Something broke while bringing the meadow. Reload the page to try again.'; console.error(e); Object.assign(window, { __bench: { failed: String(e) } }); });
