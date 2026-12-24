// fishModel.ts: a fish's body from its numbers (fish.ts `body`): a skin of rings along the back with a mouth, gill covers and scales, fins
// of ribs and web, and wet eyes, its colours in the vertices. A metre long, its nose toward -z.
import * as THREE from 'three';
import { realMaterial } from '../render/realMaterial.ts';
import type { FishBody } from './fish.ts';

const RINGS = 52, ROUND = 28;
/** Of its length; the tail fin has the rest. */
const BODY = 0.8;
const clamp = (t: number) => Math.min(1, Math.max(0, t));
const smooth = (t: number) => { const x = clamp(t); return x * x * (3 - 2 * x); };
const bump = (x: number, at: number, wide: number) => Math.exp(-(((x - at) / wide) ** 2));

/** How full the body is at `u` along it (0 nose, 1 the root of the tail), 0 to 1. */
export function fullness(u: number, thick: number) {
  return u < thick ? Math.pow(Math.sin((u / thick) * Math.PI * 0.5), 0.62) : 1 - 0.84 * smooth((u - thick) / (1 - thick));
}

/** The same dice for the same fish: its spots stay where they are. */
const noise = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
/** 0 to 1 near one of the marks strewn over (x, y). */
function spots(x: number, y: number, many: number) {
  const px = x * many, py = y * many, cx = Math.floor(px), cy = Math.floor(py);
  let near = 0;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    const a = cx + i, b = cy + j, r = 0.22 + 0.24 * noise(a + 9, b);
    near = Math.max(near, 1 - smooth((Math.hypot(px - a - noise(a, b), py - b - noise(b, a + 3)) - r) / 0.14 + 0.5));
  }
  return near;
}

const SCALES_M = 0.135, TILE = 8; // metres of a fish a tile of scales covers, and how many stand in it each way

/** `body`'s mesh. `sway` in its userData is how far each point goes with the tail. */
export function fishGeometry(body: Readonly<FishBody>) {
  const pos: number[] = [], col: number[] = [], sway: number[] = [], uv: number[] = [], index: number[] = [];
  const paint = { back: new THREE.Color(body.back), side: new THREE.Color(body.side), belly: new THREE.Color(body.belly), mark: new THREE.Color(body.mark) };
  const c = new THREE.Color(), dark = new THREE.Color('#15181C'), gum = new THREE.Color('#7A3A36');
  const put = (x: number, y: number, z: number, colour: THREE.Color, s = 0.5, t = 0.5) => {
    pos.push(x, y, z); col.push(colour.r, colour.g, colour.b); uv.push(s, t); sway.push(smooth((z + 0.5 - 0.25) / 0.75));
    return pos.length / 3 - 1;
  };
  const round = Math.PI * Math.max(body.high, body.wide);
  /** Half its height above the spine and below, and half its width, at `u`. A back is flatter than a belly, and a jaw blunter than either. */
  const shape = (u: number) => {
    const r = Math.max(0.05, fullness(u + 0.022 * (1 - smooth(u / 0.2)), body.thick)), head = 1 - smooth(u / 0.16);
    return { up: r * body.high * (0.47 - 0.05 * head), down: r * body.high * (0.52 - 0.02 * head), out: r * body.wide * 0.5 * (1 - 0.12 * smooth((u - 0.6) / 0.4)) };
  };
  /** Where the gill cover ends: a curve bowed toward the tail. */
  const gill = (up: number) => 0.255 - 0.05 * up * up;

  const skin = (u: number, a: number) => {
    const up = Math.sin(a), g = gill(up), s = u * BODY, t = (a / (Math.PI * 2)) * round, wander = (noise(Math.floor(u * 40), 3) - 0.5) * 0.12;
    if (up > 0) c.copy(paint.side).lerp(paint.back, smooth((up + wander - 0.18) / 0.55)); else c.copy(paint.side).lerp(paint.belly, smooth((-up + wander) / 0.6));
    // The pattern goes over the back and thins out down the side.
    const over = smooth((up + 0.42) / 0.5) * smooth((u - 0.2) / 0.08) * (1 - smooth((u - 0.93) / 0.06));
    if (body.marks === 'bars') c.lerp(paint.mark, 0.86 * over * smooth((Math.sin(u * 31 + Math.sin(a * 2) * 0.35) - 0.12) / 0.4));
    if (body.marks === 'spots') c.lerp(paint.mark, 0.8 * over * spots(s, t, 11));
    // The line a fish feels the water with.
    if (u > 0.26) c.lerp(paint.back, 0.45 * bump(up, 0.16 - 0.2 * smooth((u - 0.2) / 0.5), 0.07));
    // The head is smooth and a little darker over the nose; the gill's edge lies in its own shadow.
    c.lerp(paint.back, 0.35 * (1 - smooth(u / 0.12)) * smooth((up + 0.3) / 0.6));
    c.lerp(dark, 0.55 * bump(u, g + 0.012, 0.011) * smooth((0.9 - Math.abs(up)) / 0.3));
    return c;
  };
  for (let i = 0; i <= RINGS; i++) {
    // Closer together over the head, where there is more to see.
    const u = Math.pow(i / RINGS, 1.25), { up: high, down, out } = shape(u);
    for (let j = 0; j < ROUND; j++) {
      const a = (j / ROUND) * Math.PI * 2, sin = Math.sin(a), cos = Math.cos(a), g = gill(sin);
      // The gill cover stands off the body behind it; the mouth is a cut under the nose.
      const k = 1 + 0.045 * smooth((u - g + 0.09) / 0.07) * (1 - smooth((u - g) / 0.014)) - 0.2 * smooth((0.085 - u) / 0.05) * bump(sin, -0.3 - u * 2.2, 0.12);
      const scaled = u > g + 0.02 && u < 0.96;
      // Rounder than an ellipse along the flank, and drawn to an edge along the back.
      const x = Math.sign(cos) * Math.pow(Math.abs(cos), 0.86) * out * k, y = sin * (sin > 0 ? high : down) * k;
      const colour = skin(u, a);
      colour.lerp(gum, 0.85 * smooth((0.085 - u) / 0.03) * bump(sin, -0.3 - u * 2.2, 0.11));
      put(x, y - 0.02 * body.high * (1 - u), -0.5 + u * BODY, colour, scaled ? (u * BODY) / SCALES_M : 0.5, scaled ? ((a / (Math.PI * 2)) * Math.max(2, Math.round(round / SCALES_M))) : 0.5);
    }
  }
  for (let i = 0; i < RINGS; i++) for (let j = 0; j < ROUND; j++) {
    const a = i * ROUND + j, b = i * ROUND + ((j + 1) % ROUND);
    if (j + 1 === ROUND) continue; // the seam, below
    index.push(a, b, a + ROUND, b, b + ROUND, a + ROUND);
  }
  // Round the seam the scales go on, so its points are there twice.
  const seam: number[] = [], turns = Math.max(2, Math.round(round / SCALES_M));
  for (let i = 0; i <= RINGS; i++) { const k = i * ROUND; seam.push(put(pos[k * 3]!, pos[k * 3 + 1]!, pos[k * 3 + 2]!, c.setRGB(col[k * 3]!, col[k * 3 + 1]!, col[k * 3 + 2]!), uv[k * 2]!, uv[k * 2 + 1]! === 0.5 ? 0.5 : turns)); }
  for (let i = 0; i < RINGS; i++) { const a = i * ROUND + ROUND - 1; index.push(a, seam[i]!, a + ROUND, seam[i]!, seam[i + 1]!, a + ROUND); }
  const nose = put(0, -0.02 * body.high, -0.508, c.copy(paint.side).lerp(paint.back, 0.35));
  for (let j = 0; j < ROUND; j++) index.push(nose, (j + 1) % ROUND, j);

  /** A fin: ribs from a root to an edge, and the web between them hanging back. `rib(t)` is where the one at `t` begins and ends. */
  const from = new THREE.Vector3(), to = new THREE.Vector3(), across = new THREE.Vector3(), p = new THREE.Vector3();
  const fin = (ribs: number, tint: number, rib: (t: number, from: THREE.Vector3, to: THREE.Vector3) => void) => {
    const LONG = 6, wide = ribs * 2, first = pos.length / 3;
    rib(0, from, to); across.copy(to).sub(from); rib(1, from, p); across.cross(p.sub(from)).normalize();
    for (let i = 0; i <= wide; i++) {
      const web = i % 2; // every other column is web: thinner, paler, and shorter than its ribs
      rib(i / wide, from, to);
      for (let j = 0; j <= LONG; j++) {
        const v = j / LONG, w = v * (web ? 0.965 : 1);
        p.copy(from).lerp(to, w).addScaledVector(across, (web ? -1 : 1) * 0.0017 * (1 - v * 0.6));
        c.copy(paint.back).lerp(paint.side, 0.25 + 0.5 * v).lerp(paint.mark, tint * (0.25 + 0.5 * v));
        c.multiplyScalar(web ? 1.1 : 0.82);
        put(p.x, p.y, p.z, c);
      }
    }
    for (let i = 0; i < wide; i++) for (let j = 0; j < LONG; j++) { const a = first + i * (LONG + 1) + j, b = a + LONG + 1; index.push(a, b, a + 1, b, b + 1, a + 1); }
  };
  const along = (u: number) => -0.5 + u * BODY, root = shape(1), end = along(1);
  // The tail, forked: long at its points, short between them.
  fin(15, 0.35, (t, a, b) => {
    const k = t * 2 - 1, spread = Math.sign(k) * Math.pow(Math.abs(k), 0.85);
    a.set(0, k * root.up * 0.95, end - 0.02);
    b.set(0, spread * body.tail * 0.5, end + 0.2 * (0.42 + 0.58 * Math.pow(Math.abs(k), 1.5)));
  });
  // Along the back, highest at its front, and under the tail.
  fin(13, 0.3, (t, a, b) => {
    const u = 0.33 + 0.42 * t, y = shape(u).up;
    a.set(0, y * 0.93 - 0.02 * body.high * (1 - u), along(u));
    b.set(0, y + body.fin * 0.72 * (0.28 + 0.72 * Math.pow(Math.sin(Math.PI * clamp(0.16 + t * 0.8)), 0.8)) * (1 - 0.45 * t), along(u) + 0.05 + 0.05 * t);
  });
  fin(8, 0.3, (t, a, b) => {
    const u = 0.66 + 0.18 * t, y = -shape(u).down;
    a.set(0, y * 0.92, along(u));
    b.set(0, y - body.fin * 0.62 * (1 - 0.62 * t), along(u) + 0.07);
  });
  for (const s of [-1, 1]) {
    // Behind the gills, and the pair under the belly.
    const u = 0.29, { out, down } = shape(u), long = 0.12 + 0.12 * body.high;
    fin(7, 0.1, (t, a, b) => {
      a.set(s * out * 0.93, -down * (0.22 + 0.2 * t), along(u) + 0.006 * t);
      b.set(s * (out + 0.055 + 0.02 * t), -down * (0.18 + 0.95 * t), along(u) + long * (1 - 0.45 * t * t));
    });
    const v = 0.42, belly = shape(v);
    fin(5, 0.2, (t, a, b) => {
      a.set(s * belly.out * 0.3, -belly.down * 0.93, along(v) + 0.03 * t);
      b.set(s * (belly.out * 0.42 + 0.02), -belly.down - body.fin * 0.42 * (1 - 0.5 * t), along(v) + 0.06 + 0.03 * t);
    });
  }

  // An eye, set in the skin: a black pupil in a ring of gold.
  const iris = c.copy(paint.side).lerp(new THREE.Color('#D9B25A'), 0.65).clone(), ball = new THREE.SphereGeometry(1, 18, 14), q = ball.getAttribute('position');
  for (const s of [-1, 1]) {
    const flat = body.wide > body.high, u = 0.125, at = shape(u), size = Math.min(0.03, 0.045 * Math.max(body.high, 0.3) + 0.008), a = flat ? 1.05 : 0.3;
    const ox = s * Math.pow(Math.cos(a), 0.86) * at.out, oy = Math.sin(a) * at.up - 0.018 * body.high, outward = p.set(flat ? s * 0.4 : s, flat ? 1 : 0.18, -0.12).normalize().clone(), first = pos.length / 3;
    for (let i = 0; i < q.count; i++) {
      const d = across.fromBufferAttribute(q, i), facing = d.dot(outward);
      put(ox - outward.x * size * 0.45 + d.x * size, oy - outward.y * size * 0.45 + d.y * size, along(u) - outward.z * size * 0.45 + d.z * size, facing > 0.86 ? dark : facing > 0.6 ? iris : dark);
    }
    for (const i of ball.index!.array) index.push(first + i);
  }
  ball.dispose();

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  // The two sides of the seam are one skin.
  const n = g.getAttribute('normal');
  for (let i = 0; i <= RINGS; i++) { p.fromBufferAttribute(n, i * ROUND).add(from.fromBufferAttribute(n, seam[i]!)).normalize(); n.setXYZ(i * ROUND, p.x, p.y, p.z); n.setXYZ(seam[i]!, p.x, p.y, p.z); }
  g.userData.rest = Float32Array.from(pos);
  g.userData.sway = Float32Array.from(sway);
  return g;
}

/** A tile of overlapping scales: which way each point of it faces, and how it takes the light. */
function scales() {
  const N = 256, tall = new Float32Array(N * N), facing = new Uint8Array(N * N * 4), rough = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    // Rows from head to tail, each half a scale along from the last; the one nearer the head lies on top.
    const s = (x / N) * TILE, t = (y / N) * TILE;
    let h = 0;
    for (let k = 1; k >= -1 && !h; k--) {
      const row = Math.floor(s) + k, shift = ((row % 2) + 2) % 2 * 0.5, dx = s - row, dy = ((((t - shift) % 1) + 1) % 1) - 0.5, r = Math.hypot(dx * 0.62, dy);
      if (r < 0.58 && dx > 0) h = 0.35 + 0.65 * (dx / 0.94) - 0.5 * dy * dy - 0.4 * smooth((r - 0.5) / 0.08);
    }
    tall[y * N + x] = h;
  }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const at = (a: number, b: number) => tall[((b + N) % N) * N + ((a + N) % N)]!, i = (y * N + x) * 4;
    const dx = (at(x + 1, y) - at(x - 1, y)) * 2.2, dy = (at(x, y + 1) - at(x, y - 1)) * 2.2, l = Math.hypot(dx, dy, 1);
    facing[i] = 127.5 - (dx / l) * 127.5; facing[i + 1] = 127.5 - (dy / l) * 127.5; facing[i + 2] = 127.5 + 127.5 / l; facing[i + 3] = 255;
    rough[i] = 255; rough[i + 1] = 150 + 105 * (1 - at(x, y)); rough[i + 2] = 255; rough[i + 3] = 255;
  }
  return [facing, rough].map((data) => {
    const t = new THREE.DataTexture(data, N, N);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
    return t;
  }) as [THREE.DataTexture, THREE.DataTexture];
}

/** Wet skin. `dispose` lets its scales go too. */
export function fishMaterial(props: THREE.MeshStandardMaterialParameters = {}) {
  const [normalMap, roughnessMap] = scales(), m = realMaterial(null, { vertexColors: true, roughness: 0.4, metalness: 0.18, normalMap, roughnessMap, side: THREE.DoubleSide, ...props });
  m.addEventListener('dispose', () => { normalMap.dispose(); roughnessMap.dispose(); });
  return m;
}

/** The body's own beat: a bend that grows toward the tail. */
export function wriggle(g: THREE.BufferGeometry, time: number, amount: number) {
  const p = g.getAttribute('position').array, r = g.userData.rest, s = g.userData.sway;
  for (let i = 0; i < s.length; i++) p[i * 3] = r[i * 3] + s[i] * amount * Math.sin(time - r[i * 3 + 2] * 4);
  g.getAttribute('position').needsUpdate = true;
}
