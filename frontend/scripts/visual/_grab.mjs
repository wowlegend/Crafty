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
  /** The last frame drawn while `want` was on, as `{ w, h, px }`, RGBA from the top. */
  const read = async () => {
    const g = st.last; if (!g) throw new Error('no frame ' + st.err);
    await g.buf.mapAsync(GPUMapMode.READ); const a = new Uint32Array(g.buf.getMappedRange()); const px = new Uint32Array(g.w * g.h);
    const bgr = g.fmt.startsWith('bgra'), row = g.bpr / 4;
    for (let y = 0; y < g.h; y++) for (let x = 0, i = y * row, j = y * g.w; x < g.w; x++, i++, j++) { const v = a[i]; px[j] = 0xff000000 | (bgr ? (v & 0xff00) | ((v & 0xff) << 16) | ((v >>> 16) & 0xff) : v & 0xffffff); }
    return { w: g.w, h: g.h, px: new Uint8ClampedArray(px.buffer) };
  };
  const paint = ({ w, h, px }) => { const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').putImageData(new ImageData(px, w, h), 0, 0); return c; };
  /** A paused game draws the same picture again only now and then, unless there is news (render/stillPicture.ts). */
  const news = () => window.useGameStore?.setState({});
  window.__grab = async () => {
    st.last = null; st.tex = null; st.want = true;
    news();
    for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r));
    st.want = false;
    return paint(await read()).toDataURL('image/png');
  };
  /** The frame `draw` draws, for a page whose clock is stepped by hand (media.mjs), as a JPEG. */
  window.__grabStep = async (draw, quality = 0.97) => {
    st.last = null; st.want = true;
    news();
    await draw();
    st.want = false;
    return paint(await read()).toDataURL('image/jpeg', quality);
  };
}
