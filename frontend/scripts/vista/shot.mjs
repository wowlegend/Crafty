#!/usr/bin/env node
/**
 * Draws the vista (src/vista) with no browser and no graphics card, from the reference cameras, as raw light:
 *   node scripts/vista/shot.mjs --pack <dir> --cams <dir of .json> --only hero,path --size 1280 --n 8 --out <dir>
 * One .npy (height, width, 3, float32) a camera, the mean of n frames that differ by less than a pixel.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';

const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; };
const APP = new URL('../../', import.meta.url).pathname, from = createRequire(join(APP, 'node_modules/.cache/crafty-draw/x.js'));
const webgpu = await import(pathToFileURL(from.resolve('webgpu')).href);
Object.assign(globalThis, webgpu.globals);
const gpu = webgpu.create([]), adapter = await gpu.requestAdapter(), L = adapter.limits; globalThis.keep = [gpu, adapter]; // swept up mid-run otherwise, and the card's threads with them
const device = await adapter.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: L.maxStorageBufferBindingSize, maxBufferSize: L.maxBufferSize, maxStorageBuffersPerShaderStage: L.maxStorageBuffersPerShaderStage } });
let bad = 0; device.addEventListener('uncapturederror', (e) => { if (bad++ < 6) console.error('GPU:', e.error.message.slice(0, 1800)); });
const { Vista, HDR } = await import('../../src/vista/engine.ts');
const P = opt('pack', process.env.VISTA_PACK ?? join(APP, 'public/vista')), json = (f) => JSON.parse(readFileSync(join(P, f), 'utf8')), bin = (f) => { const b = readFileSync(join(P, f)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
let t = performance.now(); const lap = (s) => { console.log(s, Math.round(performance.now() - t), 'ms'); t = performance.now(); };
const vista = new Vista(device, { plants: json('plants.json'), plantsBin: bin('plants.bin'), parts: json('meshes.json'), partsBin: bin('meshes.bin'), tex: json('tex.json'), texBin: bin('tex.bin') }); lap('built');
if (opt('set')) Object.assign(vista.set, JSON.parse(opt('set')));
const C = opt('cams', process.env.VISTA_REF ?? 'ref'), W = Number(opt('size', 1280)), N = Number(opt('n', 4)), OUT = opt('out', process.env.VISTA_OUT ?? '.');
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
const half = (h) => { const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, f = h & 1023; return s * (e === 0 ? f * 2 ** -24 : e === 31 ? (f ? NaN : Infinity) : (1 + f / 1024) * 2 ** (e - 15)); }, HALF = Float32Array.from({ length: 65536 }, (_, i) => half(i));
for (const name of opt('only', 'hero').split(',')) {
  const c = JSON.parse(readFileSync(join(C, `${name}.json`), 'utf8')), H = Math.round(W * c.h / c.w), b2t = (p) => [p[0], p[2], -p[1]];
  const U = GPUTextureUsage, colour = device.createTexture({ size: [W, H], format: HDR, usage: U.RENDER_ATTACHMENT | U.COPY_SRC | U.TEXTURE_BINDING }), depth = device.createTexture({ size: [W, H], format: 'depth32float', usage: U.RENDER_ATTACHMENT });
  const row = Math.ceil(W * 8 / 256) * 256, back = device.createBuffer({ size: row * H, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), sum = new Float32Array(W * H * 3);
  for (let i = 0; i < N; i++) {
    vista.render({ eye: b2t(c.position), at: b2t(c.target), fov: 2 * Math.atan(18 * c.h / c.w / c.lens), jitter: [halton(i + 1, 2) - .5, halton(i + 1, 3) - .5] }, colour.createView(), depth.createView(), W, H);
    const e = device.createCommandEncoder(); e.copyTextureToBuffer({ texture: colour }, { buffer: back, bytesPerRow: row }, [W, H]); device.queue.submit([e.finish()]); await back.mapAsync(GPUMapMode.READ); const px = new Uint16Array(back.getMappedRange());
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let k = 0; k < 3; k++) sum[(y * W + x) * 3 + k] += HALF[px[y * row / 2 + x * 4 + k]] / N; back.unmap();
  }
  const head = `{'descr': '<f4', 'fortran_order': False, 'shape': (${H}, ${W}, 3), }`, pad = ' '.repeat(63 - (10 + head.length) % 64), h = Buffer.concat([Buffer.from([0x93, 78, 85, 77, 80, 89, 1, 0]), Buffer.from(new Uint16Array([head.length + pad.length + 1]).buffer), Buffer.from(`${head}${pad}\n`)]);
  writeFileSync(join(OUT, `${name}.npy`), Buffer.concat([h, Buffer.from(sum.buffer)])); lap(`${name} ${W}x${H} x${N} ${JSON.stringify(vista.stats)} ${bad ? `${bad} GPU errors` : ''}`);
}
process.exit(bad ? 1 : 0);
