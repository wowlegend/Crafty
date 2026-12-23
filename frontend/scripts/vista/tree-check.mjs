// tree-check.mjs: what the card really holds when it draws a tree, read back from it, for a tree that stands torn on the Mac and nowhere else.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { delay, launch, openPlay, serveBuild, settle } from '../perf/_page.mjs';

const POSES = { lane: { position: [14, 52.1, 30], lookAt: [0, 52.5, 0] }, jungle: { position: [60, 55.4, 0], lookAt: [80, 56, 10] }, field: { position: [52, 50.02, 88], lookAt: [70, 49, 60] } };
const out = process.argv[2] ?? '../vista-out';
mkdirSync(out, { recursive: true });

function note() {
  const wrap = (proto, name, make) => { const own = proto[name]; proto[name] = make(own); };
  const T = window.__trees = { on: false, draws: [] };
  wrap(GPUDevice.prototype, 'createBuffer', (own) => function createBuffer(d) { return own.call(this, d.usage & 1 ? d : { ...d, usage: d.usage | 4 }); });
  const entries = new WeakMap(), state = new WeakMap(), of = (p) => state.get(p) ?? state.set(p, { groups: [], vertex: [], index: null, pipe: null }).get(p);
  wrap(GPUDevice.prototype, 'createBindGroup', (own) => function createBindGroup(d) { const g = own.call(this, d); entries.set(g, [...d.entries]); return g; });
  wrap(GPUDevice.prototype, 'createRenderPipeline', (own) => function createRenderPipeline(d) { const { label } = d, p = own.call(this, d); p.__name = label; return p; });
  wrap(GPUDevice.prototype, 'createRenderPipelineAsync', (own) => async function createRenderPipelineAsync(d) { const { label } = d, p = await own.call(this, d); p.__name = label; return p; });
  const R = GPURenderPassEncoder.prototype, setVertex = R.setVertexBuffer;
  wrap(R, 'setPipeline', (own) => function setPipeline(p) { of(this).pipe = p; return own.call(this, p); });
  wrap(R, 'setBindGroup', (own) => function setBindGroup(i, g, ...a) { of(this).groups[i] = g; return own.call(this, i, g, ...a); });
  wrap(R, 'setVertexBuffer', (own) => function setVertexBuffer(i, b, ...a) { of(this).vertex[i] = [b, a[0] ?? 0]; return own.call(this, i, b, ...a); });
  wrap(R, 'setIndexBuffer', (own) => function setIndexBuffer(b, f, ...a) { of(this).index = [b, f]; return own.call(this, b, f, ...a); });
  wrap(R, 'drawIndexed', (own) => function drawIndexed(...a) {
    const s = of(this), trees = /trees/.test(s.pipe?.__name ?? '');
    if (T.offsets && trees && a[3]) { // the same draw with its vertices found by where the buffers start, and not by a base
      const { gl, scene } = window.__craftyLookbook.three(), { attributes } = scene.getObjectByName('trees').geometry, [, , , base] = a;
      for (const [name, stride] of [['position', 20], ['facing', 16]]) { const { buffer } = gl.backend.get(attributes[name].data), i = s.vertex.findIndex((v) => v?.[0] === buffer); if (i >= 0) { setVertex.call(this, i, buffer, base * stride); T.moved = (T.moved ?? 0) + 1; } else T.missed = (T.missed ?? 0) + 1; }
      const r = own.call(this, a[0], a[1], a[2], 0, a[4]);
      for (const name of ['position', 'facing']) { const { buffer } = gl.backend.get(attributes[name].data), i = s.vertex.findIndex((v) => v?.[0] === buffer); if (i >= 0) setVertex.call(this, i, buffer, 0); }
      return r;
    }
    if (T.on && /trees \(node\)/.test(s.pipe?.__name ?? '')) T.draws.push({ a, name: s.pipe.__name, groups: s.groups.map((g) => (entries.get(g) ?? []).filter((e) => e.resource?.buffer).map((e) => ({ binding: e.binding, buffer: e.resource.buffer, offset: e.resource.offset ?? 0, size: e.resource.size }))), vertex: [...s.vertex], index: s.index });
    return own.apply(this, a);
  });
}
/** IN THE PAGE: one frame's trees, and what lay in their buffers. */
async function read() {
  const T = window.__trees, { gl, scene } = window.__craftyLookbook.three(), { device } = gl.backend;
  T.draws = []; T.on = true;
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  window.__pp.hold(); T.on = false;
  await device.queue.onSubmittedWorkDone();
  const got = new Map(), pull = async (b) => {
    if (got.has(b)) return got.get(b);
    const to = device.createBuffer({ size: b.size, usage: 9 }), e = device.createCommandEncoder();
    e.copyBufferToBuffer(b, 0, to, 0, b.size); device.queue.submit([e.finish()]); await to.mapAsync(1);
    const bytes = to.getMappedRange().slice(0); to.destroy(); got.set(b, bytes); return bytes;
  };
  const mesh = scene.getObjectByName('trees'), geo = mesh.geometry, said = { all: T.draws.length, pieces: [...mesh.pieces.list.slice(0, mesh.pieces.count * 5)], groups: [], draws: [], same: {} };
  // The page's own arrays against the card's.
  for (const [name, a] of [['position', geo.attributes.position.data], ['facing', geo.attributes.facing.data], ['treeAt', geo.attributes.treeAt.data], ['index', geo.index]]) {
    const card = new Uint8Array(await pull(gl.backend.get(a).buffer)), page = new Uint8Array(a.array.buffer, a.array.byteOffset, a.array.byteLength); let off = 0, first = -1;
    for (let i = 0; i < page.length; i++) if (card[i] !== page[i]) { off++; if (first < 0) first = i; }
    said.same[name] = { bytes: page.length, card: card.length, off, first };
  }
  const last = T.draws.slice(-mesh.pieces.count);
  for (const d of last) {
    const [count, n, first, base, from] = d.a, vb = [];
    for (const [b, o] of d.vertex) vb.push([new Float32Array(await pull(b), o & ~3), b.size]);
    const index = new Uint32Array(await pull(d.index[0]), first * 4, count); let hi = 0; for (const i of index) hi = Math.max(hi, i);
    const place = vb.find(([, size]) => size === geo.attributes.position.data.array.byteLength)?.[0], list = vb.find(([, size]) => size === geo.attributes.treeAt.data.array.byteLength)?.[0];
    let far = 0; if (place) for (const i of index) for (let k = 0; k < 3; k++) far = Math.max(far, Math.abs(place[(base + i) * 5 + k]));
    said.draws.push({ a: d.a, name: d.name, format: d.index[1], sizes: vb.map((v) => v[1]), order: d.vertex.map(([b]) => ['position', 'facing', 'treeAt'].find((k) => gl.backend.get(geo.attributes[k].data).buffer === b) ?? 'other'), hi, far: +far.toFixed(2), rows: list ? Array.from({ length: Math.min(n, 3) }, (_, i) => [...list.slice((from + i) * 12, (from + i) * 12 + 12)].map((v) => +v.toFixed(3))) : null });
  }
  if (last[0]) for (const g of last.at(-1).groups) for (const e of g) said.groups.push({ at: e.offset, size: e.size, floats: [...new Float32Array(await pull(e.buffer.gpu ?? e.buffer), e.offset, Math.min(96, (e.size ?? 256) / 4))].map((v) => +v.toPrecision(5)) });
  window.__pp.go();
  return said;
}

const server = await serveBuild(resolve(join(import.meta.dirname, '../../build')));
let browser;
try {
  browser = await launch({});
  const p = await openPlay(browser, server.url, { viewport: { width: 1280, height: 800 }, dpr: 1, tier: 'high', before: note });
  for (const [name, pose] of Object.entries(POSES)) {
    await p.page.evaluate((at) => { window.__craftyLookbook.setCycle(0.2); window.__craftyLookbook.pose(at); }, pose);
    await delay(5000); await settle(p, 20000);
    const said = await p.page.evaluate(read);
    writeFileSync(join(out, `${name}.json`), JSON.stringify(said));
    console.log('TREES', name, JSON.stringify({ ...said, pieces: said.pieces.length / 5, draws: said.draws.slice(0, 12) }).slice(0, 6000));
    await p.page.screenshot({ path: join(out, `${name}.png`) });
    await p.page.evaluate(() => { window.__trees.offsets = true; });
    await delay(2500);
    await p.page.screenshot({ path: join(out, `${name}-by-offset.png`) });
    console.log('MOVED', name, JSON.stringify(await p.page.evaluate(() => { const t = window.__trees; t.offsets = false; const n = [t.moved, t.missed]; t.moved = t.missed = 0; return n; })));
  }
  console.log('errors', JSON.stringify(p.errors));
} finally { await browser?.close(); server.close(); }
process.exit(0);
