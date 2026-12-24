/**
 * IN THE PAGE, before its own scripts: nothing is drawn while it is on, by the game or by the browser, though the page is laid out
 * and takes a press where it always did. It stands alone, since it is handed to the page as text (page.addInitScript). Answers what
 * turns it on and off.
 *
 * Without a graphics card a picture is the processor's work, and a canvas that anything drew into, a clear included, is read
 * back whole in every frame, on the page's own thread. On some of GitHub's machines that was a second a frame.
 */
export function noPicture(on = true) {
  const mute = (gl, names) => {
    for (const name of names) {
      const real = gl[name];
      gl[name] = function draw(...a) { if (!on) real.apply(this, a); };
    }
  };
  const GL = window.WebGL2RenderingContext?.prototype;
  if (GL) {
    mute(GL, ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements', 'clear', 'clearBufferfv', 'clearBufferfi', 'clearBufferiv', 'clearBufferuiv', 'blitFramebuffer']);
    // The land is one BatchedMesh (world/landMesh.js), and that is drawn through an extension.
    const getExtension = GL.getExtension;
    GL.getExtension = function ask(name) {
      const ext = getExtension.call(this, name);
      if (name === 'WEBGL_multi_draw' && ext && !ext.muted) { mute(ext, ['multiDrawArraysWEBGL', 'multiDrawElementsWEBGL', 'multiDrawArraysInstancedWEBGL', 'multiDrawElementsInstancedWEBGL']); ext.muted = true; }
      return ext;
    };
  }
  const paint = () => { if (document.documentElement) document.documentElement.style.opacity = on ? '0' : ''; return !!document.documentElement; };
  if (on && !paint()) new MutationObserver((_, seen) => { if (paint()) seen.disconnect(); }).observe(document, { childList: true });
  return (next) => { on = next; paint(); };
}
