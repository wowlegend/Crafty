// _split.mjs — where one frame goes, part by part: split.mjs. In the page. The game is held between two frames and drawn by
// hand, so nothing but the frame itself is timed: its script by who asked for it, and the card's work pass by pass.

/** IN THE PAGE, before the game: which passes a command buffer holds. */
export function noteCommands() {
  if (typeof GPUCommandEncoder === 'undefined') return;
  const wrap = (proto, name, make) => { const own = proto[name]; proto[name] = make(own); };
  const N = window.__notes = { size: new WeakMap(), of: new WeakMap(), enc: new WeakMap(), buf: new WeakMap() };
  wrap(GPUTexture.prototype, 'createView', (own) => function createView(...a) { const v = own.apply(this, a); N.size.set(v, this); return v; });
  wrap(GPUDevice.prototype, 'createRenderPipeline', (own) => function createRenderPipeline(d) { const p = own.call(this, d); try { p.label ||= d.label; } catch { /* sealed */ } return p; });
  const add = (enc, note) => { let l = N.enc.get(enc); if (!l) N.enc.set(enc, l = []); l.push(note); return note; };
  wrap(GPUCommandEncoder.prototype, 'beginRenderPass', (own) => function beginRenderPass(d) {
    const pass = own.call(this, d), at = d.colorAttachments?.filter(Boolean)[0]?.view ?? d.depthStencilAttachment?.view, t = N.size.get(at);
    N.of.set(pass, add(this, { size: t ? `${t.width}x${t.height}` : '?', targets: d.colorAttachments?.filter(Boolean).length ?? 0, draws: 0, first: '' }));
    return pass;
  });
  wrap(GPUCommandEncoder.prototype, 'beginComputePass', (own) => function beginComputePass(...a) { add(this, { size: 'compute', targets: 0, draws: 0, first: a[0]?.label ?? '' }); return own.apply(this, a); });
  wrap(GPURenderPassEncoder.prototype, 'setPipeline', (own) => function setPipeline(p) { const n = N.of.get(this); if (n && !n.first) n.first = p.label.replace(/^renderPipeline_|_\d+$/g, ''); return own.call(this, p); });
  for (const k of ['draw', 'drawIndexed', 'drawIndirect', 'drawIndexedIndirect']) wrap(GPURenderPassEncoder.prototype, k, (own) => function counted(...a) { const n = N.of.get(this); if (n) n.draws += 1; return own.apply(this, a); });
  wrap(GPUCommandEncoder.prototype, 'finish', (own) => function finish(...a) { const b = own.apply(this, a); N.buf.set(b, N.enc.get(this) ?? []); return b; });
}

/** IN THE PAGE, once the world stands: window.__split. */
export function splitter() {
  const { scene, gl } = window.__craftyLookbook.three();
  const root = scene.__r3f.root.getState(), { queue } = gl.backend.device, { submit } = queue;
  let clock = performance.now();
  const step = () => { gl._nodes.nodeFrame.update(); root.advance(clock += 1000 / 60); };
  const nap = (ms) => new Promise((done) => { setTimeout(done, ms); });

  // Script, by who asked: each thing's own time, what it calls that has a name of its own taken off.
  const T = { on: false, by: new Map(), stack: [] };
  const timed = (nameOf, fn) => function clocked(...a) {
    if (!T.on) return fn.apply(this, a);
    const me = { within: 0 }, from = performance.now();
    T.stack.push(me);
    try { return fn.apply(this, a); } finally {
      const ms = performance.now() - from, name = nameOf(this, a), e = T.by.get(name) ?? T.by.set(name, [0, 0]).get(name);
      T.stack.pop();
      e[0] += ms - me.within; e[1] += 1;
      const over = T.stack.at(-1);
      if (over) over.within += ms;
    }
  };
  const names = new WeakMap(), seen = new WeakSet();
  const lineOf = (fn) => { let n = names.get(fn); if (!n) names.set(fn, n = `call: ${String(fn).replace(/\s+/g, ' ').replace(/^[^{]*\{ ?/, '').slice(0, 110)}`); return n; };
  const watchCalls = () => {
    for (const { ref } of root.internal.subscribers) {
      if (seen.has(ref)) continue;
      seen.add(ref);
      let fn = ref.current, own = timed(() => lineOf(fn), (...a) => fn(...a));
      Object.defineProperty(ref, 'current', { configurable: true, set: (v) => { fn = v; }, get: () => own });
    }
  };
  const target = (g) => { const t = g.getRenderTarget?.(); return t ? `${t.width}x${t.height}` : 'screen'; };
  gl._renderScene = timed((g, [s, c]) => `draw: ${s.name || (s.isScene ? 'scene' : s.type)} ${c?.isOrthographicCamera ? 'flat' : 'deep'} ${target(g)}`, gl._renderScene);
  gl._projectObject = timed(() => 'draw: choose what is in view', gl._projectObject);
  scene.updateMatrixWorld = timed(() => 'draw: where everything stands', scene.updateMatrixWorld);
  gl.compute = timed(() => 'draw: compute', gl.compute);

  const things = new WeakMap(), pathOf = (o) => { let n = things.get(o); if (!n) { let at = o; const path = []; while (at && at !== scene && path.length < 2) { if (at.name) path.unshift(at.name); at = at.parent; } things.set(o, n = `${path.join('/') || o.geometry?.type || o.type}${o.isSkinnedMesh ? ' (skinned)' : ''} ${o.material?.name || o.material?.type || ''}`); } return n; };
  const { _renderObjectDirect: drawOne } = gl;
  const each = timed((g, [o, , , c]) => `${c.isOrthographicCamera ? 'shade' : 'thing'}: ${pathOf(o)}`, drawOne);
  /** The script of every single draw, by what is drawn. */
  const draws = (frames) => { gl._renderObjectDirect = each; try { return script(frames).rows.filter(([n]) => /^(thing|shade): /.test(n)); } finally { gl._renderObjectDirect = drawOne; } };

  const script = (frames) => {
    watchCalls();
    T.by.clear(); T.on = true;
    queue.submit = () => {};
    const from = performance.now();
    try { for (let i = 0; i < frames; i++) { step(); if (i % 8 === 0) watchCalls(); } } finally { queue.submit = submit; T.on = false; }
    const all = (performance.now() - from) / frames;
    return { all, rows: [...T.by].map(([name, [ms, n]]) => [name, ms / frames, n / frames]).sort((a, b) => b[1] - a[1]) };
  };
  /** Script alone, ms a frame, with no clock inside. */
  const plain = (frames) => {
    queue.submit = () => {};
    const from = performance.now();
    try { for (let i = 0; i < frames; i++) step(); } finally { queue.submit = submit; }
    return (performance.now() - from) / frames;
  };
  const record = (frames) => {
    const held = [];
    queue.submit = (list) => { held.push(...list); };
    try { for (let i = 0; i < frames; i++) step(); } finally { queue.submit = submit; }
    return held;
  };
  let handing = 0;
  const done = async (list) => { const from = performance.now(); submit.call(queue, list); handing = performance.now() - from; await queue.onSubmittedWorkDone(); return performance.now() - from; };
  /** The card alone, ms a frame: the quickest of `rounds`. */
  const card = async (frames, rounds) => {
    if (!frames) return 0;
    let best = Infinity;
    for (let k = 0; k < rounds; k++) { const held = record(frames); best = Math.min(best, await done(held) / frames); await nap(10); }
    return best;
  };
  /** And pass by pass: several frames' worth of each pass sent as one, in the order a frame has them. */
  const passes = async (frames, rounds) => {
    const by = new Map();
    let idle = Infinity;
    for (let k = 0; k < rounds; k++) {
      const groups = new Map(), nth = {};
      queue.submit = (list) => { for (const b of list) {
        const notes = window.__notes.buf.get(b) ?? [], n = notes[0], what = n ? `${n.size} ${n.size === 'compute' ? '' : n.targets ? `x${n.targets}` : 'depth'} ${n.first || 'clear'}` : 'copies';
        nth[what] = (nth[what] ?? 0) + 1;
        const key = `${what} #${nth[what]}`, g = groups.get(key) ?? groups.set(key, { list: [], draws: 0 }).get(key);
        g.list.push(b); g.draws += notes.reduce((a, x) => a + x.draws, 0);
      } };
      try { for (let i = 0; i < frames; i++) { for (const w of Object.keys(nth)) nth[w] = 0; step(); } } finally { queue.submit = submit; }
      await queue.onSubmittedWorkDone();
      idle = Math.min(idle, await done([gl.backend.device.createCommandEncoder().finish()]));
      for (const [key, g] of groups) {
        const ms = await done(g.list);
        const e = by.get(key) ?? by.set(key, { ms: Infinity, draws: g.draws / frames, per: g.list.length / frames }).get(key);
        e.ms = Math.min(e.ms, ms);
      }
      await nap(10);
    }
    return [...by].map(([key, e]) => [key, Math.max(0, e.ms - idle) / frames, e.draws]).sort((a, b) => b[1] - a[1]);
  };
  const hide = (like) => {
    const undo = [], re = new RegExp(like);
    scene.traverse((o) => { if (re.test(o.name) || (like === 'skinned' && (o.isSkinnedMesh || /^crowd /.test(o.name)))) o.traverse((c) => { if (!c.isLight && c.layers.mask) { const m = c.layers.mask; c.layers.mask = 0; undo.push(() => { c.layers.mask = m; }); } }); });
    return () => { for (const f of undo.reverse()) f(); };
  };
  /** What a part costs to draw: a frame with it less a frame without it, in turns. */
  const part = async (like, turns, frames, rounds) => {
    const got = [];
    for (let i = 0; i < turns; i++) {
      const cardOn = await card(frames, rounds), scriptOn = plain(20);
      const back = hide(like);
      try { step(); got.push([cardOn - await card(frames, rounds), scriptOn - plain(20)]); } finally { back(); }
      step();
    }
    const mid = (k) => got.map((g) => g[k]).sort((a, b) => a - b)[got.length >> 1];
    return { card: mid(0), script: mid(1) };
  };
  /** What hangs directly under the scene, with how many things are drawn in each. */
  const tree = (deep = 2) => {
    const out = [];
    const go = (o, path, d) => { for (const c of o.children) { let n = 0; c.traverseVisible((x) => { if (x.isMesh || x.isPoints || x.isLine || x.isSprite) n += 1; }); const name = c.name || c.type; if (n) out.push(`${path}${name} ${n}`); if (d > 1 && !c.isMesh) go(c, `${path}${name}/`, d - 1); } };
    go(scene, '', deep);
    return out;
  };
  window.__split = { draws, handing: () => handing, script, plain, card, passes, part, tree, step };
}
