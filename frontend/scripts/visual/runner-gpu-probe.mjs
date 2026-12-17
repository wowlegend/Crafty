#!/usr/bin/env node
/**
 * runner-gpu-probe.mjs — does THIS machine's browser draw on a GPU? Measured, never assumed.
 *
 * Why it exists: the cloud sessions and the Ubuntu CI runners have no GPU, so every look change landed unseen
 * (DECISIONS item 600's owed frames). A CI runner can only stand in for Kevin's Mac if its Chromium reaches a hardware
 * renderer, and the renderer string alone can name a device the browser then rasterises on the CPU. So per launch
 * candidate (_lookbook.mjs CHROMIUM_CANDIDATES) this records the WebGL 2 renderer, the WebGPU adapter (and whether it
 * is the fallback adapter), and a fill-rate benchmark: a heavy fragment shader over 1280x800, timed with a finish()
 * readback. SwiftShader on a CI runner's few cores takes on the order of a second per frame of it; a GPU, milliseconds.
 *
 * It measures on an http://127.0.0.1 page it serves itself, not about:blank: navigator.gpu exists only in a secure
 * context, and a top-level about:blank is not one, so an about:blank probe reads "absent" on a machine that has WebGPU.
 * WebGPU is asked twice per candidate, with the flags lookbook.mjs --renderer webgpu launches with
 * (WEBGPU_LAUNCH_ARGS) and with those alone, so a run shows whether the GPU blocklist is what stands in the way.
 *
 * An INSTRUMENT: it prints JSON (and writes it to --json) and judges nothing. Exit 0 always, unless Playwright fails.
 * Usage: node scripts/visual/runner-gpu-probe.mjs [--json <path>]
 */
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import os from 'node:os';
import { createServer } from 'node:http';
import { CHROMIUM_CANDIDATES, WEBGPU_LAUNCH_ARGS, classifyRenderer } from './_lookbook.mjs';

const jsonAt = process.argv.indexOf('--json');
const JSON_OUT = jsonAt > 0 ? process.argv[jsonAt + 1] : null;

// Runs in the page; self-contained.
async function measure() {
  const out = { secureContext: window.isSecureContext };
  const c = document.createElement('canvas');
  c.width = 1280; c.height = 800;
  const gl = c.getContext('webgl2', { antialias: false });
  if (!gl) out.webgl2 = 'none';
  else {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    out.renderer = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    out.vendor = ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR);
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, '#version 300 es\nin vec2 a;void main(){gl_Position=vec4(a,0,1);}'));
    // 200 iterations of trig per pixel: about 1 GFLOP a frame at 1280x800, cheap for any GPU, slow on a CPU.
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, `#version 300 es
precision highp float;out vec4 o;uniform float t;
void main(){vec2 u=gl_FragCoord.xy/vec2(1280.,800.);float v=0.;
for(int i=0;i<200;i++){v+=sin(u.x*float(i)+t)*cos(u.y*float(i)-t);}o=vec4(fract(v),u,1.);}`));
    gl.linkProgram(p); gl.useProgram(p);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const px = new Uint8Array(4);
    const frame = (t) => { gl.uniform1f(gl.getUniformLocation(p, 't'), t); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
    frame(0); // warm: compile and first upload
    const ms = [];
    const until = performance.now() + 8000;
    for (let i = 1; i <= 20 && performance.now() < until; i++) { const s = performance.now(); frame(i); ms.push(performance.now() - s); }
    ms.sort((x, y) => x - y);
    out.fillFrames = ms.length;
    out.fillMedianMs = ms.length ? Math.round(ms[ms.length >> 1] * 10) / 10 : null;
  }
  if (navigator.gpu) {
    try {
      const a = await navigator.gpu.requestAdapter();
      out.webgpu = a ? { vendor: a.info?.vendor, architecture: a.info?.architecture, description: a.info?.description, fallback: a.info?.isFallbackAdapter ?? a.isFallbackAdapter ?? null } : 'no adapter';
    } catch (e) { out.webgpu = `error: ${e.message}`; }
  } else out.webgpu = 'navigator.gpu absent';
  return out;
}

// Runs in the page: the WebGPU adapter alone, for the second launch.
async function adapterOnly() {
  if (!window.isSecureContext) return 'not a secure context';
  if (!navigator.gpu) return 'navigator.gpu absent';
  try {
    const a = await navigator.gpu.requestAdapter();
    return a ? { vendor: a.info?.vendor, architecture: a.info?.architecture, description: a.info?.description, fallback: a.info?.isFallbackAdapter ?? a.isFallbackAdapter ?? null } : 'no adapter';
  } catch (e) { return `error: ${e.message}`; }
}

const server = createServer((_, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><title>gpu probe</title>'); });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const PAGE = `http://127.0.0.1:${server.address().port}/`;

const report = { host: { platform: process.platform, arch: process.arch, cpus: os.cpus().length, model: os.cpus()[0]?.model, memGB: Math.round(os.totalmem() / 2 ** 30) }, candidates: [] };
for (const cand of CHROMIUM_CANDIDATES) {
  let b = null;
  const row = { id: cand.id };
  try {
    b = await chromium.launch({ ...cand.launch, args: [...(cand.launch.args || []), '--enable-unsafe-webgpu'] });
    const page = await b.newPage();
    await page.goto(PAGE);
    Object.assign(row, await page.evaluate(measure));
    row.gpu = classifyRenderer(row.renderer);
    const g = await b.newPage();
    await g.goto('chrome://gpu').catch(() => {});
    row.gpuStatus = await g.evaluate(() => (document.body?.innerText || '').split('\n').filter((l) => /Canvas:|WebGL|WebGPU|Rasterization|Compositing|GL_RENDERER|ANGLE/i.test(l)).slice(0, 14)).catch(() => []);
  } catch (e) {
    row.error = String(e.message || e).split('\n')[0];
  } finally {
    await b?.close().catch(() => {});
  }
  let w = null;
  try {
    w = await chromium.launch({ ...cand.launch, args: [...(cand.launch.args || []), ...WEBGPU_LAUNCH_ARGS] });
    const page = await w.newPage();
    await page.goto(PAGE);
    row.webgpuLookbookFlags = await page.evaluate(adapterOnly);
  } catch (e) {
    row.webgpuLookbookFlags = `error: ${String(e.message || e).split('\n')[0]}`;
  } finally {
    await w?.close().catch(() => {});
  }
  report.candidates.push(row);
}
server.close();
const text = JSON.stringify(report, null, 2);
console.log(text);
if (JSON_OUT) writeFileSync(JSON_OUT, text);
