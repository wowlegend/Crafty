/**
 * IN THE PAGE, before its own scripts: nothing is drawn while it is on, by the game or by the browser, though the page is laid out
 * and takes a press where it always did; `'the world alone'` leaves the browser its own. It stands alone, since it is handed to the page as text (page.addInitScript). Answers what
 * turns it on and off.
 *
 * Without a graphics card (softCard.js) a picture is the processor's work, seconds a frame. All that leads up to a draw still happens: the game's own
 * frame, three's, every shader built and every buffer filled.
 */
export function noPicture(on = true) {
  // What is painted once and kept is: the sky that metal mirrors, blurred by three into a texture of this name.
  const kept = new WeakSet(), through = new WeakSet();
  const after = (what, name, tell) => { const real = what?.prototype[name]; if (real) what.prototype[name] = function watched(...a) { const r = real.apply(this, a); tell(this, a, r); return r; }; };
  after(window.GPUTexture, 'createView', (texture, _, view) => { if (texture.label.startsWith('PMREM')) kept.add(view); });
  after(window.GPUCommandEncoder, 'beginRenderPass', (_, [{ colorAttachments }], pass) => { if (kept.has([...colorAttachments][0]?.view)) through.add(pass); });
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
