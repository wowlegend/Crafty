// The title's meadow, alive: the picture that stands there already, moved. Beside it lies a small map that says of every point how
// far off it is, how easily the wind bends it and how much sky shows through. One pass over the screen then sways each leaf and
// blade, lets the clouds and their shadows drift, breathes, and pours light through the gold; nothing of the scene itself is drawn,
// so a phone hardly notices. Its first frame is the still, point for point.
export type Shot = { picture: string; map: string; sky: string; lens: number; shift: [number, number]; eye: [number, number, number]; right: number[]; up: number[]; on: number[]; near: number; giant: number[]; wolf: number[]; fit: [number, number] };

const VS = `#version 300 es
out vec2 q; void main() { q = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(q * 2. - 1., 0., 1.); q.y = 1. - q.y; }`;
/** The four grey pictures of the map, one over the other, become the four numbers of one. */
const JOIN = `#version 300 es
precision highp float; in vec2 q; out vec4 o; uniform sampler2D map;
void main() { float k = .25, h = .5 / float(textureSize(map, 0).y); vec2 p = vec2(q.x, clamp((1. - q.y) * k, h, k - h)); o = vec4(texture(map, p).r, texture(map, p + vec2(0., k)).r, texture(map, p + vec2(0., k + k)).r, texture(map, p + vec2(0., k * 3.)).r); }`;
const FS = `#version 300 es
precision highp float; in vec2 q; out vec4 o;
uniform sampler2D pic, map, sky; uniform vec4 cut; uniform float t, live, lens, near, small; uniform vec2 slide, lean; uniform vec3 eye, right, up, on, giant, wolf; uniform float tall;
// map: near / distance, how far across the picture a full gust pushes it, sky that shows through, and how much of a
// cloud's shadow it takes. The first two run smoothly over leaf and gap and the push dies away toward whatever stands still, so the picture bends and never tears
float hash(vec2 p) { vec3 a = fract(vec3(p.xyx) * .1031); a += dot(a, a.yzx + 33.33); return fract((a.x + a.y) * a.z); }
float lump(vec2 p) { vec2 i = floor(p), f = p - i; f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y); }
float soft(vec2 p) { return lump(p) * .55 + lump(p * 2.1 + 7.) * .3 + lump(p * 4.3 + 3.) * .15; }
vec3 ray(vec2 s) { return on + ((s.x - .5 + slide.x) * right + ((.5 - s.y) * tall + slide.y) * up) / lens; }
/** The wind: gusts that roll over the land, and the flutter of what they pass through. */
vec2 gust(vec2 P, vec2 s, float z) {
  float a = dot(P, vec2(.84, .54)), b = dot(P, vec2(-.54, .84)), swell = sin(a * .42 - t * 1.25 + 1.7 * sin(b * .23 + t * .21)), ripple = sin(a * 1.35 - t * 2.7 + b * .7 + 1.3 * swell), side = sin(a * .8 + b * 1.1 - t * 1.9);
  vec2 own = vec2(lump(s * 46. + vec2(t * 1.7, t * .6)), lump(s * 46. + vec2(9. - t * .7, t * 1.9))) - .5; float calm = 1. / (1. + z * z / 900.); return vec2(.40 + .46 * swell * calm + .20 * ripple / (1. + z * z / 90.), .22 * side * calm) + own * (.7 + .5 * swell);
}
/** How far the point that was at s has come. */
vec2 went(vec2 s) {
  vec4 m = texture(map, s); float w = m.r * m.r, z = near / max(w, .04); vec3 P = eye + ray(s) * z; vec2 g = gust(P.xy, s * vec2(1., tall), z) * m.g * m.g * .03, by = vec2(g.x, -.12 * abs(g.x) + .5 * g.y);
  // the two breathe
  vec3 w0 = P - wolf - vec3(.05, .1, .75); by += vec2(w0.x, w0.z) * exp(-dot(w0, w0) * 5.) * .022 * sin(t * 1.9) * lens / z; vec3 g0 = P - giant - vec3(0., 0., 2.1); by += vec2(g0.x * .5, g0.z) * exp(-dot(g0, g0) * .7) * .014 * sin(t * .8 + 1.) * lens / z;
  return (by - lean * lens / z) * vec2(1., -1. / tall) * live;
}
vec3 sharp(vec2 uv) {
  if (small > .5) return texture(pic, uv, -.35).rgb;
  vec2 size = vec2(textureSize(pic, 0)), p = uv * size, c = floor(p - .5) + .5, f = p - c, w0 = f * (-.5 + f * (1. - .5 * f)), w1 = 1. + f * f * (-2.5 + 1.5 * f), w2 = f * (.5 + f * (2. - 1.5 * f)), w3 = f * f * (-.5 + .5 * f), w = w1 + w2, t0 = (c - 1.) / size, t3 = (c + 2.) / size, m = (c + w2 / w) / size;
  vec4 k = vec4(w.x * w0.y, w0.x * w.y, w3.x * w.y, w.x * w3.y); float n = w.x * w.y; return max((k.x * texture(pic, vec2(m.x, t0.y)).rgb + k.y * texture(pic, vec2(t0.x, m.y)).rgb + n * texture(pic, m).rgb + k.z * texture(pic, vec2(t3.x, m.y)).rgb + k.w * texture(pic, vec2(m.x, t3.y)).rgb) / (k.x + k.y + k.z + k.w + n), 0.);
}
void main() {
  vec2 uv = cut.xy + q * cut.zw, at = uv; for (int k = 0; k < 3; k++) at = uv - went(at); at = clamp(at, vec2(.0005), vec2(.9995));
  vec4 m = texture(map, at); float far = near / max(m.r * m.r, 1e-3); vec3 c = sharp(at), P = eye + ray(at) * far;
  // the clouds sail on: two copies of the sky, each carried along for a while and faded out before it has gone too far
  if (m.b > .01) { vec2 run = vec2(.030, .0) + .010 * (vec2(soft(at * vec2(5., 5. * tall)), soft(at * vec2(5., 5. * tall) + 40.)) - .5); float a = fract(t / 64. + .5), b = fract(t / 64.); vec3 now = mix(texture(sky, at - run * (b - .5)).rgb, texture(sky, at - run * (a - .5)).rgb, 1. - abs(2. * a - 1.)); c += live * m.b * (now - texture(sky, at).rgb); }
  // their shadows pass over the land, leaves glitter as they turn, and the gold runs
  if (m.b < .99) {
    c *= 1. - .28 * live * m.a * smoothstep(.46, .66, soft(P.xy * .045 - vec2(t * .05, t * .032))); float leaf = clamp(m.g * 3., 0., 1.) * clamp((c.g - max(c.r * .85, c.b)) * 5., 0., 1.); c *= 1. + live * leaf * .5 * (lump(at * vec2(220., 220. * tall) + vec2(0., t * 2.1)) - .5) * smoothstep(0., 1., .5 + m.g);
    float gold = smoothstep(.55, .9, c.r) * smoothstep(.18, .42, c.r - c.b) * smoothstep(.35, .6, c.g) * (1. - smoothstep(3., 3.6, length(P.xy - giant.xy))) * (1. - smoothstep(.3, .5, m.g)); c += live * gold * vec3(.34, .19, .05) * (.5 * sin(t * 1.1 - P.z * 1.7 + 2. * lump(P.xy * 1.3 + t * .2)) + .1);
  }
  o = vec4(c, 1.);
}`;
/** Seeds and dust in the sun, that the meadow gives off. */
const MOTE_VS = `#version 300 es
precision highp float; uniform float t, live, lens, near, tall, px; uniform vec2 slide, lean; uniform vec4 cut; uniform vec3 eye, right, up, on; uniform highp sampler2D map; out float lit;
float h(float n) { return fract(sin(n * 91.345 + 4.7) * 47453.5453); }
void main() {
  float i = float(gl_VertexID), a = h(i), b = h(i + 71.), c = h(i + 133.), z = 2.2 + 9. * a * a; vec2 s = vec2(fract(b + t * (.006 + .008 * c) * 3. / z), fract(c - t * .004 * (.4 + a)) * .75 + .2); vec3 d = on + ((s.x - .5 + slide.x) * right + ((.5 - s.y) * tall + slide.y) * up) / lens;
  s += vec2(sin(t * (.5 + b) + i), cos(t * (.4 + c) + i * 2.)) * .006 * 4. / z - lean * lens / z; float w = texture(map, s).r; lit = near / max(w * w, 1e-4) > z ? (.35 + .65 * a) * (.5 + .5 * sin(t * (1.1 + b) + i * 3.)) * smoothstep(0., .08, s.x) * (1. - smoothstep(.92, 1., s.x)) * live : 0.;
  vec2 p = (s - cut.xy) / cut.zw; gl_Position = vec4(p.x * 2. - 1., 1. - p.y * 2., 0., lit > 0. ? 1. : -1.); gl_PointSize = clamp(px * .010 * lens / z / cut.z, 1.5, 14.); }`;
const MOTE_FS = `#version 300 es
precision highp float; in float lit; out vec4 o; void main() { vec2 p = gl_PointCoord * 2. - 1.; float a = exp(-dot(p, p) * 3.5) * lit; o = vec4(vec3(1., .93, .72) * a * .8, 0.); }`;

/**
 * Draws into the canvas until stopped. `first` is called when its first frame, the still itself, stands there; `stop` gives back all
 * it holds. It rests while the page is hidden, slows after half a minute with nobody there and stands still after five. `load` draws
 * each frame that many times over and waits for it, so that `last` tells what one weighs.
 */
export async function living(canvas: HTMLCanvasElement, shot: Shot, first: () => void, fps = 30, load = 1): Promise<{ stop(): void; last(): number }> {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' }); if (!gl) throw new Error('no WebGL 2');
  const open = async (url: string, opt?: ImageBitmapOptions) => createImageBitmap(await (await fetch(url)).blob(), opt), raw: ImageBitmapOptions = { colorSpaceConversion: 'none', premultiplyAlpha: 'none' };
  const [pic, map, sky] = await Promise.all([open(shot.picture), open(shot.map, raw), open(shot.sky)]);
  const program = (vs: string, fs: string) => { const p = gl.createProgram()!; for (const [kind, code] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) { const s = gl.createShader(kind)!; gl.shaderSource(s, code); gl.compileShader(s); gl.attachShader(p, s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) ?? 'shader'); } gl.linkProgram(p); return p; };
  const texture = (unit: number, from: TexImageSource | [number, number], least: number = gl.LINEAR) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); if (Array.isArray(from)) gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, from[0], from[1]); else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, from); if (least !== gl.LINEAR) gl.generateMipmap(gl.TEXTURE_2D); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, least], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
  gl.bindVertexArray(gl.createVertexArray());
  const grey = texture(2, map), join = program(VS, JOIN), size: [number, number] = [map.width, map.height / 4], joined = texture(1, size), into = gl.createFramebuffer(); gl.useProgram(join); gl.uniform1i(gl.getUniformLocation(join, 'map'), 2); gl.bindFramebuffer(gl.FRAMEBUFFER, into); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, joined, 0); gl.viewport(0, 0, ...size); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(into); gl.deleteTexture(grey);
  texture(0, pic, gl.LINEAR_MIPMAP_LINEAR); texture(2, sky); const [pw, ph] = [pic.width, pic.height]; for (const b of [pic, map, sky]) b.close();
  const main = program(VS, FS), motes = program(MOTE_VS, MOTE_FS), at = new Map<string, WebGLUniformLocation | null>(), put = (p: WebGLProgram, name: string, ...v: number[]) => { const key = `${p === main}${name}`; if (!at.has(key)) at.set(key, gl.getUniformLocation(p, name)); const l = at.get(key)!; if (v.length === 1) gl.uniform1f(l, v[0]); else if (v.length === 2) gl.uniform2f(l, v[0], v[1]); else if (v.length === 3) gl.uniform3f(l, v[0], v[1], v[2]); else gl.uniform4f(l, v[0], v[1], v[2], v[3]); };
  for (const p of [main, motes]) { gl.useProgram(p); gl.uniform1i(gl.getUniformLocation(p, 'pic'), 0); gl.uniform1i(gl.getUniformLocation(p, 'map'), 1); gl.uniform1i(gl.getUniformLocation(p, 'sky'), 2); put(p, 'lens', shot.lens); put(p, 'near', shot.near); put(p, 'tall', ph / pw); put(p, 'slide', ...shot.shift); put(p, 'eye', ...shot.eye); put(p, 'right', ...shot.right); put(p, 'up', ...shot.up); put(p, 'on', ...shot.on); put(p, 'giant', ...shot.giant); put(p, 'wolf', ...shot.wolf); }
  gl.blendFunc(gl.ONE, gl.ONE); let raf = 0, last = -1e9, begun = 0, told = false, stopped = false, took = 0, seen = performance.now(); const aim = [0, 0], lean = [0, 0];
  const move = (e: PointerEvent) => { seen = performance.now(); if (e.pointerType === 'mouse') { aim[0] = e.clientX / innerWidth - 0.5; aim[1] = 0.5 - e.clientY / innerHeight; } }, wake = () => { seen = performance.now(); };
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame); const away = fps > 30 ? 0 : now - seen, every = 1000 / (away > 30000 ? 12 : fps); if (away > 300000 || now - last < every - 3) return; const dt = Math.min(0.1, (now - last) / 1000); last = now; const now0 = performance.now();
    const k = Math.min(2, devicePixelRatio, 2048 / canvas.clientWidth), w = Math.round(canvas.clientWidth * k), h = Math.round(canvas.clientHeight * k); if (!w || !h) return; if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    // the part of the picture that shows, as the still is fitted
    const cover = Math.max(w / pw, h / ph), cw = w / pw / cover, ch = h / ph / cover, cut = [(1 - cw) * shot.fit[0], (1 - ch) * shot.fit[1], cw, ch]; if (!begun) begun = now; const time = (now - begun) / 1000, live = Math.min(1, time / 2.5), ease = live * live * (3 - 2 * live);
    for (const i of [0, 1]) lean[i] += (aim[i] * 0.03 + 0.008 * Math.sin(time * 0.31 + i * 2) - lean[i]) * Math.min(1, dt * 2.2);
    gl.viewport(0, 0, w, h); for (const p of [main, motes]) { gl.useProgram(p); put(p, 't', time); put(p, 'live', ease); put(p, 'small', cover < .85 ? 1 : 0); put(p, 'cut', ...cut); put(p, 'lean', lean[0], lean[1]); if (p === motes) { put(p, 'px', w); gl.enable(gl.BLEND); gl.drawArrays(gl.POINTS, 0, 70); gl.disable(gl.BLEND); } else for (let i = 0; i < load; i++) gl.drawArrays(gl.TRIANGLES, 0, 3); }
    if (load > 1) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); took = performance.now() - now0;
    if (!told) { told = true; first(); }
  };
  const stop = () => { if (stopped) return; stopped = true; cancelAnimationFrame(raf); removeEventListener('pointermove', move); removeEventListener('keydown', wake); gl.getExtension('WEBGL_lose_context')?.loseContext(); canvas.width = canvas.height = 1; };
  canvas.addEventListener('webglcontextlost', stop); addEventListener('pointermove', move, { passive: true }); addEventListener('keydown', wake); raf = requestAnimationFrame(frame); return { stop, last: () => took };
}
