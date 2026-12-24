/**
 * IN THE PAGE, before its own scripts: nothing is drawn while it is on, by the game or by the browser, though the page is laid out
 * and takes a press where it always did; `'the world alone'` leaves the browser its own. It stands alone, since it is handed to the page as text (page.addInitScript). Answers what
 * turns it on and off.
 *
 * Without a graphics card (softCard.js) a picture is the processor's work, seconds a frame. All that leads up to a draw still happens: the game's own
 * frame, three's, every shader written and read, every buffer filled. Only a pipeline is put off until something is drawn with it: such a card takes a
 * second or more to make one, and the page waits for all of them.
 */
export function noPicture(on = true) {
  // What is painted once and kept is: the sky that metal mirrors, blurred by three into a texture of this name.
  const kept = new WeakSet(), through = new WeakSet();
  const after = (what, name, tell) => { const real = what?.prototype[name]; if (real) what.prototype[name] = function watched(...a) { const r = real.apply(this, a); tell(this, a, r); return r; }; };
  after(window.GPUTexture, 'createView', (texture, _, view) => { if (texture.label.startsWith('PMREM')) kept.add(view); });
  after(window.GPUCommandEncoder, 'beginRenderPass', (_, [{ colorAttachments }], pass) => { if (kept.has([...colorAttachments][0]?.view)) through.add(pass); });
  const pipelines = window.GPUDevice?.prototype, later = new WeakMap();
  if (pipelines) {
    const { createRenderPipeline: make, createRenderPipelineAsync: makeAside } = pipelines, { setPipeline } = GPURenderPassEncoder.prototype;
    // One that the browser lays out is asked for that layout (three's own, for a texture's smaller sizes), and is tiny. The rest is copied: three empties what it hands over.
    const waits = ({ layout }) => on && layout !== 'auto';
    const putOff = (device, { label, layout, vertex, primitive, depthStencil, multisample, fragment }) => {
      const how = { label, layout, vertex, primitive, depthStencil, multisample: { ...multisample }, fragment }, it = { label };
      let made = null;
      later.set(it, () => (made ??= make.call(device, how)));
      return it;
    };
    pipelines.createRenderPipeline = function createRenderPipeline(how) { return waits(how) ? putOff(this, how) : make.call(this, how); };
    pipelines.createRenderPipelineAsync = async function createRenderPipelineAsync(how) { return waits(how) ? putOff(this, how) : makeAside.call(this, how); };
    GPURenderPassEncoder.prototype.setPipeline = function set(it) { if (!later.has(it)) setPipeline.call(this, it); else if (!on || through.has(this)) setPipeline.call(this, later.get(it)()); };
  }
  const mute = (what, names) => {
    for (const name of names) {
      const real = what?.prototype[name];
      if (real) what.prototype[name] = function draw(...a) { if (!on || through.has(this)) real.apply(this, a); };
    }
  };
  mute(window.GPURenderPassEncoder, ['draw', 'drawIndexed', 'drawIndirect', 'drawIndexedIndirect', 'multiDrawIndirect', 'multiDrawIndexedIndirect', 'executeBundles']);
  mute(window.GPUComputePassEncoder, ['dispatchWorkgroups', 'dispatchWorkgroupsIndirect']);
  mute(window.WebGL2RenderingContext, ['drawElements', 'drawArrays', 'clear']); // the title's meadow (ui/title/living.ts)
  const paint = () => { if (document.documentElement) document.documentElement.style.opacity = on === true ? '0' : ''; return !!document.documentElement; };
  if (on && !paint()) new MutationObserver((_, seen) => { if (paint()) seen.disconnect(); }).observe(document, { childList: true });
  return (next) => { on = next; paint(); };
}
