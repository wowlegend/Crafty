// _gpuPasses.mjs — what each render pass of a frame costs on the graphics card, from outside the game: play-perf.mjs
// --passes. Read with WebGPU's own timestamps, or on a card without them (the Mac runner's) by when the card says that
// each submit is done: three submits its passes one by one, so what lies between two of those is one pass. The page then
// draws a frame only once the card has finished the one before, or the first pass would answer for the whole queue. Coarse
// in one frame, fair over a few hundred.

/** IN THE PAGE, before the game: stamps every render pass of one frame at a time once window.__passes.on is set. */
export function stampPasses() {
  if (typeof GPUDevice === 'undefined') return;
  const MOST = 2000;
  const P = window.__passes = { on: false, frames: 0, by: {}, why: 'no device asked for' };
  let device = null, set = null, out, free = true, open = null;
  const wrap = (proto, name, make) => { const own = proto[name]; proto[name] = make(own); };
  wrap(GPUAdapter.prototype, 'requestDevice', (own) => async function requestDevice(...a) {
    const d = await own.apply(this, a);
    device = d; P.why = null;
    P.by = {};
    if (!d.features.has('timestamp-query')) { P.how = 'by when each submit was done'; return d; }
    set = d.createQuerySet({ type: 'timestamp', count: MOST });
    out = d.createBuffer({ size: MOST * 8, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
    return d;
  });
  const sizeOf = new WeakMap(), of = new WeakMap(), within = new WeakMap(); // a texture by its view, a note by its pass, notes by encoder and command buffer
  wrap(GPUTexture.prototype, 'createView', (own) => function createView(...a) { const v = own.apply(this, a); sizeOf.set(v, this); return v; });
  wrap(GPUDevice.prototype, 'createRenderPipeline', (own) => function createRenderPipeline(d) { const p = own.call(this, d); try { p.label ||= d.label; } catch { /* sealed */ } return p; });
  wrap(GPUCommandEncoder.prototype, 'beginRenderPass', (own) => function beginRenderPass(d) {
    if (!open || open.length * 2 + 2 > MOST || d.timestampWrites) return own.call(this, d);
    const at = d.colorAttachments?.filter(Boolean)[0]?.view ?? d.depthStencilAttachment?.view, t = sizeOf.get(at);
    const note = { size: t ? `${Math.max(1, t.width)}x${Math.max(1, t.height)}` : '?', targets: d.colorAttachments?.filter(Boolean).length ?? 0, draws: 0, first: '' };
    const i = open.push(note) - 1;
    (within.get(this) ?? within.set(this, []).get(this)).push(note);
    const pass = set === null ? own.call(this, d) : own.call(this, { colorAttachments: d.colorAttachments, depthStencilAttachment: d.depthStencilAttachment, occlusionQuerySet: d.occlusionQuerySet, label: d.label, timestampWrites: { querySet: set, beginningOfPassWriteIndex: i * 2, endOfPassWriteIndex: i * 2 + 1 } });
    of.set(pass, note);
    return pass;
  });
  wrap(GPURenderPassEncoder.prototype, 'setPipeline', (own) => function setPipeline(p) { const n = of.get(this); if (n && !n.first) n.first = p.label.replace(/^renderPipeline_|_\d+$/g, ''); return own.call(this, p); });
  for (const k of ['draw', 'drawIndexed']) wrap(GPURenderPassEncoder.prototype, k, (own) => function counted(...a) { const n = of.get(this); if (n) n.draws += 1; return own.apply(this, a); });
  wrap(GPUCommandEncoder.prototype, 'finish', (own) => function finish(...a) { const b = own.apply(this, a), n = within.get(this); if (n) within.set(b, n); return b; });
  wrap(GPUQueue.prototype, 'submit', (own) => function submit(list) {
    own.call(this, list);
    const notes = set === null && open ? list.flatMap((b) => within.get(b) ?? []) : [];
    if (notes.length === 0) return;
    const from = performance.now();
    busy = true;
    for (const n of notes) n.done = null;
    notes[0].done = this.onSubmittedWorkDone().then(() => [from, performance.now()]);
  });
  const sum = (notes, msOf) => {
    const seen = {};
    notes.forEach((n, i) => {
      const what = `${n.size} ${n.targets ? `x${n.targets}` : 'depth'} ${n.first || 'clear'}`;
      const key = `${what} #${seen[what] = (seen[what] ?? 0) + 1}`;
      const b = P.by[key] ??= { ms: 0, draws: 0, n: 0 };
      b.ms += Math.max(0, msOf(i)); b.draws += n.draws; b.n += 1;
    });
    P.frames += 1;
  };
  const readDone = async (notes) => {
    const at = await Promise.all(notes.map((n) => n.done));
    P.wall = (P.wall ?? 0) + Math.max(...at.filter(Boolean).map((t) => t[1])) - Math.min(...at.filter(Boolean).map((t) => t[0]));
    let last = 0;
    const ms = at.map((t) => { if (!t) return 0; const spent = t[1] - Math.max(last, t[0]); last = t[1]; return spent; });
    sum(notes, (i) => ms[i]);
  };
  const read = async (notes) => {
    if (set === null) return readDone(notes);
    const bytes = notes.length * 16;
    const got = device.createBuffer({ size: bytes, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const e = device.createCommandEncoder();
    e.resolveQuerySet(set, 0, notes.length * 2, out, 0);
    e.copyBufferToBuffer(out, 0, got, 0, bytes);
    device.queue.submit([e.finish()]);
    await got.mapAsync(GPUMapMode.READ);
    const t = new BigUint64Array(got.getMappedRange());
    sum(notes, (i) => Number(t[i * 2 + 1] - t[i * 2]) / 1e6);
    got.destroy();
  };
  const raf = window.requestAnimationFrame.bind(window);
  let busy = false;
  const whenIdle = (cb) => raf((t) => { if (busy) whenIdle(cb); else cb(t); });
  window.requestAnimationFrame = (cb) => (P.on && set === null ? (whenIdle(cb), 0) : raf(cb));
  const turn = () => {
    if (open?.length) { const notes = open; open = null; free = false; read(notes).catch((err) => { P.why = String(err); }).finally(() => { free = true; busy = false; }); } else open = null;
    if (P.on && device && free) open = [];
    raf(turn);
  };
  raf(turn);
}

/** The passes that cost most, in milliseconds a frame: [what, ms, draws]. */
export function passTable({ by, frames, why, wall = 0, how = 'by its timestamps' }, top = 24) {
  if (!frames) return { why: why ?? 'no frame was stamped' };
  const rows = Object.entries(by).map(([what, b]) => [what, +(b.ms / frames).toFixed(2), +(b.draws / frames).toFixed(1)]).sort((a, b) => b[1] - a[1]);
  return { how, frames, aloneMs: +(wall / frames).toFixed(1), totalMs: +rows.reduce((a, r) => a + r[1], 0).toFixed(1), rows: rows.slice(0, top) };
}
