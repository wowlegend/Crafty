// weight.js: what the game holds on the graphics card, counted as it is made and let go, for a run that is long enough to see it
// climb. A phone closes a page that holds too much, and the player is back at the title. Sizes are worked out from what is
// asked for: a driver may hold more. For WebGPU it is scripts/perf/_gpuMemory.mjs's count.
import { gpuMemory, trackGpuMemory } from '../../../scripts/perf/_gpuMemory.mjs';

const held = new Map(), of = new Map(); // a texture, a buffer or a renderbuffer -> bytes, and what it is
const stepped = new WeakSet(); // those with their smaller steps counted in
let most = 0, now = 0;
const keep = (thing, bytes, what) => { if (!thing) return; now += bytes - (held.get(thing) ?? 0); held.set(thing, bytes); of.set(thing, what); most = Math.max(most, now); };
const free = (thing) => { if (!held.has(thing)) return; now -= held.get(thing); held.delete(thing); of.delete(thing); };

const models = new Set(); // the files asked for: each stays
const G = window.WebGL2RenderingContext;
const PIXEL = Object.entries({
  1: ['R8', 'R8UI', 'LUMINANCE', 'ALPHA'], 2: ['RG8', 'R16F', 'DEPTH_COMPONENT16', 'RGB565', 'RGBA4'], 3: ['RGB8', 'SRGB8', 'RGB'], 8: ['RGBA16F', 'RG32F', 'RGB16F', 'RGBA16UI', 'DEPTH32F_STENCIL8'], 16: ['RGBA32F', 'RGB32F', 'RGBA32UI', 'RGBA32I'],
}).flatMap(([bytes, names]) => names.map((n) => [G[n], Number(bytes)]));
const pixel = new Map(PIXEL.filter(([f]) => f !== undefined));
const name = (f) => Object.keys(G).find((k) => G[k] === f && /^(R|S|D|L|A)/.test(k)) ?? String(f);

export function weighTheCard() {
  trackGpuMemory();
  const ask = window.fetch;
  window.fetch = function counted(what, ...how) { const url = String(what?.url ?? what); if (/\.glb\b/.test(url)) models.add(url); return ask.call(this, what, ...how); };
  const P = G.prototype;
  const after = (call, tell) => { const real = P[call]; P[call] = function weighed(...a) { const r = real.apply(this, a); try { tell(this, a); } catch { /* not a call that makes anything */ } return r; }; };
  const texture = (gl, target) => gl.getParameter({ [gl.TEXTURE_2D]: gl.TEXTURE_BINDING_2D, [gl.TEXTURE_3D]: gl.TEXTURE_BINDING_3D, [gl.TEXTURE_2D_ARRAY]: gl.TEXTURE_BINDING_2D_ARRAY }[target] ?? gl.TEXTURE_BINDING_CUBE_MAP);
  const cube = (gl, target) => target === gl.TEXTURE_CUBE_MAP ? 6 : 1;
  const image = (gl, target, f, w, h, d = 1, levels = 1, part = false) => {
    const t = texture(gl, target), bytes = w * h * d * (pixel.get(f) ?? 4) * cube(gl, target) * (levels > 1 ? 4 / 3 : 1);
    keep(t, part ? (held.get(t) ?? 0) + bytes : bytes, `${w}x${h}${d > 1 ? `x${d}` : ''} ${name(f)}`);
  };
  after('texStorage2D', (gl, [target, levels, f, w, h]) => { image(gl, target, f, w, h, 1, levels); if (levels > 1) stepped.add(texture(gl, target)); });
  after('texStorage3D', (gl, [target, levels, f, w, h, d]) => image(gl, target, f, w, h, d, levels));
  after('texImage2D', (gl, a) => {
    const [target, level, f] = a, src = a.length > 6 ? { width: a[3], height: a[4] } : a[5];
    const face = target !== gl.TEXTURE_2D;
    if (src) image(gl, target, f, src.videoWidth ?? src.width, src.videoHeight ?? src.height, 1, 1, level > 0 || (face && target !== gl.TEXTURE_CUBE_MAP_POSITIVE_X));
  });
  after('texImage3D', (gl, [target, level, f, w, h, d]) => image(gl, target, f, w, h, d, 1, level > 0));
  after('compressedTexImage2D', (gl, [target, level, , w, h, , data]) => { const t = texture(gl, target); keep(t, (level ? held.get(t) ?? 0 : 0) + (data?.byteLength ?? 0), `${level ? of.get(t) : `${w}x${h} packed`}`); });
  // Made again each time a picture is drawn into it, and held once.
  after('generateMipmap', (gl, [target]) => { const t = texture(gl, target); if (held.has(t) && !stepped.has(t)) { stepped.add(t); keep(t, (held.get(t) * 4) / 3, of.get(t)); } });
  after('renderbufferStorage', (gl, [, f, w, h]) => keep(gl.getParameter(gl.RENDERBUFFER_BINDING), w * h * (pixel.get(f) ?? 4), `${w}x${h} ${name(f)}`));
  after('renderbufferStorageMultisample', (gl, [, n, f, w, h]) => keep(gl.getParameter(gl.RENDERBUFFER_BINDING), Math.max(1, n) * w * h * (pixel.get(f) ?? 4), `${w}x${h} ${name(f)} times ${n}`));
  after('bufferData', (gl, [target, data]) => {
    const b = gl.getParameter({ [gl.ARRAY_BUFFER]: gl.ARRAY_BUFFER_BINDING, [gl.ELEMENT_ARRAY_BUFFER]: gl.ELEMENT_ARRAY_BUFFER_BINDING, [gl.UNIFORM_BUFFER]: gl.UNIFORM_BUFFER_BINDING, [gl.PIXEL_PACK_BUFFER]: gl.PIXEL_PACK_BUFFER_BINDING, [gl.PIXEL_UNPACK_BUFFER]: gl.PIXEL_UNPACK_BUFFER_BINDING }[target] ?? gl.ARRAY_BUFFER_BINDING);
    const bytes = typeof data === 'number' ? data : data?.byteLength ?? 0;
    keep(b, bytes, `buffers of ${bytes > 1 << 20 ? `${(bytes / 1048576).toFixed(0)} MB` : 'under 1 MB'}`);
  });
  for (const call of ['deleteTexture', 'deleteBuffer', 'deleteRenderbuffer']) after(call, (gl, [it]) => free(it));
}

/** Megabytes on the card now and at the most, and what holds them, largest first. */
export function cardWeight(top = 8) {
  const gpu = gpuMemory(top);
  const by = new Map();
  for (const [thing, bytes] of held) { const what = of.get(thing), e = by.get(what) ?? [0, 0]; e[0] += bytes; e[1] += 1; by.set(what, e); }
  const MB = (n) => n / 1048576;
  if (gpu && gpu.now > MB(now)) return { ...gpu, models: models.size }; // the title's picture has a small WebGL of its own beside a game drawn by WebGPU
  return { models: models.size, now: Math.round(MB(now)), most: Math.round(MB(most)), things: held.size, list: [...by].sort((a, b) => b[1][0] - a[1][0]).slice(0, top).map(([what, [n, count]]) => `${MB(n).toFixed(1)} MB in ${count} of ${what}`) };
}
