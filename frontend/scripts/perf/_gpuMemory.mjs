// What the game holds on the graphics card, counted in the page as it is made and let go: addInitScript(trackGpuMemory)
// before the page opens, then page.evaluate(gpuMemory). A texture's size is worked out from its shape, so it is what was
// asked for and not what a driver pads it to.

/** IN THE PAGE. `packs` false: this card packs no pictures (tests/_support/softCard.js), and a player's does (render/packPictures.ts), so a
 *  model's plain picture counts for the quarter it takes them. */
export function trackGpuMemory({ packs = true } = {}) {
  if (!globalThis.GPUDevice) return;
  const BYTES = { 4: /^(rgba8|bgra8|rgb10a2|rg11b10|rg16|r32|depth32float$|depth24plus)/, 8: /^(rgba16|rg32)/, 16: /^rgba32/, 2: /^(rg8|r16|depth16)/, 1: /^(r8|bc|astc|etc|eac)/ };
  const bytes = (f) => Number(Object.keys(BYTES).find((n) => BYTES[n].test(f)) ?? 4);
  const held = new Map();
  const m = globalThis.__gpuMemory = { held, most: 0, now: 0, lost: null };
  let n = 0;
  const gone = new FinalizationRegistry((k) => free(k));
  const free = (k) => { const h = held.get(k); if (h) { m.now -= h.mb; held.delete(k); } };
  const keep = (thing, mb, what) => { const k = n++; held.set(k, { mb, what }); m.now += mb; m.most = Math.max(m.most, m.now); gone.register(thing, k); thing.__held = k; return thing; };
  const D = GPUDevice.prototype, texture = D.createTexture, buffer = D.createBuffer;
  D.createTexture = function (d) {
    const t = texture.call(this, d);
    const mips = t.mipLevelCount > 1 ? (t.dimension === '3d' ? 8 / 7 : 4 / 3) : 1;
    const packed = !packs && mips > 1 && t.width >= 512 && t.width === t.height && t.depthOrArrayLayers === 1 && /^rgba8/.test(t.format) ? 4 : 1;
    return keep(t, (t.width * t.height * t.depthOrArrayLayers * bytes(t.format) * mips * t.sampleCount) / packed / 1048576, `${t.width}x${t.height}x${t.depthOrArrayLayers} ${t.format}`);
  };
  D.createBuffer = function (d) { return keep(buffer.call(this, d), d.size / 1048576, `buffer ${d.label?.replace(/[0-9]+/g, '#') || ''} ${d.size > 1048576 ? `${(d.size / 1048576).toFixed(1)} MB` : 'small'}`); };
  for (const P of [GPUTexture.prototype, GPUBuffer.prototype]) {
    const destroy = P.destroy;
    P.destroy = function () { free(this.__held); return destroy.call(this); };
  }
  const ask = GPUAdapter.prototype.requestDevice;
  GPUAdapter.prototype.requestDevice = async function (d) {
    const device = await ask.call(this, d);
    device.lost.then((why) => { m.lost = `${why.reason}: ${why.message} with ${m.now.toFixed(0)} MB held`; });
    return device;
  };
}

/** IN THE PAGE: megabytes now and at the most, and what holds them, largest first. */
export function gpuMemory(top = 16) {
  const m = globalThis.__gpuMemory;
  if (!m) return null;
  const by = new Map();
  for (const { mb, what } of m.held.values()) { const e = by.get(what) ?? [0, 0]; e[0] += mb; e[1]++; by.set(what, e); }
  const list = [...by].sort((a, b) => b[1][0] - a[1][0]).slice(0, top).map(([what, [mb, count]]) => `${mb.toFixed(1)} MB  ${count} of ${what}`);
  return { now: Math.round(m.now), most: Math.round(m.most), lost: m.lost, list };
}
