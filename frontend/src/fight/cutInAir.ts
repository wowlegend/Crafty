// cutInAir.ts: what a great blow leaves in the air. The way its edge went stands there a moment, seen all at once, and tears along its length; and one
// that was held for sends a cut of its own on ahead of the blade, which opens as it goes and shears the grass under it.
import * as THREE from 'three';
import { edgeAt } from './contact.ts';
import { readOne } from './track.ts';
import type { Style } from '../game/weapons.ts';
import type { Move } from './types.ts';
import type { RGB } from './gather.ts';
import type { Stage } from './charge.ts';

const MOST = 5, N = 56;
/** Across it, from its inner side to its rim: where each line runs, how bright it is, and how late it tears. */
const LINES: readonly (readonly [at: number, bright: number, holds: number])[] = [
  [0, 0, 0], [0.16, 0.12, 0.1], [0.3, 0.34, 0.3], [0.37, 0.06, 0.15], [0.5, 0.5, 0.5], [0.57, 0.1, 0.25], [0.7, 0.75, 0.75], [0.77, 0.2, 0.45], [0.87, 1, 1], [0.95, 1.4, 1.1], [1, 0, 1],
];
const L = LINES.length;
/** How long the way of a blow stands there, s, by the stage it was held to, and how far it opens. */
const STANDS = [0, 0.18, 0.24, 0.3] as const, OPENS = 0.08;
/** What flies on, by the stage: how far, m, for how long, s, how wide it is as it leaves the blade, m from its middle to its rim, and how many times that in the end. */
export const FLIGHT = { 2: { far: 2.6, lasts: 0.34, wide: 1.25, opens: 1.45 }, 3: { far: 5.2, lasts: 0.52, wide: 1.5, opens: 1.8 } } as const;
/** Which kinds of weapon send one, and how big beside a sword's. */
export const SENDS: Readonly<Partial<Record<Style, number>>> = { sword: 1, great: 1.25, knives: 0.85 };
/** Its plane leans up ahead by this much, radians: level, whoever stands behind it would see it edge on, and it would be a line. */
const LEANS = 0.62, SPAN = 2.6;
/** It lies flatter than the cut that sent it, or half of it would be behind whoever struck and in the ground. */
const FLATTER = 0.6;

interface Cut {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; age: number; stands: number; opens: number; hot: number; torn: Float32Array; glow: RGB; core: RGB;
  x: number; y: number; z: number; way: { x: number; z: number }; far: number; gone: number; wide: number;
}
/** One that flies, this frame: from where to where along its way, how high whoever sent it stood, and how wide it is now. */
export type Shears = (from: { x: number; z: number }, to: { x: number; z: number }, soles: number, way: { x: number; z: number }, wide: number) => void;
type Place = { x: number; y: number; z: number; yaw: number };
const _e = [0, 0, 0, 0, 0, 0], HERE = { x: 0, y: 0, z: 0, yaw: 0 }, _p = new THREE.Vector3(), MIDDLE = 1.1;

export class CutsInAir {
  private readonly all: Cut[];
  private next = 0;
  private readonly R: () => number;
  constructor(random: () => number) {
    this.R = random;
    const index: number[] = [];
    for (let i = 0; i < N - 1; i++) for (let k = 0; k < L - 1; k++) { const p = i * L + k; index.push(p, p + L, p + 1, p + 1, p + L, p + L + 1); }
    this.all = Array.from({ length: MOST }, () => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * L * 3), 3));
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * L * 4), 4));
      g.setIndex(index);
      const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false }));
      mesh.visible = mesh.frustumCulled = false; mesh.renderOrder = 10;
      return { mesh, age: 9, stands: 0, opens: 1, hot: 1, torn: new Float32Array(N * L), glow: [1, 1, 1], core: [1, 1, 1], x: 0, y: 0, z: 0, way: { x: 0, z: 1 }, far: 0, gone: 0, wide: 0 };
    });
  }
  get meshes() { return this.all.map((c) => c.mesh); }
  /** The next one, about the middle of whoever stands at `at`; `u` along it from 0, where it began, what of it is torn first. */
  private take(at: Place, glow: RGB, core: RGB, early: (u: number) => number): Cut {
    const c = this.all[this.next], { R } = this;
    this.next = (this.next + 1) % MOST;
    // It goes in runs along a line, the outer lines last.
    for (let i = 0; i < N; i++) for (let j = 0; j < L; j++) c.torn[i * L + j] = (i % 6 ? c.torn[(i - 1) * L + j] : R() * 0.42 + LINES[j][2] * 0.28 + early(i / (N - 1)) * 0.36);
    const s = Math.sin(at.yaw), k = Math.cos(at.yaw);
    Object.assign(c, { age: 0, glow, core, x: at.x, y: at.y + MIDDLE, z: at.z, far: 0, gone: 0, wide: 0 });
    c.way.x = s; c.way.z = k;
    c.mesh.geometry.setDrawRange(0, Infinity);
    (c.mesh.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    return c;
  }

  /** `m` has just cut, made by one who stands at `at`: `space` where their body is drawn, when that is not where they stand. */
  leave(m: Move, stage: Stage, at: Place, space: THREE.Matrix4 | null, glow: RGB, core: RGB) {
    const c = this.take(at, glow, core, (u) => u), pos = c.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const from = m.live[0][0] - 10, to = m.live[m.live.length - 1][1] + 25, here = readOne(m.step, to), s = Math.sin(at.yaw), k = Math.cos(at.yaw);
    for (let i = 0; i < N; i++) {
      const u = i / (N - 1), ms = from + (to - from) * u, back = readOne(m.step, ms) - here, ends = Math.sin(Math.min(1, u * 1.04) * Math.PI) ** 0.55;
      edgeAt(m.path, m.edge, ms, HERE, _e);
      for (let j = 0; j < L; j++) {
        const v = 1 - (1 - LINES[j][0]) * (0.16 + 0.5 * ends); // it comes to a point at either end
        _p.set(_e[0] + (_e[3] - _e[0]) * v, _e[1] + (_e[4] - _e[1]) * v, _e[2] + (_e[5] - _e[2]) * v + back);
        if (space) _p.applyMatrix4(space); else _p.set(at.x + _p.x * k + _p.z * s, at.y + _p.y, at.z - _p.x * s + _p.z * k);
        pos.setXYZ(i * L + j, _p.x - at.x, _p.y - at.y - MIDDLE, _p.z - at.z);
      }
    }
    c.stands = STANDS[stage]; c.opens = 1 + OPENS * stage; c.hot = 0.75;
  }

  /** One flies on from whoever stands at `at`: `lean` as the cut that sent it (contact.ts slantOf), `big` times the size of a sword's. */
  send(stage: 2 | 3, at: Place, lean: number, big: number, glow: RGB, core: RGB) {
    const c = this.take(at, glow, core, (u) => Math.abs(u * 2 - 1)), pos = c.mesh.geometry.getAttribute('position') as THREE.BufferAttribute, { far, lasts, wide, opens } = FLIGHT[stage];
    const s = Math.sin(at.yaw), k = Math.cos(at.yaw), cl = Math.cos(lean * FLATTER), sl = Math.sin(lean * FLATTER), up = Math.sin(LEANS), on = Math.cos(LEANS);
    for (let i = 0; i < N; i++) {
      const u = i / (N - 1), a = (u - 0.5) * SPAN, ends = Math.cos((u - 0.5) * Math.PI) ** 0.8;
      for (let j = 0; j < L; j++) {
        const r = wide * big * (1 - (1 - LINES[j][0]) * 0.42 * ends), x = Math.sin(a) * r * 1.12, y = (Math.cos(a) * r - wide * big * 0.62) * up, z = Math.cos(a) * r * on - 0.35;
        const left = x * cl + y * sl, high = y * cl - x * sl;
        pos.setXYZ(i * L + j, left * k + z * s, high, -left * s + z * k);
      }
    }
    c.stands = lasts; c.opens = opens; c.hot = 1; c.far = far; c.wide = wide * big;
  }

  /** `bright`: how much of a flash the player wants, 0 to 1. */
  step(dt: number, bright: number, shears: Shears) {
    for (const c of this.all) {
      const { mesh } = c, t = c.age / c.stands;
      mesh.visible = t < 1;
      if (!mesh.visible) continue;
      const col = mesh.geometry.getAttribute('color') as THREE.BufferAttribute, ease = 1 - (1 - t) ** 2, open = 1 + (c.opens - 1) * ease, gone = c.far * (1 - (1 - t) ** 1.9);
      if (gone > c.gone) shears({ x: c.x + c.way.x * c.gone, z: c.z + c.way.z * c.gone }, { x: c.x + c.way.x * gone, z: c.z + c.way.z * gone }, c.y - MIDDLE, c.way, c.wide * open);
      c.gone = gone;
      mesh.position.set(c.x + c.way.x * gone, c.y, c.z + c.way.z * gone); mesh.scale.setScalar(open);
      const hot = Math.max(0, 1 - t * 2.4) * c.hot, alpha = (0.55 + 0.45 * bright) * (c.far ? 1 : 0.85);
      for (let i = 0; i < N; i++) for (let j = 0; j < L; j++) {
        const q = (i * L + j) * 4, line = LINES[j][1], left = Math.min(1, Math.max(0, (c.torn[i * L + j] - t * 1.1 + 0.12) * 6)), a = line * left * alpha, w = Math.min(1, 0.06 + 0.42 * hot + 0.42 * line * line * (1 - t));
        for (let n = 0; n < 3; n++) col.array[q + n] = (c.glow[n] * (1 - w) + c.core[n] * w) * (1.2 + 1.9 * hot * line * bright);
        col.array[q + 3] = Math.min(1, a);
      }
      col.needsUpdate = true;
      c.age += dt;
    }
  }
}
