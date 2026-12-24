// _hear.mjs: the game's own sound on a stepped clock (media.mjs --sound). The game gets one offline context in place of the browser's: it is rendered a
// step at a time beside the picture, so what is heard falls on the frame it belongs to however long that frame takes to draw.

/** Runs in the page, before its scripts. `seconds`: the most there will ever be to hear, counted from the first step. */
export function hearInit(seconds) {
  const RATE = 44100, ctx = new OfflineAudioContext(2, RATE * seconds, RATE), stopAt = ctx.suspend.bind(ctx), go = ctx.resume.bind(ctx);
  let at = 0, done = null;
  for (const [k, v] of Object.entries({ state: 'running', baseLatency: 0.01, outputLatency: 0.01 })) Object.defineProperty(ctx, k, { get: () => v });
  // oxlint-disable-next-line crafty/never -- the game may not start or stop the one context there is: step() alone does.
  ctx.resume = ctx.suspend = ctx.close = async () => {};
  ctx.createMediaElementSource = () => ctx.createGain();
  ctx.createMediaStreamDestination = () => Object.assign(ctx.createGain(), { stream: new MediaStream() });
  window.AudioContext = window.webkitAudioContext = function AudioContext() { return ctx; };
  window.__hear = {
    now: () => at,
    async step(sec) { at += sec; const there = stopAt(at); if (done) go(); else done = ctx.startRendering(); await there; },
    /** From second `from` until now, as a WAV in base64. */
    async wav(from) {
      const to = at;
      go();
      const heard = await done, a = Math.floor(from * RATE), n = Math.floor(to * RATE) - a, bytes = new Uint8Array(44 + n * 4), d = new DataView(bytes.buffer);
      const word = (o, s) => [...s].forEach((c, i) => d.setUint8(o + i, c.charCodeAt(0)));
      word(0, 'RIFF'); d.setUint32(4, 36 + n * 4, true); word(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 2, true);
      d.setUint32(24, RATE, true); d.setUint32(28, RATE * 4, true); d.setUint16(32, 4, true); d.setUint16(34, 16, true); word(36, 'data'); d.setUint32(40, n * 4, true);
      const sides = [heard.getChannelData(0), heard.getChannelData(1)];
      for (let i = 0; i < n; i++) for (let s = 0; s < 2; s++) d.setInt16(44 + i * 4 + s * 2, Math.max(-1, Math.min(1, sides[s][a + i])) * 32767, true);
      let text = '';
      for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return btoa(text);
    },
  };
}
