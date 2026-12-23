// The longest times the graphics card was held by one submit, and what the submit drew: a card held for seconds is taken
// away from the page (Metal and D3D both have a watchdog), and the player's world with it. addInitScript(trackGpuStalls)
// before the page opens, then page.evaluate(gpuStalls).

/** IN THE PAGE. */
export function trackGpuStalls() {
  if (!globalThis.GPUQueue) return;
  const S = globalThis.__gpuStalls = { long: [], last: 0, tail: [] };
  const wrap = (P, name, make) => { P[name] = make(P[name]); };
  const size = new WeakMap(), of = new WeakMap(), within = new WeakMap();
  wrap(GPUTexture.prototype, 'createView', (own) => function createView(...a) { const v = own.apply(this, a); size.set(v, `${this.width}x${this.height}`); return v; });
  wrap(GPUDevice.prototype, 'createRenderPipeline', (own) => function (d) { const p = own.call(this, d); p.__name = d.label; return p; });
  wrap(GPUDevice.prototype, 'createRenderPipelineAsync', (own) => function (d) { return own.call(this, d).then((p) => { p.__name = d.label; return p; }); });
  const note = (enc, n) => (within.get(enc) ?? within.set(enc, []).get(enc)).push(n);
  wrap(GPUCommandEncoder.prototype, 'beginRenderPass', (own) => function (d) {
    const p = own.call(this, d), at = d.colorAttachments?.filter(Boolean)[0]?.view ?? d.depthStencilAttachment?.view;
    const n = { to: size.get(at) ?? '?', draws: 0, first: '' };
    of.set(p, n); note(this, n);
    return p;
  });
  wrap(GPUCommandEncoder.prototype, 'beginComputePass', (own) => function (d) { note(this, { to: 'compute', draws: 0, first: d?.label ?? '' }); return own.call(this, d); });
  wrap(GPURenderPassEncoder.prototype, 'setPipeline', (own) => function (p) { const n = of.get(this); if (n && !n.first) n.first = String(p.__name ?? '').replace(/^renderPipeline_|_\d+$/g, ''); return own.call(this, p); });
  for (const k of ['draw', 'drawIndexed']) wrap(GPURenderPassEncoder.prototype, k, (own) => function (...a) { const n = of.get(this); if (n) n.draws += 1; return own.apply(this, a); });
  wrap(GPUCommandEncoder.prototype, 'finish', (own) => function (...a) { const b = own.apply(this, a); within.set(b, within.get(this) ?? []); return b; });
  wrap(GPUQueue.prototype, 'submit', (own) => function (list) {
    own.call(this, list);
    const from = performance.now(), what = [...list].flatMap((b) => within.get(b) ?? []).map((n) => `${n.to} ${n.draws} draws ${n.first}`).join(' + ') || 'copies';
    S.tail.push(what); if (S.tail.length > 6) S.tail.shift();
    this.onSubmittedWorkDone().then(() => {
      const now = performance.now(), ms = now - Math.max(from, S.last);
      S.last = now;
      if (ms > 25) { S.long.push({ ms: Math.round(ms), at: Math.round(from), what }); S.long.sort((x, y) => y.ms - x.ms); S.long.length = Math.min(S.long.length, 24); }
    }, () => {});
  });
}

/** IN THE PAGE. */
export function gpuStalls() {
  const S = globalThis.__gpuStalls;
  return S ? { long: S.long.map((s) => `${s.ms} ms at ${s.at}: ${s.what.slice(0, 160)}`), tail: S.tail } : null;
}
