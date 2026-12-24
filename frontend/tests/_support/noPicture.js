/**
 * IN THE PAGE, before its own scripts: nothing is drawn while it is on, by the game or by the browser, though the page is laid out
 * and takes a press where it always did; `'the world alone'` leaves the browser its own. It stands alone, since it is handed to the page as text (page.addInitScript). Answers what
 * turns it on and off.
 *
 * Without a graphics card (softCard.js) a picture is the processor's work, seconds a frame. All that leads up to a draw still happens: the game's own
 * frame, three's, every shader written, every buffer filled. But nothing is told to the card between a pass's begin and its end, and a shader and
 * its pipeline are put off until something is drawn with them: such a card takes a second or more to make one, and the page waits for all of them.
 */
export function noPicture(on = true) {
  // What is painted once and kept is: the sky that metal mirrors, blurred by three into a texture of this name.
  const kept = new WeakSet(), empty = new WeakSet(), of = new WeakMap(), drawnTo = new WeakSet(), quiet = new WeakSet(), { GPURenderPassEncoder: Pass, GPUCommandEncoder: Encoder, GPUDevice: Device, GPUTexture: Texture } = window;
  if (Pass) {
    const { createView } = Texture.prototype, { beginRenderPass, copyTextureToTexture } = Encoder.prototype, { createShaderModule, createRenderPipeline, createRenderPipelineAsync } = Device.prototype, { setPipeline } = Pass.prototype;
    Texture.prototype.createView = function view(...a) { const v = createView.apply(this, a); of.set(v, this); if (this.label.startsWith('PMREM')) kept.add(v); return v; };
    const nothing = Object.fromEntries(Object.entries(Object.getOwnPropertyDescriptors(Pass.prototype)).filter(([, how]) => typeof how.value === 'function').map(([name]) => [name, () => {}]));
    Encoder.prototype.beginRenderPass = function begin(how) {
      if (!on || kept.has([...how.colorAttachments][0]?.view)) { quiet.delete(this); return beginRenderPass.call(this, how); }
      // A shadow map is drawn when it is due, not in every frame: one never emptied would hold a picture asked for later in the dark.
      const depth = how.depthStencilAttachment?.view;
      for (const view of [depth, ...[...how.colorAttachments].map((a) => a?.view)]) if (view) drawnTo.add(of.get(view));
      if (depth && !empty.has(depth)) { empty.add(depth); quiet.delete(this); beginRenderPass.call(this, how).end(); }
      return { ...nothing };
    };
    // Nor is a picture copied that was never drawn: what glass and water see behind them, some megabytes a frame.
    Encoder.prototype.copyTextureToTexture = function copy(from, ...a) { if (!on || !drawnTo.has(from.texture)) { quiet.delete(this); copyTextureToTexture.call(this, from, ...a); } };
    // And a list of commands with nothing in it is not handed over: twenty a frame, each some tenths of a millisecond to such a card. One in twenty is, for
    // what was written to its buffers meanwhile to be taken in.
    const { createCommandEncoder } = Device.prototype, { finish } = Encoder.prototype, { submit } = GPUQueue.prototype;
    let idle = 0;
    Device.prototype.createCommandEncoder = function encoder(...a) { const e = createCommandEncoder.apply(this, a); if (on) quiet.add(e); return e; };
    for (const name of ['copyBufferToBuffer', 'copyBufferToTexture', 'copyTextureToBuffer', 'clearBuffer', 'resolveQuerySet']) {
      const real = Encoder.prototype[name];
      Encoder.prototype[name] = function work(...a) { quiet.delete(this); return real.apply(this, a); };
    }
    Encoder.prototype.finish = function end(...a) { const list = finish.apply(this, a); if (quiet.has(this)) quiet.add(list); return list; };
    GPUQueue.prototype.submit = function hand(lists) {
      const work = [...lists].filter((l) => !quiet.has(l));
      if (work.length > 0 || idle++ % 20 === 0) submit.call(this, work);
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
    const later = new WeakMap(), waits = ({ layout }) => on && layout !== 'auto';
    const putOff = (device, { label, layout, vertex, primitive, depthStencil, multisample, fragment }) => {
      const how = { label, layout, vertex, primitive, depthStencil, multisample: { ...multisample }, fragment }, it = { label };
      let made = null;
      later.set(it, () => (made ??= make.call(device, how)));
      return it;
    };
    Device.prototype.createRenderPipeline = function createRenderPipeline(how) { return waits(how) ? putOff(this, how) : make.call(this, how); };
    Device.prototype.createRenderPipelineAsync = async function createRenderPipelineAsync(how) { return waits(how) ? putOff(this, how) : makeAside.call(this, how); };
    Pass.prototype.setPipeline = function set(it) { setPipeline.call(this, later.get(it)?.() ?? it); };
  }
  const mute = (what, names) => {
    for (const name of names) {
      const real = what?.prototype[name];
      if (real) what.prototype[name] = function draw(...a) { if (!on) real.apply(this, a); };
    }
  };
  mute(window.GPUComputePassEncoder, ['dispatchWorkgroups', 'dispatchWorkgroupsIndirect']);
  mute(window.WebGL2RenderingContext, ['drawElements', 'drawArrays', 'clear']); // the title's meadow (ui/title/living.ts)
  const paint = () => { if (document.documentElement) document.documentElement.style.opacity = on === true ? '0' : ''; return !!document.documentElement; };
  if (on && !paint()) new MutationObserver((_, seen) => { if (paint()) seen.disconnect(); }).observe(document, { childList: true });
  return (next) => { on = next; paint(); };
}
