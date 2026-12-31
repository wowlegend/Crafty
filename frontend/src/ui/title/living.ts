// The title's meadow, alive: the picture that stands there already, moved. Beside it lies a small map that says of every point how
// far off it is, how easily the wind bends it and how much sky shows through. One pass over the screen then sways each leaf and
// blade, lets the clouds and their shadows drift, breathes, lets water fall and pours light through the gold; nothing of the scene itself is drawn,
// so a phone hardly notices. Its first frame is the still, point for point.
import { isSoftwareRasteriser } from '../../render/softwareCard.ts';

export type Shot = { picture: string; map: string; sky: string; lens: number; shift: [number, number]; eye: [number, number, number]; right: number[]; up: number[]; on: number[]; near: number; folk: number[]; fit: [number, number] };

const VS = `#version 300 es
out vec2 q; void main() { q = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(q * 2. - 1., 0., 1.); q.y = 1. - q.y; }`;
/** The four grey pictures of the map, one over the other, become the four numbers of one. */
const JOIN = `#version 300 es
precision highp float; in vec2 q; out vec4 o; uniform sampler2D map;
void main() { float k = .25, h = .5 / float(textureSize(map, 0).y); vec2 p = vec2(q.x, clamp((1. - q.y) * k, h, k - h)); o = vec4(texture(map, p).r, texture(map, p + vec2(0., k)).r, texture(map, p + vec2(0., k + k)).r, texture(map, p + vec2(0., k * 3.)).r); }`;
const FS = `#version 300 es
precision highp float; in vec2 q; out vec4 o;
uniform sampler2D pic, map, sky; uniform vec4 cut; uniform float t, live, lens, near, small; uniform vec2 slide, lean; uniform vec3 eye, right, up, on; uniform vec4 folk[4]; uniform float tall;
// map: near / distance, how far across the picture a full gust pushes it, sky that shows through, and how much of a
// cloud's shadow it takes. The first two run smoothly over leaf and gap and the push dies away toward whatever stands still, so the picture bends and never tears
float hash(vec2 p) { vec3 a = fract(vec3(p.xyx) * .1031); a += dot(a, a.yzx + 33.33); return fract((a.x + a.y) * a.z); }
float lump(vec2 p) { vec2 i = floor(p), f = p - i; f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y); }
float soft(vec2 p) { return lump(p) * .55 + lump(p * 2.1 + 7.) * .3 + lump(p * 4.3 + 3.) * .15; }
vec3 ray(vec2 s) { return on + ((s.x - .5 + slide.x) * right + ((.5 - s.y) * tall + slide.y) * up) / lens; }
/** The wind: gusts that roll over the land, and the flutter of what they pass through. */
vec2 gust(vec2 P, vec2 s, float z) {
  float a = dot(P, vec2(.84, .20)), b = dot(P, vec2(-.54, .32)), swell = sin(a * .42 - t * 1.25 + 1.7 * sin(b * .23 + t * .21)), ripple = sin(a * 1.35 - t * 2.7 + b * .7 + 1.3 * swell), side = sin(a * .8 + b * 1.1 - t * 1.9);
  // a stem goes as one: what flutters across it changes slowly along it, and hardly lifts it, or a grass head curls up like smoke
  vec2 own = vec2(lump(s * vec2(40., 9.) + vec2(t * 1.7, t * .4)), lump(s * 14. + vec2(9. - t * .7, t * .9))) - .5; float calm = 1. / (1. + z * z / 900.); return vec2(.40 + .46 * swell * calm + .20 * ripple / (1. + z * z / 90.), .22 * side * calm) + own * vec2(.6, .3) * (.8 + .3 * swell);
}
/** How far the point that was at s has come. */
vec2 went(vec2 s) {
  vec4 m = texture(map, s); float w = m.r * m.r, z = near / max(w, .04); vec3 P = eye + ray(s) * z; vec2 g = gust(P.xy, s * vec2(1., tall), z) * m.g * m.g * .023, by = vec2(g.x, -.12 * abs(g.x) + .5 * g.y);
  // each of the four breathes, in their own time
  for (int k = 0; k < 4; k++) { vec3 d = P - folk[k].xyz; by += vec2(dot(d, right), d.z) * exp(-dot(d, d) * folk[k].w) * .055 * sin(t * (1.35 + .17 * float(k)) + float(k) * 1.9) * lens / z; }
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
  // the clouds sail on, and after a minute and a half as slowly back: behind all that stands before it lies the whole sky
  if (m.b > .01) c = mix(c, texture(sky, at - vec2(.026 + .010 * soft(at * vec2(5., 5. * tall)), .004 * (soft(at * vec2(4., 4. * tall) + 40.) - .5)) * sin(t * .0175)).rgb, live * m.b);
  // their shadows pass over the land, leaves glitter as they turn, and the gold runs
  if (m.b < .99) {
    c *= 1. - .28 * live * m.a * (1. - smoothstep(200., 600., far)) * smoothstep(.46, .66, soft(P.xy * .045 - vec2(t * .05, t * .032))); float leaf = clamp(m.g * 3., 0., 1.) * clamp((c.g - max(c.r * .85, c.b)) * 5., 0., 1.); c *= 1. + live * leaf * .26 * (lump(at * vec2(220., 220. * tall) + vec2(0., t * 2.1)) - .5) * smoothstep(0., 1., .5 + m.g);
    // far off, along the breaks of the mountain, and its water falls
    float peak = smoothstep(300., 700., far) * (1. - m.b), gold = peak * smoothstep(.62, .85, c.r) * smoothstep(.10, .26, c.r - c.b) * (1. - smoothstep(.4, .7, m.a)); c += live * gold * vec3(.40, .24, .08) * (.62 * sin(t * 1.1 - P.z * .021 + 2. * lump(P.xy * .012 + t * .2)) + .12);
    float side = dot(P, right); c += live * peak * smoothstep(.55, .95, m.a) * .30 * (lump(vec2(side * .07, P.z * .022 + t * 1.15)) * .6 + lump(vec2(side * .17 + 9., P.z * .05 + t * 1.9)) * .4 - .5);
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

/** The sizes the canvas is drawn at: no wider than this, however sharp the screen. */
const WIDEST = 2048;
const FPS = 30, IDLE_FPS = 12, IDLE_MS = 30_000, STILL_MS = 300_000;
/** A machine that takes more than twice the time it is given, through this many pictures or this long, keeps the still. */
const JUDGED = 24, JUDGED_MS = 3000;

type Names = Record<string, WebGLUniformLocation | null>;

function program(gl: WebGL2RenderingContext, vs: string, fs: string) {
  const made = gl.createProgram();
  for (const [kind, code] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
    const part = gl.createShader(kind)!;
    gl.shaderSource(part, code);
    gl.compileShader(part);
    gl.attachShader(made, part);
    if (!gl.getShaderParameter(part, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(part) ?? 'shader');
  }
  gl.linkProgram(made);
  const at: Names = {};
  const put = (name: string, ...v: number[]) => {
    if (!(name in at)) at[name] = gl.getUniformLocation(made, name);
    const to = at[name];
    if (v.length === 1) gl.uniform1f(to, v[0]);
    else if (v.length === 2) gl.uniform2fv(to, v);
    else if (v.length === 3) gl.uniform3fv(to, v);
    else gl.uniform4fv(to, v); // or as many fours as there are
  };
  const reads = (name: string, unit: number) => gl.uniform1i(gl.getUniformLocation(made, name), unit);
  return { use: () => gl.useProgram(made), put, reads };
}

function texture(gl: WebGL2RenderingContext, unit: number, from: ImageBitmap | [number, number], least: number = gl.LINEAR) {
  const made = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, made);
  if (Array.isArray(from)) gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, from[0], from[1]);
  else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, from);
  if (least !== gl.LINEAR) gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, least);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return made;
}

// After the player's own world, which loads behind the title.
const open = async (url: string, opt?: ImageBitmapOptions) => createImageBitmap(await (await fetch(url, { priority: 'low' })).blob(), opt);
const RAW: ImageBitmapOptions = { colorSpaceConversion: 'none', premultiplyAlpha: 'none' };

/**
 * Draws into the canvas until the function it answers with is called, which gives back all it holds. `first` is called when its
 * first frame, the still itself, stands there; `tired` when this machine is too slow for it, or its card was lost. It rests while
 * the page is hidden and once whoever looks is `leaving`, slows after half a minute with nobody there and stands still after five.
 */
export async function living(canvas: HTMLCanvasElement, shot: Shot, first: () => void, tired: () => void, leaving: () => boolean = () => false): Promise<() => void> {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power', failIfMajorPerformanceCaveat: true });
  if (!gl) throw new Error('no graphics card');
  const pictures: Promise<ImageBitmap>[] = [];
  try { return await setUp(gl, pictures, canvas, shot, first, tired, leaving); } catch (e) {
    // It leaves nothing behind, whatever stopped it: 23 MB of pictures lay about on a phone in the very seconds when its memory is fullest.
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    for (const one of pictures) one.then((b) => b.close(), () => {});
    throw e;
  }
}

async function setUp(gl: WebGL2RenderingContext, pictures: Promise<ImageBitmap>[], canvas: HTMLCanvasElement, shot: Shot, first: () => void, tired: () => void, leaving: () => boolean): Promise<() => void> {
  // Chrome started with its software card allowed hands that one out all the same, and it would draw on the game's own time.
  if (isSoftwareRasteriser(gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER))) throw new Error('no graphics card');
  pictures.push(open(shot.picture), open(shot.map, RAW), open(shot.sky));
  const [pic, map, sky] = await Promise.all(pictures);
  if (leaving()) throw new Error('nobody is left to look');
  gl.bindVertexArray(gl.createVertexArray());

  const grey = texture(gl, 2, map), size: [number, number] = [map.width, map.height / 4], joined = texture(gl, 1, size), into = gl.createFramebuffer();
  const join = program(gl, VS, JOIN);
  join.use();
  join.reads('map', 2);
  gl.bindFramebuffer(gl.FRAMEBUFFER, into);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, joined, 0);
  gl.viewport(0, 0, ...size);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.deleteFramebuffer(into);
  gl.deleteTexture(grey);

  texture(gl, 0, pic, gl.LINEAR_MIPMAP_LINEAR);
  texture(gl, 2, sky);
  for (const way of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, way, gl.MIRRORED_REPEAT);
  const [pw, ph] = [pic.width, pic.height];
  for (const b of [pic, map, sky]) b.close();

  const land = program(gl, VS, FS), motes = program(gl, MOTE_VS, MOTE_FS);
  for (const p of [land, motes]) {
    p.use();
    p.reads('pic', 0);
    p.reads('map', 1);
    p.reads('sky', 2);
    p.put('lens', shot.lens);
    p.put('near', shot.near);
    p.put('tall', ph / pw);
    p.put('slide', ...shot.shift);
    for (const name of ['eye', 'right', 'up', 'on'] as const) p.put(name, ...shot[name]);
    p.put('folk', ...shot.folk);
  }
  gl.blendFunc(gl.ONE, gl.ONE);

  let raf = 0, last = 0, begun = 0, stopped = false, judged = false, seen = performance.now();
  const aim = [0, 0], lean = [0, 0], late: number[] = [];
  const wake = () => { seen = performance.now(); };
  const move = (e: PointerEvent) => {
    wake();
    if (e.pointerType !== 'mouse') return;
    aim[0] = e.clientX / innerWidth - 0.5;
    aim[1] = 0.5 - e.clientY / innerHeight;
  };
  const stop = () => {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(raf);
    removeEventListener('pointermove', move);
    removeEventListener('pointerdown', wake);
    removeEventListener('keydown', wake);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    canvas.width = canvas.height = 1;
  };
  const giveUp = () => { if (!stopped) { stop(); tired(); } };

  const frame = (now: number) => {
    if (leaving()) return;
    raf = requestAnimationFrame(frame);
    const away = now - seen, every = 1000 / (away > IDLE_MS ? IDLE_FPS : FPS);
    if (away > STILL_MS || now - last < every - 3) return;
    const k = Math.min(2, devicePixelRatio, WIDEST / canvas.clientWidth), w = Math.round(canvas.clientWidth * k), h = Math.round(canvas.clientHeight * k);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    if (!begun) begun = last = now;
    else if (!judged) {
      late.push(now - last);
      judged = late.length === JUDGED || (late.length > 4 && late.reduce((sum, ms) => sum + Math.min(ms, 1000), 0) > JUDGED_MS);
      if (judged && late.toSorted((a, b) => a - b)[late.length >> 1] > every * 2) { giveUp(); return; }
    }
    const dt = Math.min(0.1, (now - last) / 1000), time = (now - begun) / 1000, live = Math.min(1, time / 2.5);
    last = now;
    // the part of the picture that shows, as the still is fitted
    const cover = Math.max(w / pw, h / ph), cw = w / pw / cover, ch = h / ph / cover;
    for (const i of [0, 1]) lean[i] += (aim[i] * 0.03 + 0.008 * Math.sin(time * 0.31 + i * 2) - lean[i]) * Math.min(1, dt * 2.2);
    gl.viewport(0, 0, w, h);
    for (const p of [land, motes]) {
      p.use();
      p.put('t', time);
      p.put('live', live * live * (3 - 2 * live));
      p.put('cut', (1 - cw) * shot.fit[0], (1 - ch) * shot.fit[1], cw, ch);
      p.put('lean', ...lean);
    }
    motes.put('px', w);
    land.use();
    land.put('small', cover < 0.85 ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    motes.use();
    gl.enable(gl.BLEND);
    gl.drawArrays(gl.POINTS, 0, 70);
    gl.disable(gl.BLEND);
    if (time === 0) first();
  };
  canvas.addEventListener('webglcontextlost', giveUp);
  addEventListener('pointermove', move, { passive: true });
  addEventListener('pointerdown', wake, { passive: true });
  addEventListener('keydown', wake);
  raf = requestAnimationFrame(frame);
  return stop;
}
