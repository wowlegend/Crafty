/** Runs in the page, before its scripts. Reads the WebGPU canvas back itself: over llvmpipe Chrome's compositor shows the
 *  canvas white though the game draws it, and the read-back is the world without the HUD, which is what a look needs. */
export function grabInit() {
  if (typeof GPUCanvasContext === 'undefined') return;
  const C = GPUCanvasContext.prototype, Q = GPUQueue.prototype;
  const conf = C.configure, cur = C.getCurrentTexture, sub = Q.submit;
  const st = (window.__grabState = { want: false, tex: null, dev: null, fmt: null, last: null });
  C.configure = function (o) { this.__dev = o.device; return conf.call(this, { ...o, usage: (o.usage ?? GPUTextureUsage.RENDER_ATTACHMENT) | GPUTextureUsage.COPY_SRC }); };
  C.getCurrentTexture = function () { const t = cur.call(this); st.tex = t; st.dev = this.__dev; st.fmt = t.format; return t; };
  Q.submit = function (l) {
    const r = sub.call(this, l);
    if (st.want && st.tex) {
      try {
        const { width: w, height: h } = st.tex; const bpr = Math.ceil(w * 4 / 256) * 256;
        const buf = st.dev.createBuffer({ size: bpr * h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
        const e = st.dev.createCommandEncoder(); e.copyTextureToBuffer({ texture: st.tex }, { buffer: buf, bytesPerRow: bpr }, [w, h]);
        sub.call(this, [e.finish()]); st.last?.buf.destroy(); st.last = { buf, w, h, bpr, fmt: st.fmt };
      } catch (err) { st.err = String(err); }
    }
    return r;
  };
  window.__grab = async () => {
    st.last = null; st.tex = null; st.want = true;
    for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r));
    st.want = false; const g = st.last; if (!g) throw new Error('no frame ' + st.err);
    await g.buf.mapAsync(GPUMapMode.READ); const a = new Uint8Array(g.buf.getMappedRange()); const o = new Uint8ClampedArray(g.w * g.h * 4);
    const bgr = g.fmt.startsWith('bgra');
    for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) { const i = y * g.bpr + x * 4, j = (y * g.w + x) * 4; o[j] = a[i + (bgr ? 2 : 0)]; o[j + 1] = a[i + 1]; o[j + 2] = a[i + (bgr ? 0 : 2)]; o[j + 3] = 255; }
    const c = document.createElement('canvas'); c.width = g.w; c.height = g.h; c.getContext('2d').putImageData(new ImageData(o, g.w, g.h), 0, 0); return c.toDataURL('image/png');
  };
}
