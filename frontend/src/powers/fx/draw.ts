// draw.ts: the powers drawn, for both renderers: five instanced draws (fx/looks.ts), filled from what is on stage (stage.ts)
// and from what each body holds (states.ts). It reads and never decides. PowersRig.tsx owns one and calls `step` a frame.
import * as THREE from 'three';
import type { Mob } from '../../ecs/entity.ts';
import type { Point } from '../../types/place.ts';
import { worldNow } from '../../game/worldClock.ts';
import { drawnBody } from '../../fight/seen.ts';
import { useGameStore } from '../../store/useGameStore.jsx';
import { bodyRadius } from '../../game/mobSlide.ts';
import { LIGHT, type Tint } from '../elements.ts';
import { heightOf } from '../bodies.ts';
import { flights, fresh, patches, pictures, type Picture, middle, type Flight } from '../stage.ts';
import { holes, idols, mantle, orbit, orbs, pillars, twisters, type Twister } from '../fields.ts';
import { coat, slipReady } from '../bondDeeds.ts';
import { familiesOf, type Bond } from '../bonds.ts';
import { build } from '../build.ts';
import { FAMILY_TONE } from '../tones.ts';
import { fightLook } from '../../fight/fightView.ts';
import { floorAt, hand, playerBody } from '../spells.ts';
import { eye as hands } from '../eye.ts';
import { seeds } from '../runes/wild.ts';
import { bearer, inHandOf, stoneOf, theirs } from '../mirror.ts';
import { burning, charged, chilled, hanging, sizeOf, wet } from '../states.ts';
import { MOTE, RING, type Looks } from './looks.ts';

type RGB = [number, number, number];
const rgb = (hex: string): RGB => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
export const TINT = Object.fromEntries((Object.keys(LIGHT) as Tint[]).map((k) => [k, { core: rgb(LIGHT[k].core), glow: rgb(LIGHT[k].glow), deep: rgb(LIGHT[k].deep) }])) as Record<Tint, { core: RGB; glow: RGB; deep: RGB }>;
const FAMILY = Object.fromEntries(Object.entries(FAMILY_TONE).map(([f, c]) => [f, rgb(c)])) as Record<keyof typeof FAMILY_TONE, RGB>;
const SMOKE: RGB = rgb('#6d625b'), STEAM: RGB = rgb('#dfeaf0'), CLOUD: RGB = rgb('#3b4152'), ICE: RGB = rgb('#d8f4ff'), DUST: RGB = rgb('#a89a86');

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const TAU = Math.PI * 2;
/** Repeatable noise, 0 to 1. */
const _ax = new THREE.Vector3(), _to = new THREE.Vector3();
const h1 = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };

const BURNS = ['foot_L', 'hips', 'fore_R', 'shin_R', 'chest', 'arm_L', 'foot_R', 'head', 'fore_L', 'shin_L', 'arm_R'];
const MOTES = 4096, FLAMES = 480, RINGS = 48, STRIP = 5200, STARS = 8;

function instanced(count: number, names: readonly string[]) {
  const quad = new THREE.PlaneGeometry(1, 1);
  const g = new THREE.InstancedBufferGeometry();
  g.setIndex(quad.getIndex());
  g.setAttribute('position', quad.getAttribute('position'));
  g.setAttribute('uv', quad.getAttribute('uv'));
  const at = names.map((n) => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
    g.setAttribute(n, a);
    return a;
  });
  g.instanceCount = 1;
  /** `n`: how many the card holds, as it was last sent. */
  return { g, at, n: 0 };
}

export function makeFx(looks: Looks) {
  const group = new THREE.Group();
  group.name = 'powers';
  // The clock the card is told: seconds since the fx was made, so a long game keeps its precision.
  const t0 = worldNow();
  const secs = (ms: number) => (ms - t0) / 1000;
  const mats = { motes: looks.motes(), flames: looks.flames(), rings: looks.rings(), beams: looks.beams(), star: looks.star() };
  const add = (g: THREE.BufferGeometry, m: THREE.Material, order: number) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    mesh.matrixAutoUpdate = false;
    // Nothing here is a surface: no shadow, no occlusion, no ray.
    mesh.raycast = () => {};
    group.add(mesh);
    return mesh;
  };

  // ---- motes: thrown once, and the card carries them
  const motes = instanced(MOTES, ['aPos', 'aVel', 'aTint', 'aHow']);
  add(motes.g, mats.motes, 14);
  let head = 0, first = -1, wrote = 0, most = 0, ends = 0, lasts = 0; // `ends`: when the last of them dies, and `lasts` when the last of those that outlive a frame does
  /** What lasts only till the next frame is thrown anew each frame. While the clock stands none grows old, and they would pile up to a glare. */
  const FRAME_S = 0.05;
  /** The light about whoever has a bond awake throws a spark or two a frame for the whole visit. With nothing else alive they go round in this many places:
   *  else the list fills up, and the card works out four thousand sparks in every frame for the sake of two. */
  const FEW = 256;
  let stopped = false;
  const mote = (kind: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, c: RGB, size: number, life: number, gravity = 0, drag = 0, stretch = 0, wait = 0) => {
    if (stopped && life <= FRAME_S) return;
    const now = secs(worldNow());
    if (first < 0 && head >= FEW && now > lasts) { head = 0; most = FEW; }
    const i = head;
    head = (head + 1) % MOTES;
    most = Math.max(most, i + 1);
    if (first < 0) first = i;
    wrote += 1;
    const [p, v, t, h] = motes.at, from = now + wait;
    ends = Math.max(ends, from + life);
    if (life > FRAME_S) lasts = Math.max(lasts, from + life);
    p.setXYZW(i, x, y, z, from);
    v.setXYZW(i, vx, vy, vz, life);
    t.setXYZW(i, c[0], c[1], c[2], size);
    h.setXYZW(i, gravity, drag, stretch, kind);
  };
  const sendMotes = () => {
    if (!wrote) {
      // With the last one dead the next fight begins with an empty list, or the card would work out four thousand of them in every frame from here on.
      if (most && secs(worldNow()) > ends) { most = head = 0; motes.g.instanceCount = 1; }
      return;
    }
    for (const a of motes.at) {
      if (wrote < MOTES) {
        const n = Math.min(wrote, MOTES - first);
        a.addUpdateRange(first * 4, n * 4);
        if (n < wrote) a.addUpdateRange(0, (wrote - n) * 4);
      }
      a.needsUpdate = true;
    }
    motes.g.instanceCount = most;
    wrote = 0;
    first = -1;
  };
  let dark = false; // what is thrown out now has no room for its light (stage.ts Picture calm)
  /** `n` thrown out of a place, every way or about `up`. */
  const spray = (kind: number, at: Point, n: number, speed: [number, number], c: RGB | [RGB, RGB], size: [number, number], life: [number, number], o: { g?: number; drag?: number; stretch?: number; up?: number; flat?: number; r?: number; wait?: number } = {}) => {
    if (dark && kind === MOTE.glow) return;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, s = rand(speed[0], speed[1]);
      const z = o.flat !== undefined ? o.flat * (Math.random() - 0.3) : Math.random() * 2 - 1;
      const r = Math.sqrt(Math.max(0, 1 - Math.min(1, z * z)));
      const dx = Math.cos(a) * r, dz = Math.sin(a) * r, off = o.r ?? 0.15;
      const tint = Array.isArray(c[0]) ? (c as [RGB, RGB])[Math.random() < 0.5 ? 0 : 1] : (c as RGB);
      mote(kind, at.x + dx * off, at.y + z * off, at.z + dz * off, dx * s, z * s + (o.up ?? 0), dz * s, tint, rand(size[0], size[1]), rand(life[0], life[1]), o.g ?? 0, o.drag ?? 0, o.stretch ?? 0, (o.wait ?? 0) * Math.random());
    }
  };

  // ---- flames
  const flames = instanced(FLAMES, ['aAt', 'aLook', 'aTint']);
  add(flames.g, mats.flames, 13);
  let nFlames = 0;
  const flame = (x: number, y: number, z: number, w: number, h: number, heat: number, seed: number, el: Tint = 'fire', lean = 0) => {
    if (nFlames >= FLAMES || heat <= 0.01) return;
    const c = el === 'fire' ? TINT.fire.glow : TINT[el].glow;
    const deep = TINT[el].deep;
    flames.at[0].setXYZW(nFlames, x, y, z, seed);
    flames.at[1].setXYZW(nFlames, w, h, heat, lean);
    flames.at[2].setXYZW(nFlames, c[0] * 0.7 + deep[0] * 0.3, c[1] * 0.7 + deep[1] * 0.3, c[2] * 0.7 + deep[2] * 0.3, el === 'fire' ? 0 : 1);
    nFlames += 1;
  };

  // ---- rings
  const rings = instanced(RINGS, ['aAt', 'aTint', 'aHow']);
  add(rings.g, mats.rings, 11);
  let nRings = 0;
  // How the ground lies under a ring, kept for each half metre of it: flat, one five metres wide would lie half in a hill.
  const leans = new Map<number, [number, number]>();
  let ground: unknown;
  const leanAt = ({ x, y, z }: Point): [number, number] => {
    const rev = useGameStore.getState().getGroundRev?.();
    if (rev !== ground || leans.size > 200) { leans.clear(); ground = rev; }
    const key = ((Math.round(x * 2) & 0x3ff) << 20) | ((Math.round(z * 2) & 0x3ff) << 10) | (Math.round(y * 2) & 0x3ff), known = leans.get(key);
    if (known) return known;
    const here = floorAt(x, z, y + 0.6);
    // A ring in the air lies level, and so does one at the edge of a drop or a wall.
    const rise = (dx: number, dz: number) => { const h = here === null || Math.abs(here - y) > 1 ? null : floorAt(x + dx, z + dz, y + 1.2); return h === null || Math.abs(h - here!) > 1 ? null : h - here!; };
    const along = (dx: number, dz: number) => { const a = rise(dx, dz), b = rise(-dx, -dz); return a === null || b === null ? 0 : (b - a) / 2; };
    const lean: [number, number] = [along(1, 0), along(0, 1)];
    leans.set(key, lean);
    return lean;
  };
  const ring = (at: Point, r: number, u: number, c: RGB, kind: number, seed: number) => {
    if (nRings >= RINGS || u >= 1) return;
    const [nx, nz] = leanAt(at);
    rings.at[0].setXYZW(nRings, at.x, at.y + 0.09, at.z, r);
    rings.at[1].setXYZW(nRings, c[0], c[1], c[2], Math.max(0, u));
    rings.at[2].setXYZW(nRings, seed, nx, nz, kind);
    nRings += 1;
  };

  // ---- beams: strips built here, turned to the eye
  const strip = new THREE.BufferGeometry();
  const sPos = new THREE.BufferAttribute(new Float32Array(STRIP * 3), 3), sUv = new THREE.BufferAttribute(new Float32Array(STRIP * 2), 2), sTint = new THREE.BufferAttribute(new Float32Array(STRIP * 4), 4);
  const sIndex = new THREE.BufferAttribute(new Uint16Array(STRIP * 3), 1);
  strip.setAttribute('position', sPos);
  strip.setAttribute('aUv', sUv);
  strip.setAttribute('aTint', sTint);
  strip.setIndex(sIndex);
  strip.setDrawRange(0, 3);
  add(strip, mats.beams, 15);
  let nV = 0, nI = 0, stripped = false; // `stripped`: the card holds some
  const eye = new THREE.Vector3();
  const pts: number[] = [];
  /** A strip through `pts` (x y z ...), `w(u)` metres to each side, `lit(u)` bright, turned to the eye, and to each side no wider than `most` of its way from there. */
  const ribbon = (w: (u: number) => number, lit: (u: number) => number, c: RGB, most = Infinity) => {
    const n = pts.length / 3;
    if (n < 2 || nV + n * 2 > STRIP || nI + (n - 1) * 6 > STRIP * 3) return;
    let along = 0;
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1) * 3, b = Math.min(n - 1, i + 1) * 3, p = i * 3;
      const tx = pts[b] - pts[a], ty = pts[b + 1] - pts[a + 1], tz = pts[b + 2] - pts[a + 2];
      const ex = eye.x - pts[p], ey = eye.y - pts[p + 1], ez = eye.z - pts[p + 2];
      let sx = ty * ez - tz * ey, sy = tz * ex - tx * ez, sz = tx * ey - ty * ex;
      // Thinner right before the eye, or one end of it would cover the view.
      const u = i / (n - 1), off = Math.hypot(ex, ey, ez), k = Math.min(w(u) * Math.min(1, 0.12 + off * 0.24), off * most) / (Math.hypot(sx, sy, sz) || 1);
      sx *= k; sy *= k; sz *= k;
      if (i) along += Math.hypot(pts[p] - pts[p - 3], pts[p + 1] - pts[p - 2], pts[p + 2] - pts[p - 1]);
      const l = lit(u), v = nV + i * 2;
      sPos.setXYZ(v, pts[p] - sx, pts[p + 1] - sy, pts[p + 2] - sz);
      sPos.setXYZ(v + 1, pts[p] + sx, pts[p + 1] + sy, pts[p + 2] + sz);
      sUv.setXY(v, -1, along); sUv.setXY(v + 1, 1, along);
      sTint.setXYZW(v, c[0], c[1], c[2], l); sTint.setXYZW(v + 1, c[0], c[1], c[2], l);
      if (i < n - 1) { sIndex.setX(nI++, v); sIndex.setX(nI++, v + 1); sIndex.setX(nI++, v + 2); sIndex.setX(nI++, v + 2); sIndex.setX(nI++, v + 1); sIndex.setX(nI++, v + 3); }
    }
    nV += n * 2;
  };
  const THREAD = 0.026;
  /** Lightning from a to b: a path broken at many scales, with `forks` that leave it. Struck beside the eye it was a white beam across the view: a bolt is a thread from anywhere. */
  const lightning = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, w: number, lit: number, seed: number, c: RGB, forks = 2, rough = 0.13) => {
    const len = Math.hypot(bx - ax, by - ay, bz - az);
    if (len < 0.05) return;
    const n = Math.min(40, Math.max(10, Math.round(len * 5)));
    pts.length = 0;
    const amp = Math.min(1.5, len * rough);
    for (let i = 0; i <= n; i++) {
      const u = i / n, pin = Math.min(1, Math.min(u, 1 - u) * 5);
      const j = (k: number) => ((h1(seed * 91 + i * 3.7 + k * 17) - 0.5) * 1.1 + (h1(seed * 53 + Math.floor(i / 3) * 9.1 + k * 31) - 0.5) * 1.5) * amp * pin * 0.6;
      pts.push(ax + (bx - ax) * u + j(1), ay + (by - ay) * u + j(2), az + (bz - az) * u + j(3));
    }
    const path = pts.slice();
    ribbon((u) => w * (1 - u * 0.25) * Math.min(1, 0.3 + u * 9), () => lit, c, THREAD);
    for (let f = 0; f < forks; f++) {
      const i = 1 + Math.floor(h1(seed * 7 + f * 3.3) * (n - 3));
      const px = path[i * 3], py = path[i * 3 + 1], pz = path[i * 3 + 2], L = len * (0.16 + 0.2 * h1(seed + f)) + 0.3;
      let dx = (bx - ax) / len + (h1(seed * 3 + f) - 0.5) * 2.2, dy = (by - ay) / len + (h1(seed * 5 + f) - 0.6) * 1.8, dz = (bz - az) / len + (h1(seed * 9 + f) - 0.5) * 2.2;
      const d = Math.hypot(dx, dy, dz) || 1;
      dx /= d; dy /= d; dz /= d;
      pts.length = 0;
      for (let k = 0; k <= 5; k++) pts.push(px + dx * L * k / 5 + (h1(seed + f * 5 + k) - 0.5) * L * 0.2 * Math.min(1, k), py + dy * L * k / 5 + (h1(seed + f * 7 + k * 2) - 0.5) * L * 0.2 * Math.min(1, k), pz + dz * L * k / 5 + (h1(seed + f * 11 + k * 3) - 0.5) * L * 0.2 * Math.min(1, k));
      ribbon((u) => w * 0.55 * (1 - u), (u) => lit * 0.75 * (1 - u * 0.5), c, THREAD * 0.6);
    }
  };

  // ---- stars: the gathering dark
  const stars = instanced(STARS, ['aAt', 'aHow']);
  add(stars.g, mats.star, 12);
  let nStars = 0;
  const star = (x: number, y: number, z: number, r: number, k: number, seed: number) => {
    if (nStars >= STARS) return;
    // At the eye it would be a purple room, and a few metres off a black wall before whatever is coming: it fades as it fills the view.
    const near = Math.min(1, Math.max(0, (Math.hypot(x - eye.x, y - eye.y, z - eye.z) - r) / (r * 2.6)));
    stars.at[0].setXYZW(nStars, x, y, z, r);
    stars.at[1].setXYZW(nStars, k * near, seed, 0, 0);
    nStars += 1;
  };

  // ---- what each picture throws, once
  const floor = (p: Picture) => ({ x: p.x, y: p.y + 0.1, z: p.z });
  const throwOut = (p: Picture) => {
    const c = TINT[p.el], k = Math.max(0.6, p.r / 3);
    switch (p.kind) {
      case 'burst':
        if (p.el === 'fire') {
          spray(MOTE.glow, p, Math.round(10 * k), [1, 4 * k], [c.glow, c.deep], [0.8 * k, 1.5 * k], [0.22, 0.42], { drag: 4 });
          spray(MOTE.spark, p, Math.round(34 * k), [5 * k, 15 * k], [c.core, c.glow], [0.05, 0.1], [0.3, 0.75], { g: 13, drag: 1.6, stretch: 0.42, up: 2.5 });
          spray(MOTE.ember, p, Math.round(18 * k), [1, 5 * k], c.glow, [0.05, 0.11], [0.9, 2.1], { g: -1.4, drag: 1.7, up: 1 });
          spray(MOTE.puff, p, Math.round(9 * k), [0.8, 3 * k], SMOKE, [1 * k, 1.9 * k], [0.8, 1.6], { g: -1.6, drag: 2.4, r: 0.5, wait: 0.12 });
        } else if (p.el === 'dust') {
          spray(MOTE.puff, p, Math.round(12 * k), [1.5, 5 * k], c.glow, [0.8 * k, 1.6 * k], [0.5, 1.2], { drag: 3.2, flat: 0.4, r: 0.4 });
          spray(MOTE.drop, p, Math.round(16 * k), [2, 7 * k], c.deep, [0.05, 0.12], [0.4, 0.8], { g: 14, up: 4, flat: 0.6 });
        } else if (p.el === 'frost') {
          spray(MOTE.spark, p, Math.round(20 * k), [3, 11 * k], [c.core, c.glow], [0.05, 0.1], [0.25, 0.6], { g: 12, drag: 1.5, stretch: 0.3, up: 1.5 });
          spray(MOTE.flake, p, Math.round(20 * k), [1, 4.5 * k], [c.core, c.glow], [0.12, 0.26], [0.6, 1.5], { g: 1.5, drag: 2.4 });
          spray(MOTE.puff, p, Math.round(6 * k), [0.6, 2.4 * k], ICE, [0.8 * k, 1.4 * k], [0.6, 1.2], { g: 0.5, drag: 2.6, r: 0.3 });
        } else if (p.el === 'storm' || p.el === 'steel') {
          spray(MOTE.spark, p, Math.round(38 * k), [7, 21 * k], [c.core, c.glow], [0.035, 0.075], [0.12, 0.42], { g: 9, drag: 2.2, stretch: 0.5 });
          spray(MOTE.glow, p, 3, [0, 1], c.glow, [1.5 * k, 2.4 * k], [0.1, 0.18]);
        } else {
          spray(MOTE.spark, p, Math.round(26 * k), [4, 13 * k], [c.core, c.glow], [0.05, 0.1], [0.3, 0.7], { drag: 2, stretch: 0.3 });
          spray(MOTE.glow, p, Math.round(8 * k), [0.5, 3 * k], [c.glow, c.deep], [0.5 * k, 1.1 * k], [0.25, 0.5], { drag: 3 });
        }
        break;
      case 'flash': spray(MOTE.glow, p, 2, [0, 0.2], [c.core, c.glow], [p.r * 1, p.r * 1.7], [p.life / 1000, p.life / 600]); break;
      case 'steam':
        for (let i = 0; i < 34; i++) { const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * p.r; mote(MOTE.puff, p.x + Math.cos(a) * r, p.y + rand(0, 1.4), p.z + Math.sin(a) * r, Math.cos(a) * rand(0.2, 1.4), rand(0.4, 2), Math.sin(a) * rand(0.2, 1.4), p.el === 'dust' ? CLOUD : STEAM, rand(1.4, 2.8), rand(1.3, 3.4), -0.35, 0.9, 0, Math.random() * 0.5); }
        break;
      case 'shards':
        spray(MOTE.spark, p, 46, [5, 15], [ICE, c.glow], [0.06, 0.13], [0.35, 0.8], { g: 16, drag: 0.8, stretch: 0.22, up: 3 });
        spray(MOTE.flake, p, 30, [1, 6], [c.core, c.glow], [0.14, 0.3], [0.7, 1.7], { g: 2.4, drag: 2 });
        spray(MOTE.puff, p, 9, [1, 4], ICE, [1.1, 2], [0.5, 1.1], { drag: 3, r: 0.4 });
        spray(MOTE.glow, p, 2, [0, 0], c.glow, [2.2, 3.2], [0.12, 0.2]);
        break;
      case 'splash': spray(MOTE.drop, floor(p), 46, [2, 6], [c.core, c.glow], [0.06, 0.13], [0.4, 0.8], { g: 14, stretch: 0.14, up: 4, flat: 0.6 }); break;
      case 'implode': {
        for (let i = 0; i < 46; i++) { const a = Math.random() * TAU, z = Math.random() * 2 - 1, r = Math.sqrt(1 - z * z), R = p.r * rand(0.6, 1.1), life = rand(0.2, 0.36); mote(MOTE.spark, p.x + Math.cos(a) * r * R, p.y + z * R, p.z + Math.sin(a) * r * R, -Math.cos(a) * r * R / life, -z * R / life, -Math.sin(a) * r * R / life, i % 2 ? c.glow : c.core, rand(0.05, 0.1), life, 0, 0, 0.18); }
        break;
      }
      case 'arrive':
        spray(MOTE.spark, floor(p), 60, [7, 22], [c.core, c.glow], [0.04, 0.09], [0.16, 0.5], { g: 12, drag: 1.8, stretch: 0.5, flat: 0.7, up: 2 });
        spray(MOTE.puff, floor(p), 12, [2, 6], DUST, [0.8, 1.7], [0.5, 1.2], { drag: 3.4, flat: 0.25, r: 0.6 });
        break;
      case 'depart': spray(MOTE.spark, p, 24, [2, 8], [c.core, c.glow], [0.04, 0.07], [0.2, 0.5], { drag: 2, stretch: 0.4 }); break;
      case 'spike':
        spray(MOTE.puff, floor(p), 4, [1, 3], ICE, [0.7, 1.3], [0.4, 0.9], { drag: 3, flat: 0.5 });
        spray(MOTE.spark, floor(p), 9, [3, 9], [ICE, c.glow], [0.05, 0.1], [0.3, 0.6], { g: 15, stretch: 0.2, up: 4 });
        spray(MOTE.flake, floor(p), 6, [1, 3], c.core, [0.14, 0.26], [0.6, 1.2], { g: 1.5, drag: 1.6, up: 1.5 });
        break;
      case 'grow': spray(MOTE.spark, p, 8 + 5 * p.r, [3, 8], [c.core, c.glow], [0.04, 0.07], [0.15, 0.35], { drag: 2, stretch: 0.35 }); break;
      case 'motes': spray(p.el === 'frost' ? MOTE.flake : p.el === 'fire' ? MOTE.ember : p.el === 'water' ? MOTE.drop : MOTE.spark, p, Math.round(14 * p.r), [1.5, 5], [c.core, c.glow], p.el === 'frost' ? [0.12, 0.24] : [0.05, 0.1], [0.35, 1], { g: p.el === 'water' ? 11 : p.el === 'frost' ? 2 : -0.5, drag: 1.6, up: 1, stretch: p.el === 'storm' ? 0.4 : 0, r: 0.4 }); break;
    }
  };

  // ---- what is drawn every frame while it lasts
  const drawPicture = (p: Picture, now: number) => {
    const u = (now - p.at) / p.life, c = TINT[p.el];
    if (p.kind === 'ring') ring(p, p.r, u, c.glow, p.el === 'fire' ? RING.burn : p.el === 'storm' ? RING.crackle : p.el === 'void' ? RING.pull : p.el === 'frost' ? RING.frost : RING.wave, p.seed);
    else if (p.kind === 'bolt') {
      // One stroke that stands and fades: struck anew every few frames, it was twenty flashes a second.
      const lit = (u < 0.35 ? 1 : ((1 - u) / 0.65) ** 1.3) * (p.calm === 'dark' ? 0.4 : 1);
      lightning(p.x, p.y, p.z, p.tx!, p.ty!, p.tz!, 0.2 * p.r * (1 - u * 0.5), lit, p.seed, c.glow, p.r > 0.8 ? 3 : 1, 0.1);
      if (p.r > 1.6) lightning(p.x, p.y - 0.3, p.z, p.tx!, p.ty! - 0.2, p.tz!, 0.12 * p.r, lit * 0.7, p.seed + 0.41, c.glow, 3, 0.16);
    } else if (p.kind === 'arrive') {
      ring(p, p.r * 1.35, u, c.glow, RING.crackle, p.seed);
      // Lightning runs out over the ground.
      const run = Math.min(1, u * 3.2), lit = p.calm === 'dark' ? 0.4 : 1;
      for (let i = 0; i < 7; i++) {
        const a = (i + h1(p.seed + i)) / 7 * TAU, r = p.r * (0.7 + 0.5 * h1(p.seed * 3 + i)) * run;
        lightning(p.x, p.y + 0.12, p.z, p.x + Math.cos(a) * r, p.y + 0.14, p.z + Math.sin(a) * r, 0.17 * (1 - u), (1 - u) * 1.1 * lit, p.seed + i * 1.7, c.glow, 1, 0.1);
      }
    } else if (p.kind === 'implode') star(p.x, p.y, p.z, p.r * (1 - u) * 0.8, 1 - u * 0.3, p.seed);
    else if (p.kind === 'crescent') crescent(p, p.tx!, p.tz!, p.r, 1 - u, c.glow, p.ty ?? 0);
  };

  /**
   * A crescent of light flying (dx, dz): a hard bright edge, and what it leaves behind. It bows ahead and out of its own
   * plane, so it reads as a crescent from behind the blade as well as from the side. `tilt` is the blade's: 0 lies flat.
   */
  const crescent = (at: Point, dx: number, dz: number, r: number, lit: number, glow: RGB, tilt: number) => {
    const d = Math.hypot(dx, dz) || 1, fx = dx / d, fz = dz / d, n = 20, ct = Math.cos(tilt), st = Math.sin(tilt);
    // Its length along (sx, sy, sz), its bow along (bx, by, bz).
    const sx = -fz * ct, sy = st, sz = fx * ct, bx = fz * st, by = ct, bz = -fx * st;
    for (const [k, off] of [[1, 0], [0.55, 0.5]]) {
      if (nV + (n + 1) * 2 > STRIP) return;
      const base = nV;
      for (let i = 0; i <= n; i++) {
        const u = i / n, a = (u - 0.5) * 2.7, taper = Math.sin(u * Math.PI) ** 0.8;
        const s = Math.sin(a) * r * (1 - off * 0.12), o = (Math.cos(a) - 0.6) * r, deep = (0.3 + 0.3 * r) * taper;
        const px = at.x + sx * s + bx * o * 0.5 + fx * (o * 0.9 - off), py = at.y + sy * s + by * o * 0.5, pz = at.z + sz * s + bz * o * 0.5 + fz * (o * 0.9 - off);
        sPos.setXYZ(base + i * 2, px, py, pz);
        sPos.setXYZ(base + i * 2 + 1, px - (bx * 0.75 + fx * 0.7) * deep, py - by * 0.75 * deep, pz - (bz * 0.75 + fz * 0.7) * deep);
        sUv.setXY(base + i * 2, 0, s); sUv.setXY(base + i * 2 + 1, 1, s);
        const l = lit * k * (0.25 + 0.75 * taper);
        sTint.setXYZW(base + i * 2, glow[0], glow[1], glow[2], l); sTint.setXYZW(base + i * 2 + 1, glow[0], glow[1], glow[2], l);
        if (i < n) for (const j of [0, 1, 2, 2, 1, 3]) sIndex.setX(nI++, base + i * 2 + j);
      }
      nV += (n + 1) * 2;
    }
  };

  // What sheds motes does it at a rate a second, whatever the frame.
  const chance = (perSecond: number, dt: number) => Math.random() < perSecond * dt;

  /** Where the joints that a body burns from stand off its own place, metres: a two-legged one's by name, of any other ten here and there. */
  interface Limbs { joints: THREE.Object3D[]; off: Float32Array; next: number }
  const limbs = new WeakMap<THREE.Object3D, Limbs>(), _at = new THREE.Vector3();
  const limbsOf = (root: THREE.Object3D, at: THREE.Vector3, now: number) => {
    let l = limbs.get(root);
    if (!l) {
      let joints = BURNS.map((k) => root.getObjectByName(k)).filter((o) => !!o);
      if (joints.length < 8) { const all: THREE.Object3D[] = []; root.traverse((o) => { if ((o as THREE.Bone).isBone) all.push(o); }); joints = all.filter((_, i) => i % Math.ceil(all.length / 10) === 0); }
      limbs.set(root, l = { joints, off: new Float32Array(joints.length * 3), next: 0 });
    }
    // A joint's place is worked out up its whole chain (render/flatBones.ts), so twenty times a second is enough.
    if (now >= l.next || now < l.next - 100) {
      l.next = now + 50;
      l.joints.forEach((j, i) => { j.getWorldPosition(_at); l.off[i * 3] = _at.x - at.x; l.off[i * 3 + 1] = _at.y - at.y; l.off[i * 3 + 2] = _at.z - at.z; });
    }
    return l.off;
  };

  const drawBody = (e: Mob, now: number, dt: number) => {
    const at = e.position, r = bodyRadius(e), h = heightOf(e), y = at.y - 0.5, size = sizeOf(e);
    const t = now / 1000, cold = chilled(e, now);
    if (burning(e, now) && e.type !== 'emberhusk') {
      // A tongue from every limb of it, wherever that is now: it is a body on fire and not a fire, and one that is thrown burns as it flies.
      // On the side one sees they are small and clear of it.
      const heat = Math.min(1, ((e.burnUntil ?? now) - now) / 700), root = drawnBody(e)?.root, on = root ? limbsOf(root, at, now) : null, n = on?.length ? on.length / 3 : 8 + 2 * size;
      const lx = eye.x - at.x, lz = eye.z - at.z, ln = Math.hypot(lx, lz) || 1;
      for (let i = 0; i < n; i++) {
        const s = h1(e.id * 3 + i), near = i % 3 === 0, a = (i / n) * TAU + e.id * 1.7, off = near ? r * 0.8 : 0;
        const x = at.x + (on ? on[i * 3] : Math.cos(a) * r * 0.6), z = at.z + (on ? on[i * 3 + 2] : Math.sin(a) * r * 0.6), up = on ? at.y + on[i * 3 + 1] : y + h * (i % 2 ? 0.36 : 0.06);
        flame(x + (lx / ln) * off, up - h * 0.06, z + (lz / ln) * off, Math.min(r, h * 0.5) * (0.7 + 0.5 * s), h * (0.3 + 0.22 * s) * (near ? 0.7 : 1), heat * (0.75 + 0.25 * s), s + e.id * 0.13);
      }
      if (chance(16 + 8 * size, dt)) mote(MOTE.ember, at.x + rand(-r, r), y + rand(0.2, h), at.z + rand(-r, r), rand(-0.5, 0.5), rand(1, 2.6), rand(-0.5, 0.5), TINT.fire.glow, rand(0.05, 0.1), rand(0.7, 1.6), -0.8, 0.5);
      if (chance(7, dt)) mote(MOTE.puff, at.x + rand(-r, r) * 0.5, y + h * 0.95, at.z + rand(-r, r) * 0.5, rand(-0.3, 0.3), rand(0.9, 1.6), rand(-0.3, 0.3), SMOKE, rand(0.7, 1.2) * (0.6 + r), rand(0.9, 1.7), -0.5, 0.4);
    }
    if (charged(e, now)) {
      // Arcs that crawl over it, each swelling and dying in its own turn, so that a charged crowd shimmers and does not blink.
      const c = TINT.storm, n = 2 + size;
      for (let i = 0; i < n; i++) {
        const turn = t * 2 + i / n + e.id * 0.37, tick = Math.floor(turn) + e.id * 7.3, lit = Math.sin((turn - Math.floor(turn)) * Math.PI);
        const a = h1(tick + i) * TAU, b = a + (h1(tick * 1.3 + i) - 0.5) * 3, ya = y + h * h1(tick * 2 + i), yb = y + h * h1(tick * 3 + i * 2), R = r * (1.12 + 0.1 * size);
        lightning(at.x + Math.cos(a) * R, ya, at.z + Math.sin(a) * R, at.x + Math.cos(b) * R, yb, at.z + Math.sin(b) * R, 0.05 + 0.022 * size, 1.2 * lit, tick + i * 5.1, c.glow, size > 1 ? 1 : 0, 0.24);
      }
      if (chance(9 * size, dt)) mote(MOTE.spark, at.x + rand(-r, r), y + rand(0.2, h), at.z + rand(-r, r), rand(-3, 3), rand(-1, 4), rand(-3, 3), c.core, rand(0.03, 0.05), rand(0.12, 0.3), 9, 1, 0.5);
      if (chance(3, dt)) mote(MOTE.glow, at.x, y + h * 0.55, at.z, 0, 0, 0, c.glow, (r + h) * 0.5, 0.6);
    }
    if (wet(e, now) && chance(9, dt)) mote(MOTE.drop, at.x + rand(-r, r), y + rand(0.3, h), at.z + rand(-r, r), 0, -0.3, 0, TINT.water.core, rand(0.035, 0.06), 0.55, 9, 0, 0.16);
    if (cold > 0.15 && chance(14 * cold, dt)) mote(MOTE.flake, at.x + rand(-r, r), y + rand(0.2, h), at.z + rand(-r, r), rand(-0.3, 0.3), rand(-0.6, 0.1), rand(-0.3, 0.3), TINT.frost.core, rand(0.1, 0.2), rand(0.6, 1.2), 0.3, 0.6);
    if (hanging(e, now) && !e.thrownUp) {
      if (chance(26, dt)) { const a = Math.random() * TAU, R = r * rand(1, 1.7); mote(MOTE.spark, at.x + Math.cos(a) * R, y - rand(0, 1.4), at.z + Math.sin(a) * R, -Math.sin(a) * 1.4, rand(1, 3), Math.cos(a) * 1.4, TINT.void.glow, rand(0.04, 0.08), rand(0.4, 0.9), 0, 0.6, 0.3); }
      if (chance(3, dt)) mote(MOTE.glow, at.x, y + h * 0.5, at.z, 0, 0, 0, TINT.void.deep, (r + h) * 1.1, 0.45);
    }
  };

  const stream: { x: number; y: number; z: number; vx: number; vy: number; vz: number; at: number; life: number; seed: number; r: number; slow: number; left: number }[] = [];
  let toStream = 0;

  /** A beast of the element at a gallop: its back in one stroke from tail to head, four legs under it, and what flies off it. */
  const runner = (f: Flight, now: number, dt: number) => {
    const c = TINT[f.el], v = Math.hypot(f.vx, f.vz) || 1, dx = f.vx / v, dz = f.vz / v, t = (now - f.born) * 0.02 + h1(f.born + f.x) * 6, lit = Math.min(1, (now - f.born) / 90, (f.life - now + f.born) / 200);
    const bob = Math.sin(t) * 0.16, pitch = Math.cos(t) * 0.22, at = (along: number, up: number, side = 0): [number, number, number] => [f.x + dx * along - dz * side, f.y + up + bob + along * pitch * 0.4, f.z + dz * along + dx * side];
    pts.length = 0;
    for (const [a, u] of [[-1.25, 0.55], [-0.9, 0.32], [-0.45, 0.36], [0, 0.3], [0.45, 0.42], [0.75, 0.68], [1.02, 0.78], [1.32, 0.6]] as const) pts.push(...at(a, u));
    ribbon((u) => (u < 0.15 ? 0.05 + u : u < 0.6 ? 0.24 : u < 0.86 ? 0.2 : 0.17 * (1 - u) * 6 + 0.03) * f.size, () => 1.15 * lit, c.glow);
    for (let i = 0; i < 4; i++) {
      const fore = i < 2 ? 1 : -1, side = i % 2 ? 0.17 : -0.17, k = Math.sin(t + (i < 2 ? 0 : 2.3) + (i % 2) * 0.6);
      pts.length = 0;
      pts.push(...at(0.5 * fore, 0.22, side), ...at(0.5 * fore + 0.22 * k, -0.12, side), ...at(0.5 * fore + 0.62 * k, -0.42 + Math.max(0, k) * 0.14, side));
      ribbon((u) => 0.1 * (1 - u * 0.75), () => 0.95 * lit, c.glow);
    }
    const [hx, hy, hz] = at(1.12, 0.74);
    mote(MOTE.glow, hx, hy, hz, 0, 0, 0, c.core, 0.16, 0.04);
    for (let n = dt * 55; n > 0; n -= 1) if (n >= 1 || Math.random() < n) { const [x, y, z] = at(rand(-1.2, 1), rand(0.1, 0.7)); mote(f.el === 'frost' ? MOTE.flake : f.el === 'fire' ? MOTE.ember : MOTE.spark, x, y, z, rand(-1, 1), rand(0.4, 2.4), rand(-1, 1), Math.random() < 0.4 ? c.core : c.glow, f.el === 'frost' ? rand(0.1, 0.2) : rand(0.05, 0.1), rand(0.25, 0.7), 1, 1.2, 0.3); }
    if (f.el === 'fire' && chance(30, dt)) { const [x, y, z] = at(rand(-1, 0.8), 0.5); mote(MOTE.glow, x, y, z, 0, 1.4, 0, c.glow, rand(0.4, 0.7), rand(0.2, 0.4), 0, 1); }
    if (f.el === 'storm') { // somewhere else each frame, and always there: a light that came and went would strobe
      const a = at(rand(-1, 1), 0.4), b = at(rand(-1.4, 1.2), rand(-0.4, 1)); lightning(...a, ...b, 0.05, 0.45 * lit, Math.random(), c.glow, 0, 0.25); }
  };
  /** A small one of an element, for what circles and what is worn. */
  const bead = (el: Tint, x: number, y: number, z: number, k: number, now: number, dt: number, seed: number) => {
    const c = TINT[el];
    if (el === 'void') { star(x, y, z, 0.42 * k, 1, seed); return; }
    if (el === 'fire') flame(x, y - 0.3 * k, z, 0.62 * k, 0.75 * k, 1, seed);
    else { mote(MOTE.glow, x, y, z, 0, 0, 0, c.glow, 0.46 * k, 0.05); mote(el === 'frost' ? MOTE.flake : MOTE.glow, x, y, z, 0, 0, 0, c.core, 0.22 * k, 0.05); }
    if (el === 'storm') lightning(x + rand(-0.3, 0.3) * k, y + rand(-0.3, 0.3) * k, z + rand(-0.3, 0.3) * k, x + rand(-0.3, 0.3) * k, y + rand(-0.3, 0.3) * k, z + rand(-0.3, 0.3) * k, 0.03, 0.55, seed + now, c.glow, 0, 0.3);
    if (chance(12, dt)) mote(el === 'frost' ? MOTE.flake : el === 'fire' ? MOTE.ember : MOTE.spark, x, y, z, rand(-0.6, 0.6), rand(-0.2, 0.9), rand(-0.6, 0.6), c.core, 0.07, rand(0.3, 0.6), 0.5, 1);
  };
  /** A whirlwind: two strands wound up a funnel, turning, and what it has picked up going round in it. */
  const funnel = (w: Twister, now: number, dt: number) => {
    const c = TINT[w.el], on = Math.min(1, (now - w.from) / 350, (w.until - now) / 400), high = 4.2 * on;
    for (let s = 0; s < 4; s++) {
      pts.length = 0;
      for (let i = 0; i <= 26; i++) { const u = i / 26, a = now * -0.011 + s * TAU / 4 + u * 9, r = (0.28 + 1.35 * u ** 1.4) * (1 + 0.08 * Math.sin(now * 0.02 + i)), sway = Math.sin(now * 0.003 + u * 2.4 + w.seed * 9) * 0.35 * u; pts.push(w.x + Math.cos(a) * r + sway, w.y + 0.05 + u * high, w.z + Math.sin(a) * r); }
      ribbon((u) => 0.1 + 0.3 * u, (u) => on * (w.el === 'fire' ? 0.2 : 0.36) * (1 - 0.55 * u), s % 2 ? c.deep : c.glow);
    }
    ring({ x: w.x, y: w.y + 0.03, z: w.z }, 1.7 * on, 0.25 + ((now / 600 + w.seed) % 1) * 0.7, c.glow, w.el === 'fire' ? RING.burn : w.el === 'storm' ? RING.crackle : w.el === 'void' ? RING.pull : RING.frost, w.seed);
    if (w.el === 'fire') for (let i = 0; i < 14; i++) { const u = (i + 0.5) / 14, a = now * -0.011 + i * 2.1, r = 0.22 + 1.2 * u ** 1.3; flame(w.x + Math.cos(a) * r, w.y + u * high * 0.9 - 0.35, w.z + Math.sin(a) * r, (0.7 + 0.9 * u) * on, (1 + 0.6 * u) * on, on * (1 - 0.35 * u), h1(w.seed + i)); }
    for (let n = dt * 70 * on; n > 0; n -= 1) if (n >= 1 || Math.random() < n) { const u = Math.random(), a = Math.random() * TAU, r = 0.4 + 1.5 * u; mote(w.el === 'frost' ? MOTE.flake : w.el === 'fire' ? MOTE.ember : MOTE.spark, w.x + Math.cos(a) * r, w.y + u * high, w.z + Math.sin(a) * r, Math.sin(a) * 7 + w.vx, rand(1.5, 4), -Math.cos(a) * 7 + w.vz, Math.random() < 0.4 ? c.core : c.glow, w.el === 'frost' ? rand(0.12, 0.24) : rand(0.05, 0.1), rand(0.25, 0.5), 0, 1.5, 0.25); }
    if (chance(26 * on, dt)) mote(MOTE.puff, w.x + rand(-0.8, 0.8), w.y + rand(0.2, 2.4), w.z + rand(-0.8, 0.8), rand(-1, 1), rand(0.6, 1.8), rand(-1, 1), DUST, rand(0.7, 1.3), rand(0.4, 0.8), -0.5, 1.4);
  };
  /** The bonds awake in a player: for each, two threads of light in the colours of its families that go round them, one behind the other. `k`: how far they are
   *  seen from outside; through their own eyes there is nothing of it before them. */
  const threads = (b: Point, bonds: readonly Bond[], k: number, now: number, ready: boolean) => {
    if (k < 0.05) return;
    bonds.forEach((bond, i) => familiesOf(bond).forEach((f, j) => {
      const at = now * (0.0021 + i * 0.0004) * (i % 2 ? -1 : 1) + j * Math.PI + i * 1.3, R = 0.62 + i * 0.09, y = b.y - 0.35 + i * 0.34;
      pts.length = 0;
      for (let s = 0; s <= 9; s++) { const a = at - (i % 2 ? -1 : 1) * s * 0.15; pts.push(b.x + Math.cos(a) * R, y + Math.sin(a * 2 + i) * 0.16, b.z + Math.sin(a) * R); }
      const lit = bond === 'steel-many' && !ready ? 0.25 : 0.9;
      ribbon((u) => 0.035 * (1 - u) + 0.004, (u) => k * lit * (1 - u), FAMILY[f]);
      mote(MOTE.glow, pts[0], pts[1], pts[2], 0, 0, 0, FAMILY[f], 0.11 * k, 0.04);
    }));
  };
  /** What they have caught of an element clings to them as they run. */
  const alightCoat = (b: Point, el: Tint, k: number, now: number, dt: number) => {
    const c = TINT[el];
    if (el === 'fire') for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + now * 0.002, r = 0.34; flame(b.x + Math.cos(a) * r, b.y - 0.95 + (i % 3) * 0.42, b.z + Math.sin(a) * r, 0.6 * k, 0.75 * k, 0.85 * k, h1(i)); }
    else mote(MOTE.glow, b.x, b.y - 0.1, b.z, 0, 0, 0, c.glow, 1.1 * k, 0.05);
    for (let n = dt * 55 * k; n > 0; n -= 1) if (n >= 1 || Math.random() < n) { const a = Math.random() * TAU; mote(el === 'frost' ? MOTE.flake : el === 'fire' ? MOTE.ember : MOTE.spark, b.x + Math.cos(a) * 0.45, b.y + rand(-0.9, 0.8), b.z + Math.sin(a) * 0.45, Math.cos(a), rand(0.4, 2), Math.sin(a), Math.random() < 0.4 ? c.core : c.glow, el === 'frost' ? rand(0.1, 0.2) : rand(0.05, 0.1), rand(0.35, 0.9), -0.3, 1); }
    if (el === 'storm' && chance(16, dt)) { const a = Math.random() * TAU, q = a + rand(1, 2.4); lightning(b.x + Math.cos(a) * 0.5, b.y + rand(-0.8, 0.7), b.z + Math.sin(a) * 0.5, b.x + Math.cos(q) * 0.5, b.y + rand(-0.8, 0.7), b.z + Math.sin(q) * 0.5, 0.05, 0.8 * k, Math.random(), c.glow, 0, 0.24); }
  };
  /** What a rune leaves standing. */
  const standing = (now: number, dt: number) => {
    for (const p of pillars) {
      const c = TINT[p.el], on = Math.min(1, (now - p.from) / 160, (p.until - now) / 400), u = ((now - p.from) / 1300 + p.seed) % 1;
      ring({ x: p.x, y: p.y + 0.03, z: p.z }, 3.4 * on, 0.2 + u * 0.75, c.glow, p.el === 'fire' ? RING.burn : p.el === 'storm' ? RING.crackle : p.el === 'void' ? RING.pull : p.el === 'frost' ? RING.frost : RING.wave, p.seed);
      if (p.el === 'fire') for (let i = 0; i < 6; i++) flame(p.x + rand(-0.06, 0.06), p.y - 0.15 + i * 0.42 * on, p.z + rand(-0.06, 0.06), (1.3 - i * 0.13) * on, 1.35 * on, on, h1(p.seed + i));
      else if (p.el === 'storm') for (let i = 0; i < 2; i++) lightning(p.x + 0.2 * (i - 0.5), p.y + 0.05, p.z, p.x, p.y + 3.4 * on, p.z + 0.3 * (i - 0.5), 0.11, 1.1 * on * Math.sin((now / 700 + i / 2) % 1 * Math.PI) ** 0.5, p.seed + i + Math.floor(now / 700 + i / 2), c.glow, 3, 0.16);
      else if (p.el === 'void') star(p.x, p.y + 1.5, p.z, 1.1 * on, 1, p.seed);
      if (p.el !== 'steel' && chance(26 * on, dt)) { const a = Math.random() * TAU, r = rand(0.2, 0.9); mote(p.el === 'frost' ? MOTE.flake : p.el === 'fire' ? MOTE.ember : MOTE.spark, p.x + Math.cos(a) * r, p.y + rand(0, 2.2), p.z + Math.sin(a) * r, -Math.sin(a) * 1.2, rand(0.8, 2.2), Math.cos(a) * 1.2, Math.random() < 0.5 ? c.core : c.glow, rand(0.07, 0.16), rand(0.4, 1), -0.4, 0.6); }
    }
    for (const h of holes) {
      const on = Math.min(1, (now - h.from) / 200, (h.until - now) / 160 + 0.4);
      star(h.x, h.y, h.z, (0.9 + h.r * 0.12) * on * (1 + 0.05 * Math.sin(now / 90)), 1, h.seed);
      for (let n = dt * 46; n > 0; n -= 1) if (n >= 1 || Math.random() < n) { const a = Math.random() * TAU, R = h.r * rand(0.4, 1), life = rand(0.35, 0.65), y = rand(-0.9, 1.2); mote(MOTE.spark, h.x + Math.cos(a) * R, h.y + y, h.z + Math.sin(a) * R, -Math.cos(a) * R / life - Math.sin(a) * 4, -y / life, -Math.sin(a) * R / life + Math.cos(a) * 4, Math.random() < 0.35 ? TINT.void.core : TINT.void.glow, rand(0.04, 0.09), life, 0, 0, 0.24); }
      if (chance(3, dt)) ring({ x: h.x, y: h.y - 0.88, z: h.z }, h.r * 0.8, rand(0.3, 0.7), TINT.void.glow, RING.pull, h.seed);
    }
    for (const o of orbs) if (!o.rock) bead(o.el, o.x, o.y, o.z, 1, now, dt, h1(o.since));
    for (const d of idols) {
      const on = Math.min(1, (now - d.from) / 300, (d.until - now) / 400);
      bead(d.el, d.x, d.y + 1.95 * on + Math.sin(now * 0.003) * 0.06, d.z, 1.35 * on, now, dt, h1(d.from));
      ring({ x: d.x, y: d.y + 0.03, z: d.z }, 1.7, ((now - d.from) / 1600) % 1, TINT[d.el].glow, RING.wave, h1(d.from));
    }
    const cloak = (b: Point, el: Tint) => {
      const c = TINT[el], R = 1.5;
      for (let i = 0; i < 3; i++) { const a = now * 0.0045 + i * TAU / 3; bead(el, b.x + Math.cos(a) * R, b.y - 0.35 + 0.35 * Math.sin(now * 0.003 + i), b.z + Math.sin(a) * R, 0.7, now, dt, i / 3); }
      if (chance(4, dt)) ring({ x: b.x, y: b.y - 0.87, z: b.z }, 2.6, rand(0.2, 0.6), c.glow, el === 'fire' ? RING.burn : el === 'frost' ? RING.frost : el === 'storm' ? RING.crackle : RING.pull, Math.random());
    };
    const b = playerBody()?.translation();
    if (b && mantle.el) cloak(b, mantle.el);
    for (const w of twisters) funnel(w, now, dt);
    if (b && build.bonds.length) threads(b, build.bonds, fightLook.out, now, slipReady());
    if (b && coat.el) alightCoat(b, coat.el, 0.35 + 0.65 * fightLook.out, now, dt);
    for (const [e, l] of seeds) l.forEach((sd, i) => { const a = i * 2.4 + 0.5, k = 0.8 + 0.2 * Math.sin(now * 0.012 + i); mote(MOTE.glow, e.position.x + Math.cos(a) * 0.34, e.position.y + 0.25 + i * 0.28, e.position.z + Math.sin(a) * 0.34, 0, 0, 0, TINT[sd.el].glow, 0.34 * k, 0.05); mote(MOTE.glow, e.position.x + Math.cos(a) * 0.34, e.position.y + 0.25 + i * 0.28, e.position.z + Math.sin(a) * 0.34, 0, 0, 0, TINT[sd.el].core, 0.14 * k, 0.05); });
    // The hand's hold: strands of dark light that leave the palm as one, part, and close about what it has. Few points and an even width were bent wire.
    const holds = (from: Point, to: Point) => {
      for (let i = 0; i < 4; i++) {
        pts.length = 0;
        for (let k = 0; k <= 26; k++) { const u = k / 26, w = Math.sin(u * Math.PI) * (0.22 + 0.07 * i) + 0.55 * Math.max(0, u - 0.72) * 2, a = now * (0.0032 + 0.0007 * i) + i * TAU / 4 + u * (3.4 + i) + 0.35 * Math.sin(u * 9 - now * 0.006 + i); pts.push(from.x + (to.x - from.x) * u + Math.cos(a) * w, from.y + (to.y - from.y) * u + Math.sin(a) * w, from.z + (to.z - from.z) * u + Math.sin(a + 0.8) * w); }
        ribbon((u) => 0.05 + 0.15 * Math.sin(u * Math.PI), (u) => -(0.35 + 0.9 * Math.max(0, Math.sin(u * 8 - now * 0.012 + i * 2.1)) ** 2) * Math.min(1, (1 - u) * 6), i % 2 ? TINT.void.glow : TINT.void.deep);
        ribbon((u) => 0.05 * (1 - 0.5 * u), (u) => 0.16 * (1 - u) + 0.1, TINT.void.glow, 0.014);
      }
      if (chance(30, dt)) { const a = Math.random() * TAU, R = 0.9; mote(MOTE.spark, to.x + Math.cos(a) * R, to.y + rand(-0.7, 0.7), to.z + Math.sin(a) * R, -Math.sin(a) * 3, rand(-0.5, 1), Math.cos(a) * 3, TINT.void.glow, rand(0.05, 0.1), rand(0.3, 0.6), 0, 0.4); }
    };
    const e = hand.mob ?? hand.wants, to = e ? middle(e, heightOf(e)) : hand.rock;
    if (to) holds(hands.hand, to);
    for (const [id, w] of theirs) {
      const at = bearer(id);
      if (!at) continue;
      w.orbs.forEach((o, i) => { const q = orbit(at.body, i, w.orbs.length, o.since, now); if (!o.rock) bead(o.el, q.x, q.y, q.z, 1, now, dt, h1(o.since)); });
      if (w.mantle && now < w.mantle.until) cloak(at.body, w.mantle.el);
      if (w.bonds.length) threads(at.body, w.bonds, 1, now, true);
      if (w.coat) alightCoat(at.body, w.coat, 1, now, dt);
      const m = inHandOf(w);
      if (m) holds(at.hand, middle(m, heightOf(m))); else if (w.held?.rock) holds(at.hand, stoneOf(at));
    }
  };

  return {
    group, mote, ring, lightning,
    /** Fire out of the hand, a little more of it each frame. */
    pour(from: THREE.Vector3, dir: THREE.Vector3, dt: number, k = 1, lands = Infinity) {
      const huge = k > 1;
      toStream += dt * (huge ? 110 : 58);
      const now = worldNow(), sp = huge ? 0.1 : 0.12;
      for (; toStream >= 1; toStream -= 1) {
        const s = huge ? rand(27, 34) : rand(15, 21);
        if (stream.length > 210) stream.shift();
        stream.push({ x: from.x + dir.x * 0.3, y: from.y, z: from.z + dir.z * 0.3, vx: (dir.x + rand(-sp, sp)) * s, vy: (dir.y + rand(-sp, sp) * 0.7) * s, vz: (dir.z + rand(-sp, sp)) * s, at: now, life: huge ? rand(900, 1250) : rand(380, 560), seed: Math.random(), r: rand(0.8, 1.25) * k, slow: huge ? 0.55 : 1.1, left: lands });
        if (Math.random() < 0.7) mote(MOTE.ember, from.x + dir.x, from.y + dir.y, from.z + dir.z, dir.x * s * rand(0.5, 1) + rand(-2, 2), dir.y * s * 0.8 + rand(-1, 2.5), dir.z * s * rand(0.5, 1) + rand(-2, 2), TINT.fire.glow, rand(0.05, 0.1) * (huge ? 1.8 : 1), rand(0.4, 1.1), -1, 1.4);
        if (Math.random() < 0.55) mote(MOTE.glow, from.x + dir.x * 0.4, from.y + dir.y * 0.4, from.z + dir.z * 0.4, dir.x * s * 0.8, dir.y * s * 0.8, dir.z * s * 0.8, TINT.fire.deep, rand(0.7, 1.1) * k, rand(0.3, 0.45), 0, 1.2);
        // White-hot down the middle of it, so that it reads from behind the one who breathes.
        if (huge && Math.random() < 0.5) mote(MOTE.glow, from.x + dir.x * 0.5, from.y + dir.y * 0.5, from.z + dir.z * 0.5, dir.x * s, dir.y * s, dir.z * s, TINT.fire.core, rand(0.9, 1.5), Math.min(lands / s, 0.6), 0, 0.3, 0.05);
        if (!huge && Math.random() < 0.22) mote(MOTE.puff, from.x + dir.x * 6, from.y + dir.y * 6 + 0.5, from.z + dir.z * 6, dir.x * 3, 1.4, dir.z * 3, SMOKE, rand(1.4, 2.2), rand(0.7, 1.3), -1, 1.5);
      }
    },
    /** A huge blade of light going round `at` from one side to the other, `u` of the way, and the air it has burnt behind it. */
    sweep(at: Point, dir: THREE.Vector3, side: 1 | -1, u: number, lit: number, reach: number, el: Tint, glow: RGB, core: RGB, dt: number) {
      const half = 1.75, aNow = (u * 2 - 1) * half, n = 22, back = Math.min(1.9, (u * 2) * half);
      const spot = (a: number, r: number, y: number): [number, number, number] => {
        const s = Math.sin(a) * side, c = Math.cos(a);
        return [at.x + (dir.x * c + dir.z * s) * r, at.y + y - a * side * 0.12, at.z + (dir.z * c - dir.x * s) * r];
      };
      // What it leaves: three bands of torn light, the outermost the brightest.
      for (const [r0, r1, k] of [[reach, reach * 0.66, 1.7], [reach * 0.84, reach * 0.42, 1], [reach * 0.56, reach * 0.2, 0.5]]) {
        if (nV + (n + 1) * 2 > STRIP) return;
        const base = nV;
        for (let i = 0; i <= n; i++) {
          const v = i / n, a = aNow - back * v, l = lit * k * (1 - v) ** 1.6 * (0.45 + 0.55 * h1(i * 1.7 + r0 * 9));
          const p = spot(a, r0, 0.1 + 0.3 * (1 - v)), q = spot(a, r1, -0.2); // leaning, or from behind the hero it is seen on its edge
          sPos.setXYZ(base + i * 2, ...p); sPos.setXYZ(base + i * 2 + 1, ...q);
          sUv.setXY(base + i * 2, 0.1, v * 6); sUv.setXY(base + i * 2 + 1, 1, v * 6);
          sTint.setXYZW(base + i * 2, glow[0], glow[1], glow[2], l); sTint.setXYZW(base + i * 2 + 1, glow[0], glow[1], glow[2], l);
          if (i < n) for (const j of [0, 1, 2, 2, 1, 3]) sIndex.setX(nI++, base + i * 2 + j);
        }
        nV += (n + 1) * 2;
      }
      // The blade itself: steel made of light, a hand's breadth of guard, a fuller down its middle and a point. It is one flat sheet with its face to the eye, and not a beam: a beam this
      // long and this near the eye was a white road across the view.
      const N = 20, hilt = 0.75, a0 = spot(aNow, hilt, 0.05), a1 = spot(aNow, reach, 0.05);
      _ax.set(a1[0] - a0[0], a1[1] - a0[1], a1[2] - a0[2]).normalize();
      const { x: tx, y: ty, z: tz } = _to.set(eye.x - (a0[0] + a1[0]) / 2, eye.y - (a0[1] + a1[1]) / 2, eye.z - (a0[2] + a1[2]) / 2).cross(_ax).normalize();
      const wide = (v: number) => (v < 0.05 ? 0.04 : v < 0.065 ? 0.42 : (0.2 + 0.1 * v) * Math.min(1, (1 - v) * 3.4) ** 0.9);
      for (const h of [-1, 1]) {
        if (nV + (N + 1) * 2 > STRIP) return;
        const base = nV;
        for (let i = 0; i <= N; i++) {
          const v = i < 6 ? [0, 0.045, 0.051, 0.062, 0.067, 0.13][i] : 0.13 + 0.87 * (i - 5) / (N - 5), r = hilt + (reach - hilt) * v, m = spot(aNow, r, 0.05), w = wide(v) * h;
          const near = Math.min(1, Math.max(0.06, (Math.hypot(eye.x - m[0], eye.y - m[1], eye.z - m[2]) - 0.8) / 3));
          sPos.setXYZ(base + i * 2, m[0] + tx * w, m[1] + ty * w, m[2] + tz * w); sPos.setXYZ(base + i * 2 + 1, ...m);
          sUv.setXY(base + i * 2, 0.1, v * 5); sUv.setXY(base + i * 2 + 1, 0.56, v * 5);
          sTint.setXYZW(base + i * 2, glow[0], glow[1], glow[2], 1.15 * lit * near); sTint.setXYZW(base + i * 2 + 1, core[0], core[1], core[2], 0.9 * lit * near);
          if (i < N) for (const j of [0, 1, 2, 2, 1, 3]) sIndex.setX(nI++, base + i * 2 + j);
        }
        nV += (N + 1) * 2;
      }
      pts.length = 0;
      for (let i = 0; i <= 12; i++) pts.push(...spot(aNow, hilt + (reach - hilt) * 0.86 * i / 12, 0.05));
      ribbon((v) => 0.05 * (1 - 0.6 * v), () => 0.9 * lit, glow, 0.012);
      if (el === 'storm') { const p = spot(aNow, 1, 0), q = spot(aNow, reach, 0); lightning(p[0], p[1], p[2], q[0], q[1], q[2], 0.16, lit, 0.37, glow, 3, 0.09); }
      for (let k = dt * 260 * lit; k > 0; k -= 1) if (k >= 1 || Math.random() < k) {
        const r = reach * (0.35 + 0.65 * Math.random()), p = spot(aNow, r, rand(-0.2, 0.3)), q = spot(aNow + 0.1, r, 0);
        mote(el === 'fire' ? MOTE.ember : el === 'frost' ? MOTE.flake : MOTE.spark, p[0], p[1], p[2], (q[0] - p[0]) * 9, rand(-1, 3), (q[2] - p[2]) * 9, Math.random() < 0.4 ? core : glow, el === 'frost' ? rand(0.12, 0.26) : rand(0.05, 0.1), rand(0.25, 0.8), el === 'fire' ? -1 : 6, 1.6, 0.35);
      }
    },
    /** One frame: `bodies` are those near enough to see. */
    step(camera: THREE.Camera, dt: number, bodies: Iterable<Mob>) {
      const now = worldNow();
      stopped = dt <= 0;
      camera.getWorldPosition(eye);
      nFlames = nRings = nV = nI = nStars = 0;
      for (const p of fresh) { dark = p.calm === 'dark'; throwOut(p); }
      dark = false;
      fresh.length = 0;
      for (let i = pictures.length - 1; i >= 0; i--) {
        if (now - pictures[i].at >= pictures[i].life) { pictures.splice(i, 1); continue; }
        drawPicture(pictures[i], now);
      }
      for (const f of flights) {
        if (f.theirs !== undefined && !f.shown) continue;
        const c = TINT[f.el], v = Math.hypot(f.vx, f.vy, f.vz) || 1;
        if (f.kind === 'ball') {
          const k = f.size;
          if (f.el === 'fire') {
            flame(f.x, f.y - 0.42 * k, f.z, 1.05 * k, 1.05 * k, 1, h1(f.born));
            flame(f.x - f.vx / v * 0.4, f.y - 0.36 * k, f.z - f.vz / v * 0.4, 0.8 * k, 0.95 * k, 0.9, h1(f.born + 3));
          } else bead(f.el, f.x, f.y, f.z, 1.2 * k, now, dt, h1(f.born));
          for (let n = dt * 90; n > 0; n -= 1) if (n >= 1 || Math.random() < n) {
            const b = Math.random() * dt;
            mote(MOTE.glow, f.x - f.vx * b, f.y - f.vy * b, f.z - f.vz * b, f.vx * 0.12 + rand(-1, 1), f.vy * 0.1 + rand(-0.6, 1.4), f.vz * 0.12 + rand(-1, 1), Math.random() < 0.5 ? c.glow : c.deep, rand(0.35, 0.62) * k, rand(0.16, 0.38), 0, 2);
            if (Math.random() < 0.5) mote(f.el === 'fire' ? MOTE.ember : MOTE.spark, f.x - f.vx * b, f.y - f.vy * b, f.z - f.vz * b, rand(-2, 2), rand(-1, 3), rand(-2, 2), c.glow, rand(0.05, 0.09), rand(0.4, 1), 2, 1.4);
          }
          mote(MOTE.glow, f.x, f.y, f.z, 0, 0, 0, c.core, 0.62 * k, 0.05);
        } else if (f.kind === 'spear') {
          pts.length = 0;
          for (let i = 0; i <= 6; i++) { const b = (i / 6 - 0.12) * 0.075; pts.push(f.x - f.vx * b, f.y - f.vy * b, f.z - f.vz * b); }
          ribbon((u) => (u < 0.12 ? 0.02 + u * 1.6 : 0.21 * (1 - u) + 0.03) * f.size, (u) => 1.15 * (1 - u * 0.8), c.glow);
          for (let n = dt * 70; n > 0; n -= 1) if (n >= 1 || Math.random() < n) { const b = Math.random() * dt, ice = f.el === 'frost'; mote(ice ? MOTE.flake : MOTE.spark, f.x - f.vx * b, f.y - f.vy * b, f.z - f.vz * b, rand(-1, 1), rand(-1, 1), rand(-1, 1), c.core, ice ? rand(0.12, 0.24) : rand(0.04, 0.08), rand(0.35, 0.9), 1.4, 1); }
        } else if (f.kind === 'star') {
          const u = (now - f.born) / f.life, k = Math.min(1, u * 6) * (1 + 0.08 * Math.sin(now / 60));
          star(f.x, f.y, f.z, 1.15 * k * f.size, 1, h1(f.born));
          for (let n = dt * 60; n > 0; n -= 1) if (n >= 1 || Math.random() < n) { const a = Math.random() * TAU, R = f.r * rand(0.35, 0.8), life = rand(0.35, 0.6), z = rand(-0.8, 1.2); mote(MOTE.spark, f.x + Math.cos(a) * R, f.y + z, f.z + Math.sin(a) * R, -Math.cos(a) * R / life + f.vx - Math.sin(a) * 3, -z / life + f.vy, -Math.sin(a) * R / life + f.vz + Math.cos(a) * 3, Math.random() < 0.4 ? c.core : c.glow, rand(0.04, 0.08), life, 0, 0, 0.22); }
        } else if (f.kind === 'rock') {
          for (let n = dt * 40; n > 0; n -= 1) if (n >= 1 || Math.random() < n) mote(MOTE.puff, f.x + rand(-0.3, 0.3), f.y + rand(-0.3, 0.3), f.z + rand(-0.3, 0.3), f.vx * 0.1, 0.4, f.vz * 0.1, TINT.dust.glow, rand(0.3, 0.7), rand(0.3, 0.7), 0.4, 1);
        } else if (f.kind === 'seed') {
          mote(MOTE.glow, f.x, f.y, f.z, 0, 0, 0, c.glow, 0.42, 0.05);
          mote(MOTE.glow, f.x, f.y, f.z, 0, 0, 0, c.core, 0.2, 0.05);
          pts.length = 0;
          for (let i = 0; i <= 4; i++) pts.push(f.x - f.vx * i * 0.012, f.y - f.vy * i * 0.012, f.z - f.vz * i * 0.012);
          ribbon((u) => 0.12 * (1 - u), (u) => 0.9 * (1 - u), c.glow);
        } else if (f.kind === 'beast') runner(f, now, dt);
        else if (f.kind === 'wheel') {
          // Two crescents back to back, turning faster than the eye: a wheel.
          const a = now * 0.021, lit = 1.15;
          crescent(f, Math.cos(a), Math.sin(a), f.r * 0.95, lit, c.glow, 0.12);
          crescent(f, -Math.cos(a), -Math.sin(a), f.r * 0.95, lit, c.glow, -0.12);
          mote(MOTE.glow, f.x, f.y, f.z, 0, 0, 0, c.core, 0.7, 0.04);
          for (let n = dt * 110; n > 0; n -= 1) if (n >= 1 || Math.random() < n) { const q = Math.random() * TAU; mote(f.el === 'frost' ? MOTE.flake : f.el === 'fire' ? MOTE.ember : MOTE.spark, f.x + Math.cos(q) * f.r, f.y, f.z + Math.sin(q) * f.r, -Math.sin(q) * 9, rand(-0.6, 1.6), Math.cos(q) * 9, Math.random() < 0.5 ? c.core : c.glow, f.el === 'frost' ? rand(0.12, 0.2) : rand(0.05, 0.09), rand(0.15, 0.4), 3, 2, 0.3); }
        }
        else {
          const u = (now - f.born) / f.life, lit = Math.min(1, (1 - u) * 2.5);
          crescent(f, f.vx, f.vz, f.r * (0.8 + u * 0.35), lit * 1.25, c.glow, f.tilt ?? 0.3);
          for (let n = dt * 80; n > 0; n -= 1) if (n >= 1 || Math.random() < n) { const s = rand(-1, 1) * f.r; mote(f.el === 'frost' ? MOTE.flake : MOTE.spark, f.x - f.vz / v * s, f.y + rand(-0.1, 0.1), f.z + f.vx / v * s, f.vx * 0.2, rand(-1, 2), f.vz * 0.2, Math.random() < 0.5 ? c.core : c.glow, f.el === 'frost' ? rand(0.1, 0.2) : rand(0.04, 0.07), rand(0.15, 0.4), 5, 1.4, 0.35); }
          if (f.el === 'storm' && Math.random() < 0.6) { const s = (Math.random() - 0.5) * 2 * f.r; lightning(f.x - f.vz / v * s, f.y, f.z + f.vx / v * s, f.x - f.vz / v * s * 1.2 + rand(-1, 1), f.y + rand(-1, 0.4), f.z + f.vx / v * s * 1.2 + rand(-1, 1), 0.06, 0.8, Math.random(), c.glow, 0, 0.2); }
        }
      }
      for (let i = stream.length - 1; i >= 0; i--) {
        const s = stream[i], u = (now - s.at) / s.life;
        if (u >= 1) { stream.splice(i, 1); continue; }
        const slow = Math.exp(-s.slow * dt);
        s.vx *= slow; s.vz *= slow; s.vy = s.vy * slow + 5 * dt;
        s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
        s.left -= Math.hypot(s.vx, s.vy, s.vz) * dt;
        if (s.left < 0) {
          // It has met the ground: it rolls on along it, and out to every side.
          const a = s.seed * TAU * 7, out = 3 + 6 * h1(s.seed * 51);
          s.vx = s.vx * 0.3 + Math.cos(a) * out; s.vz = s.vz * 0.3 + Math.sin(a) * out; s.vy = 0.4;
          s.y += 0.5; s.left = Infinity; s.slow = 2.2; s.at = now - s.life * 0.35; s.life *= 1.25;
        }
        const w = (0.35 + 1.7 * u) * s.r;
        flame(s.x, s.y - w * 0.5, s.z, w, w * 1.25, Math.min(1, u * 8) * (1 - u * u), s.seed);
      }
      for (const p of patches) {
        const age = (now - p.from) / 1000, left = (p.until - now) / 900, on = Math.min(1, age * 4, left);
        if (p.el === 'fire') {
          const n = Math.min(9, Math.round(2.6 * p.r * p.r) + 2);
          for (let i = 0; i < n; i++) {
            const a = i * 2.39996 + p.seed * 9, R = p.r * Math.sqrt((i + 0.4) / n) * 0.9, s = h1(p.seed * 7 + i);
            flame(p.x + Math.cos(a) * R, p.y - 0.05, p.z + Math.sin(a) * R, (0.7 + s * 0.6) * (0.4 + 0.6 * on), (0.7 + 0.75 * s) * on * (1.15 - R / p.r * 0.4), on, s + p.seed);
          }
          if (chance(9 * on, dt)) mote(MOTE.ember, p.x + rand(-p.r, p.r) * 0.7, p.y + 0.3, p.z + rand(-p.r, p.r) * 0.7, rand(-0.4, 0.4), rand(1, 2.4), rand(-0.4, 0.4), TINT.fire.glow, rand(0.05, 0.09), rand(0.7, 1.6), -0.6, 0.4);
          if (chance(4 * on, dt)) mote(MOTE.puff, p.x + rand(-p.r, p.r) * 0.5, p.y + 0.9, p.z + rand(-p.r, p.r) * 0.5, 0, rand(0.8, 1.5), 0, SMOKE, rand(0.9, 1.5), rand(1, 1.9), -0.4, 0.3);
        } else {
          const u = (age * 0.55 + p.seed) % 1;
          ring(p, p.r * 1.25, 0.25 + u * 0.7, TINT[p.el].glow, p.el === 'frost' ? RING.frost : p.el === 'storm' ? RING.crackle : RING.pull, p.seed + Math.floor(age * 0.55 + p.seed));
          if (p.el === 'frost' && chance(10 * on, dt)) mote(MOTE.flake, p.x + rand(-p.r, p.r), p.y + 0.1, p.z + rand(-p.r, p.r), 0, rand(0.2, 0.7), 0, TINT.frost.core, rand(0.1, 0.2), rand(0.7, 1.4), 0.1, 0.4);
          if (p.el === 'storm' && chance(8 * on, dt)) { const a = Math.random() * TAU; show2(p, a); }
        }
      }
      standing(now, dt);
      for (const e of bodies) drawBody(e, now, dt);
    },
    /** After everything of a frame is written, held spells included. */
    send() {
      const now = worldNow();
      for (const m of Object.values(mats)) m.uTime.value = secs(now);
      sendMotes();
      const put = (o: ReturnType<typeof instanced>, n: number) => {
        // One of nothing is always drawn, so its shader is ready before the first spell; and sent once.
        if (!n && !o.n) return;
        o.n = n;
        o.g.instanceCount = Math.max(1, n);
        if (!n) for (const a of o.at) a.setXYZW(0, 0, 0, 0, 0);
        for (const a of o.at) { a.clearUpdateRanges(); a.addUpdateRange(0, Math.max(1, n) * 4); a.needsUpdate = true; }
      };
      put(flames, nFlames);
      put(rings, nRings);
      put(stars, nStars);
      if (!nI && !stripped) return;
      stripped = nI > 0;
      if (!nI) { for (let i = 0; i < 3; i++) { sPos.setXYZ(i, 0, 0, 0); sIndex.setX(i, i); } nV = nI = 3; }
      strip.setDrawRange(0, nI);
      { sPos.addUpdateRange(0, nV * 3); sUv.addUpdateRange(0, nV * 2); sTint.addUpdateRange(0, nV * 4); sIndex.addUpdateRange(0, nI); for (const a of [sPos, sUv, sTint, sIndex]) a.needsUpdate = true; }
    },
    dispose() { for (const m of Object.values(mats)) m.dispose(); for (const m of group.children) (m as THREE.Mesh).geometry.dispose(); },
  };

  function show2(p: Point & { r: number }, a: number) {
    lightning(p.x, p.y + 0.1, p.z, p.x + Math.cos(a) * p.r, p.y + 0.1, p.z + Math.sin(a) * p.r, 0.1, 0.9, Math.random(), TINT.storm.glow, 1, 0.14);
  }
}
export type Fx = ReturnType<typeof makeFx>;
