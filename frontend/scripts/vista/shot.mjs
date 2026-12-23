#!/usr/bin/env node
/**
 * Draws the vista (src/vista) with no browser and no graphics card, from the reference cameras:
 *   node scripts/vista/shot.mjs --pack <dir> --cams <dir of .json> --only hero,path --size 1280 --n 8 --out <dir>
 * For each camera a .npy of the raw light (height, width, 3, float32) and a .png with the page's own finish: the mean of n frames that
 * differ by less than a pixel.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';

const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; };
const APP = new URL('../../', import.meta.url).pathname, from = createRequire(join(APP, 'node_modules/.cache/crafty-draw/x.js')), load = async (n) => import(pathToFileURL(from.resolve(n)).href);
const webgpu = await load('webgpu'), { default: sharp } = await load('sharp'); Object.assign(globalThis, webgpu.globals);
const gpu = webgpu.create([]), adapter = await gpu.requestAdapter(); globalThis.keep = [gpu, adapter]; // swept up mid-run otherwise, and the card's threads with them
const { need, Stage } = await import('../../src/vista/stage.ts'), { loadPack } = await import('../../src/vista/load.ts');
const device = await adapter.requestDevice(need(adapter)); let bad = 0; device.addEventListener('uncapturederror', (e) => { if (bad++ < 6) console.error('GPU:', e.error.message.slice(0, 1800)); });
const P = opt('pack', process.env.VISTA_PACK ?? join(APP, 'public/vista')), C = opt('cams', process.env.VISTA_REF ?? 'ref'), OUT = opt('out', process.env.VISTA_OUT ?? '.'), W = Number(opt('size', 1280)), N = Number(opt('n', 4));
let t = performance.now(); const lap = (s) => { console.log(s, Math.round(performance.now() - t), 'ms'); t = performance.now(); };
const pack = await loadPack(async (f) => { const b = readFileSync(join(P, f)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); }, async (b) => { const { data, info } = await sharp(Buffer.from(b)).ensureAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true }); return { w: info.width, h: info.height, rgba: new Uint8Array(data) }; });
const stage = new Stage(device, pack, 'rgba8unorm'); if (opt('set')) Object.assign(stage.vista.set, JSON.parse(opt('set'))); for (const s of (opt('skip') ?? '').split(',')) if (s) stage.vista.skip.add(s); stage.scale = Number(opt('scale', 1)); stage.crisp = Number(opt('crisp', stage.crisp)); stage.parts = Number(opt('parts', 1)); await device.queue.onSubmittedWorkDone(); if (bad) process.exit(1); lap('ready');
const warm = Number(opt('air', 24)); stage.vista.set.airSteps = 0;
const HALF = Float32Array.from({ length: 65536 }, (_, h) => { const e = (h >> 10) & 31, f = h & 1023; return (h & 0x8000 ? -1 : 1) * (e === 0 ? f * 2 ** -24 : e === 31 ? NaN : (1 + f / 1024) * 2 ** (e - 15)); });
const read = async (texture, w, h, px) => {
  const row = Math.ceil(w * px / 256) * 256, back = device.createBuffer({ size: row * h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), e = device.createCommandEncoder(); e.copyTextureToBuffer({ texture }, { buffer: back, bytesPerRow: row }, [w, h]); device.queue.submit([e.finish()]);
  await back.mapAsync(GPUMapMode.READ); const all = new Uint8Array(back.getMappedRange()), out = new Uint8Array(w * h * px); for (let y = 0; y < h; y++) out.set(all.subarray(y * row, y * row + w * px), y * w * px); back.destroy(); return out;
};
for (const name of opt('only', 'hero').split(',')) {
  const c = JSON.parse(readFileSync(join(C, `${name}.json`), 'utf8')), H = Math.round(W * c.h / c.w), b2t = (p) => [p[0], p[2], -p[1]], view = { eye: b2t(c.position), at: b2t(c.target), fov: 2 * Math.atan(18 * c.h / c.w / c.lens), ...(c.shift ? { shift: c.shift } : {}) };
  const out = device.createTexture({ size: [W, H], format: 'rgba8unorm', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC }); let light; stage.restart();
  if (warm && !stage.vista.air.done) { { const e = device.createCommandEncoder(); stage.draw(e, view, 16, 10, out.createView(), true); device.queue.submit([e.finish()]); } const kept = opt('keep-air'), air = stage.vista.air; if (kept && existsSync(kept)) { air.put(readFileSync(kept)); air.done = warm; } while (stage.vista.air.done < warm) { const e = device.createCommandEncoder(); for (let k = 0; k < 4; k++) stage.vista.air.step(e); device.queue.submit([e.finish()]); await device.queue.onSubmittedWorkDone(); } if (kept && !existsSync(kept)) writeFileSync(kept, await air.take()); stage.restart(); lap(`air, ${warm} sweeps`); }
  // --walk side|ahead|turn|stand: N frames of a sixtieth of a second each, moving, after a while for everything to be drawn once
  const walk = opt('walk'), eye0 = [...view.eye], at0 = [...view.at], ahead = [at0[0] - eye0[0], at0[2] - eye0[2]], len = Math.hypot(...ahead), fx = ahead[0] / len, fz = ahead[1] / len, settle = walk ? Number(opt('settle', 24)) : 0, shown = [];
  const pose = (t) => { if (walk === 'turn') { const a = t * 1.2, c = Math.cos(a), s = Math.sin(a), x = at0[0] - eye0[0], z = at0[2] - eye0[2]; view.at = [eye0[0] + x * c - z * s, at0[1], eye0[2] + x * s + z * c]; } else if (walk !== 'stand') { const k = t * 2.2, dx = walk === 'side' ? -fz * k : fx * k, dz = walk === 'side' ? fx * k : fz * k; view.eye = [eye0[0] + dx, eye0[1], eye0[2] + dz]; view.at = [at0[0] + dx, at0[1], at0[2] + dz]; } };
  for (let i = 0; i < N + settle; i++) {
    if (walk) { pose(Math.max(0, i - settle + 1) / 60); stage.vista.time = i / 60; } const e = device.createCommandEncoder(); light = stage.draw(e, view, W, H, out.createView(), !walk); device.queue.submit([e.finish()]); await device.queue.onSubmittedWorkDone();
    if (opt('film') && i >= settle) await sharp(Buffer.from(await read(out, W, H, 4)), { raw: { width: W, height: H, channels: 4 } }).removeAlpha().jpeg({ quality: 92 }).toFile(join(OUT, `f${String(i - settle).padStart(4, '0')}.jpg`));
    if (walk && i >= settle) shown.push([stage.vista.stats.fresh, Object.values(await stage.vista.leaves(true)).reduce((a, b) => a + b, 0) * (stage.vista.stats.fresh ? 1 : 0), stage.vista.stats.leafy]);
  }
  if (walk) { const mean = (k) => Math.round(shown.reduce((a, b) => a + b[k], 0) / shown.length); console.log(`${walk}: stand-ins drawn anew a frame ${mean(0)}, their triangles ${mean(1)}, most ${Math.max(...shown.map((q) => q[1]))}; drawn leaf by leaf ${mean(2)}`); }
  // what the moving picture should have been: the same moment, held still until it is whole. How far off it is, and how much of the fine detail it has
  const held = Number(opt('truth', 0)); if (walk && held) {
    const got = await read(out, W, H, 4), save = (d, n) => sharp(Buffer.from(d), { raw: { width: W, height: H, channels: 4 } }).removeAlpha().png({ compressionLevel: 3 }).toFile(join(OUT, n)); stage.restart(); stage.vista.time = stage.vista.time - 1e-9; for (let i = 0; i < held; i++) { const e = device.createCommandEncoder(); stage.draw(e, view, W, H, out.createView(), true); device.queue.submit([e.finish()]); await device.queue.onSubmittedWorkDone(); }
    const want = await read(out, W, H, 4); let off = 0, a = 0, b = 0; for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const o = (y * W + x) * 4 + 1; let g = 0, h = 0; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const q = o + (v * W + u) * 4; g += got[q]; h += want[q]; } off += Math.abs(g - h) / 9; a += Math.abs(got[o] * 9 - g) / 9; b += Math.abs(want[o] * 9 - h) / 9; }
    await save(got, 'moving.png'); await save(want, 'truth.png'); console.log(`TRUTH off by ${(off / W / H).toFixed(2)} of 255, detail ${(a / b).toFixed(3)} of what it should be`);
  }
  const raw = new Uint16Array((await read(light, W, H, 8)).buffer), f = new Float32Array(W * H * 3); for (let i = 0; i < W * H; i++) for (let k = 0; k < 3; k++) f[i * 3 + k] = HALF[raw[i * 4 + k]];
  const head = `{'descr': '<f4', 'fortran_order': False, 'shape': (${H}, ${W}, 3), }`, pad = ' '.repeat(63 - (10 + head.length) % 64);
  writeFileSync(join(OUT, `${name}.npy`), Buffer.concat([Buffer.from([0x93, 78, 85, 77, 80, 89, 1, 0]), Buffer.from(new Uint16Array([head.length + pad.length + 1]).buffer), Buffer.from(`${head}${pad}\n`), Buffer.from(f.buffer)]));
  await sharp(Buffer.from(await read(out, W, H, 4)), { raw: { width: W, height: H, channels: 4 } }).removeAlpha().png({ compressionLevel: 3 }).toFile(join(OUT, `${name}.png`)); out.destroy(); lap(`${name} ${W}x${H} x${N} ${JSON.stringify({ ...stage.vista.stats, ...await stage.vista.leaves(), fresh: Object.values(await stage.vista.leaves(true)).reduce((a, b) => a + b, 0) })} ${bad ? `${bad} GPU errors` : ''}`);
}
process.exit(bad ? 1 : 0);
