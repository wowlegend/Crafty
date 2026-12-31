/**
 * IN THE PAGE, before its own scripts: nothing is drawn while it is on, by the game or by the browser, though the page is laid out
 * and takes a press where it always did; `'the world alone'` leaves the browser its own, and `'what was drawn before'` draws once what is new, for a page that is looked at between. It stands alone, since it is handed to the page as text (page.addInitScript). Answers what
 * turns it on and off; its `makeAll()` makes what was put off, drawn or not, and `waiting()` says how much that is.
 *
 * Without a graphics card (softCard.js) a picture is the processor's work, seconds a frame. All that leads up to a draw still happens: the game's own
 * frame, three's, every shader written, every buffer filled. But nothing is told to the card between a pass's begin and its end, and a shader and
 * its pipeline are put off until something is drawn with them: such a card takes a second or more to make one, and the page waits for all of them.
 */
export function noPicture(on = true) {
  // What is painted once and kept is: the smaller sizes of a picture that came from a file. The card draws those itself, once, and without them the ground is black.
  const later = new WeakMap(), smaller = new WeakSet(), kept = new WeakMap(), empty = new WeakSet(), of = new WeakMap(), drawnTo = new WeakSet(), drawn = new WeakSet(), quiet = new WeakSet(), { GPURenderPassEncoder: Pass, GPUCommandEncoder: Encoder, GPUDevice: Device, GPUTexture: Texture } = window;
  const owed = []; // weakly: what the page drops goes
  if (Pass) {
    const { createView } = Texture.prototype, { beginRenderPass, copyTextureToTexture } = Encoder.prototype, { createShaderModule, createRenderPipeline, createRenderPipelineAsync } = Device.prototype, { setPipeline } = Pass.prototype;
    Texture.prototype.createView = function view(...a) { const v = createView.apply(this, a); of.set(v, this); if (a[0]?.baseMipLevel > 0) smaller.add(v); return v; };
    const nothing = Object.fromEntries(Object.entries(Object.getOwnPropertyDescriptors(Pass.prototype)).filter(([, how]) => typeof how.value === 'function').map(([name]) => [name, () => {}]));
    Encoder.prototype.beginRenderPass = function begin(how) {
      const view = [...how.colorAttachments][0]?.view, depth = how.depthStencilAttachment?.view;
      // So are the far trees, from every side, in a picture that has smaller sizes: without them a wood afar is a wall of grey slabs. Its first drawing
      // or two only have its programs built (render/buildAhead.ts), and leave it empty. And the heads that clouds and the dark are made of (render/cloudFieldNode.ts).
      const pic = of.get(view), times = kept.get(pic) ?? 0, once = (pic?.mipLevelCount > 1 && !smaller.has(view) || pic?.label === 'drawn once') && times < 3;
      if (once) kept.set(pic, times + 1);
      if (!on || once || smaller.has(view) && !drawnTo.has(of.get(view)) || on === 'what was drawn before' && of.has(view) && !drawn.has(of.get(view))) {
        quiet.delete(this);
        if (of.has(view)) drawn.add(of.get(view));
        if (depth) empty.delete(depth); // the sun moves on while nothing is drawn: a shadow map kept from the last picture lies wrong in the next, and what stands there is black
        return beginRenderPass.call(this, how);
      }
      // A shadow map is drawn when it is due, not in every frame: one never emptied would hold a picture asked for later in the dark.
      for (const view of [depth, ...[...how.colorAttachments].map((a) => a?.view)]) if (view) drawnTo.add(of.get(view));
      if (depth && !empty.has(depth)) { empty.add(depth); quiet.delete(this); beginRenderPass.call(this, how).end(); }
      return { ...nothing };
    };
    // Nor is a picture copied that was never drawn: what glass and water see behind them, some megabytes a frame.
    Encoder.prototype.copyTextureToTexture = function copy(from, ...a) { if (!on || !drawnTo.has(from.texture)) { quiet.delete(this); copyTextureToTexture.call(this, from, ...a); } };
    // Nor is the canvas's own picture asked for: the browser would show each one.
    const { getCurrentTexture, configure } = window.GPUCanvasContext.prototype, asked = new WeakMap(), instead = new WeakMap();
    window.GPUCanvasContext.prototype.configure = function set(how) { asked.set(this, { ...how }); instead.delete(this); return configure.call(this, how); };
    window.GPUCanvasContext.prototype.getCurrentTexture = function current() {
      const { width, height } = this.canvas, { device, format, usage = GPUTextureUsage.RENDER_ATTACHMENT } = asked.get(this) ?? {};
      if (!on || !device) return getCurrentTexture.call(this);
      const was = instead.get(this);
      if (was?.width === width && was.height === height) return was;
      was?.destroy();
      const own = device.createTexture({ size: [width, height], format, usage });
      instead.set(this, own);
      return own;
    };
    // What is written waits here until something is really drawn, and of what is written again only the last goes up: a frame writes a megabyte or two.
    const { writeBuffer, writeTexture, copyExternalImageToTexture } = GPUQueue.prototype, waiting = new WeakMap(), where = new WeakMap(), BIG = 1 << 18, MANY = 64;
    const listsOf = (queue) => { if (!waiting.has(queue)) waiting.set(queue, { numbers: new Map(), pictures: new Map() }); return waiting.get(queue); };
    const bytesOf = (data, from = 0, count) => {
      const wide = data.BYTES_PER_ELEMENT ?? 1, at = (data.byteOffset ?? 0) + from * wide;
      return new Uint8Array((data.buffer ?? data).slice(at, count === undefined ? (data.byteOffset ?? 0) + data.byteLength : at + count * wide));
    };
    const goesUp = (queue) => {
      const { numbers, pictures } = listsOf(queue);
      for (const [buffer, all] of numbers) for (const { at, bytes } of all) writeBuffer.call(queue, buffer, at, bytes);
      for (const all of pictures.values()) for (const it of all.values()) writeTexture.call(queue, ...it);
      numbers.clear(); pictures.clear();
    };
    const before = (queue, texture) => {
      const { pictures } = listsOf(queue);
      for (const it of pictures.get(texture)?.values() ?? []) writeTexture.call(queue, ...it);
      pictures.delete(texture);
    };
    GPUQueue.prototype.writeBuffer = function write(buffer, at, data, from, count) {
      if (!on) { goesUp(this); writeBuffer.call(this, buffer, at, data, from, count); return; }
      const { numbers } = listsOf(this), all = numbers.get(buffer) ?? [];
      let bytes = bytesOf(data, from, count), start = at;
      const meets = all.filter((w) => w.at < start + bytes.length && w.at + w.bytes.length > start);
      const lo = Math.min(start, ...meets.map((w) => w.at)), hi = Math.max(start + bytes.length, ...meets.map((w) => w.at + w.bytes.length));
      if (hi - lo > bytes.length) {
        const both = new Uint8Array(hi - lo);
        for (const w of meets) both.set(w.bytes, w.at - lo);
        both.set(bytes, start - lo);
        bytes = both; start = lo;
      }
      const now = [...all.filter((w) => !meets.includes(w)), { at: start, bytes }];
      // Many small ones that never meet are no sooner looked through than sent.
      if (now.length > MANY) { for (const w of now) writeBuffer.call(this, buffer, w.at, w.bytes); numbers.delete(buffer); return; }
      numbers.set(buffer, now);
      where.set(buffer, numbers);
    };
    GPUQueue.prototype.writeTexture = function write(to, data, layout, size) {
      const { pictures } = listsOf(this), { texture, ...place } = to, key = JSON.stringify([place, size]);
      if (!on || data.byteLength >= BIG) { before(this, texture); writeTexture.call(this, to, data, layout, size); return; }
      const all = pictures.get(texture) ?? new Map();
      all.delete(key); all.set(key, [{ texture, ...structuredClone(place) }, bytesOf(data), { ...layout }, structuredClone(size)]);
      pictures.set(texture, all); where.set(texture, pictures);
      if (all.size > MANY) before(this, texture);
    };
    GPUQueue.prototype.copyExternalImageToTexture = function write(from, to, size) {
      before(this, to.texture);
      copyExternalImageToTexture.call(this, from, to, size);
    };
    for (const what of [window.GPUBuffer, Texture]) {
      const { destroy } = what.prototype;
      what.prototype.destroy = function gone() { where.get(this)?.delete(this); destroy.call(this); };
    }
    // And a list of commands with nothing in it is not handed over: twenty a frame, each some tenths of a millisecond to such a card.
    const { createCommandEncoder } = Device.prototype, { finish } = Encoder.prototype, { submit } = GPUQueue.prototype;
    Device.prototype.createCommandEncoder = function encoder(...a) { const e = createCommandEncoder.apply(this, a); if (on) quiet.add(e); return e; };
    for (const name of ['copyBufferToBuffer', 'copyBufferToTexture', 'copyTextureToBuffer', 'clearBuffer', 'resolveQuerySet']) {
      const real = Encoder.prototype[name];
      Encoder.prototype[name] = function work(...a) { quiet.delete(this); return real.apply(this, a); };
    }
    Encoder.prototype.finish = function end(...a) { const list = finish.apply(this, a); if (quiet.has(this)) quiet.add(list); return list; };
    GPUQueue.prototype.submit = function hand(lists) {
      const work = [...lists].filter((l) => !quiet.has(l));
      if (work.length > 0) { goesUp(this); submit.call(this, work); }
    };
    // Its text is kept: three empties what it hands over.
    const texts = new WeakMap();
    Device.prototype.createShaderModule = function shader(how) {
      if (!on) return createShaderModule.call(this, how);
      const { label, code } = how, it = { label, getCompilationInfo: async () => ({ messages: [] }) };
      let made = null;
      texts.set(it, () => (made ??= createShaderModule.call(this, { label, code })));
      return it;
    };
    const read = (how) => {
      const real = { ...how };
      for (const stage of ['vertex', 'fragment', 'compute']) if (how[stage]) real[stage] = { ...how[stage], module: texts.get(how[stage].module)?.() ?? how[stage].module };
      return real;
    };
    const make = function make(how) { return createRenderPipeline.call(this, read(how)); }, makeAside = function makeAside(how) { return createRenderPipelineAsync.call(this, read(how)); };
    for (const name of ['createComputePipeline', 'createComputePipelineAsync']) {
      const real = Device.prototype[name];
      Device.prototype[name] = function compute(how) { return real.call(this, read(how)); };
    }
    // One that the browser lays out is asked for that layout (three's own, for a texture's smaller sizes), and is tiny. The rest is copied: three empties what it hands over.
    const waits = ({ layout }) => on && layout !== 'auto';
    const putOff = (device, { label, layout, vertex, primitive, depthStencil, multisample, fragment }) => {
      const how = { label, layout, vertex, primitive, depthStencil, multisample: { ...multisample }, fragment }, it = { label };
      let made = null;
      owed.push(new WeakRef(it));
      later.set(it, () => (made ??= make.call(device, how)));
      return it;
    };
    Device.prototype.createRenderPipeline = function createRenderPipeline(how) { return waits(how) ? putOff(this, how) : make.call(this, how); };
    Device.prototype.createRenderPipelineAsync = async function createRenderPipelineAsync(how) { return waits(how) ? putOff(this, how) : makeAside.call(this, how); };
    Pass.prototype.setPipeline = function set(it) { setPipeline.call(this, later.get(it)?.() ?? it); };
  }
  // Nor is a picture packed twice (render/packPictures.ts): left out, whoever wears it stands there black.
  const packs = new WeakSet();
  if (Pass) {
    const { beginComputePass } = Encoder.prototype;
    Encoder.prototype.beginComputePass = function begin(how) { const pass = beginComputePass.call(this, how); if (this.label === 'pack a picture') { packs.add(pass); quiet.delete(this); } return pass; };
  }
  const mute = (what, names) => {
    for (const name of names) {
      const real = what?.prototype[name];
      if (real) what.prototype[name] = function draw(...a) { if (!on || packs.has(this)) real.apply(this, a); };
    }
  };
  mute(window.GPUComputePassEncoder, ['dispatchWorkgroups', 'dispatchWorkgroupsIndirect']);
  mute(window.WebGL2RenderingContext, ['drawElements', 'drawArrays', 'clear']); // the title's meadow (ui/title/living.ts)
  const paint = () => { if (document.documentElement) document.documentElement.style.opacity = on && on !== 'the world alone' ? '0' : ''; return !!document.documentElement; };
  if (on && !paint()) new MutationObserver((_, seen) => { if (paint()) seen.disconnect(); }).observe(document, { childList: true });
  return Object.assign((next) => { on = next; paint(); }, { waiting: () => owed.length, makeAll: () => { for (const it of owed.splice(0)) later.get(it.deref())?.(); } });
}
