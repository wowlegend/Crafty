// rag.ts: a body with nobody in it. At the killing blow it leaves its move and falls as weights on rods, with the speed it had and the push
// of the blow, over whatever ground is there. Fourteen points, so a crowd of them costs less than one skinned mesh's bones.
import * as THREE from 'three';
import type { Rig } from './rig.ts';
import type { Vec3 } from './types.ts';

export const POINTS = ['hips', 'chest', 'head', 'arm_L', 'fore_L', 'hand_L', 'arm_R', 'fore_R', 'hand_R', 'thigh_L', 'shin_L', 'foot_L', 'thigh_R', 'shin_R', 'foot_R', 'crown', 'tip_L', 'tip_R', 'toe_L', 'toe_R'] as const;
type Point = (typeof POINTS)[number];
const I = Object.fromEntries(POINTS.map((n, i) => [n, i])) as Record<Point, number>;
const R: Partial<Record<Point, number>> = { hips: 0.13, chest: 0.15, head: 0.13, crown: 0.13, arm_L: 0.09, arm_R: 0.09, thigh_L: 0.1, thigh_R: 0.1 };
const RODS: [Point, Point, number][] = [
  ['hips', 'chest', 1], ['chest', 'head', 1], ['head', 'crown', 1], ['chest', 'crown', 0.35], ['chest', 'arm_L', 1], ['chest', 'arm_R', 1], ['arm_L', 'arm_R', 1], ['hips', 'arm_L', 0.9], ['hips', 'arm_R', 0.9],
  ['head', 'arm_L', 0.7], ['head', 'arm_R', 0.7], ['hips', 'thigh_L', 1], ['hips', 'thigh_R', 1], ['thigh_L', 'thigh_R', 1], ['chest', 'thigh_L', 0.6], ['chest', 'thigh_R', 0.6],
  ['arm_L', 'fore_L', 1], ['fore_L', 'hand_L', 1], ['hand_L', 'tip_L', 1], ['arm_R', 'fore_R', 1], ['fore_R', 'hand_R', 1], ['hand_R', 'tip_R', 1],
  ['thigh_L', 'shin_L', 1], ['shin_L', 'foot_L', 1], ['foot_L', 'toe_L', 1], ['shin_L', 'toe_L', 0.5], ['thigh_R', 'shin_R', 1], ['shin_R', 'foot_R', 1], ['foot_R', 'toe_R', 1], ['shin_R', 'toe_R', 0.5],
];
// Never nearer than this share of straight: no joint folds shut.
const LEAST: [Point, Point, Point, number][] = [
  ['arm_L', 'fore_L', 'hand_L', 0.55], ['arm_R', 'fore_R', 'hand_R', 0.55], ['thigh_L', 'shin_L', 'foot_L', 0.6], ['thigh_R', 'shin_R', 'foot_R', 0.6],
  ['chest', 'arm_L', 'fore_L', 0.6], ['chest', 'arm_R', 'fore_R', 0.6], ['hips', 'thigh_L', 'shin_L', 0.75], ['hips', 'thigh_R', 'shin_R', 0.75], ['fore_L', 'hand_L', 'tip_L', 0.8], ['fore_R', 'hand_R', 'tip_R', 0.8],
];
const G = 15, H = 1 / 240;

/** What a falling body tells: it met the ground this hard, here. */
export type Thud = (speed: number, at: Vec3) => void;

export class Rag {
  readonly p: THREE.Vector3[];
  private was: THREE.Vector3[];
  private rods: { a: number; b: number; d: number; k: number }[];
  private least: { a: number; b: number; d: number }[];
  private bank = 0;
  private loud = 0;
  /** Seconds since it fell, and since it lay still. */
  age = 0; still = 0;

  /** From where `rig` has the body now and `before` had it `dt` seconds ago, both world. */
  constructor(now: THREE.Vector3[], before: THREE.Vector3[], dt: number) {
    this.p = now.map((v) => v.clone());
    // Its own speed at the blow, but none of a held frame's jolt.
    this.was = now.map((v, i) => v.clone().sub(v.clone().sub(before[i]).clampLength(0, 5 * dt).multiplyScalar(H / dt)));
    const d = (a: Point, b: Point) => now[I[a]].distanceTo(now[I[b]]);
    this.rods = RODS.map(([a, b, k]) => ({ a: I[a], b: I[b], d: d(a, b), k }));
    this.least = LEAST.map(([a, m, b, s]) => ({ a: I[a], b: I[b], d: (d(a, m) + d(m, b)) * s }));
  }

  /** A blow of `speed` metres a second along `dir` at `at`: it takes the part it met the most, and the rest after it. */
  push(dir: Vec3, at: Vec3, speed: number, lift = 0) {
    // A light blow leaves the feet where they are and the rest goes over them; a great one takes them along.
    const low = 0.45 + 0.45 * Math.min(1, Math.max(0, (speed - 5) / 4));
    for (let i = 0; i < this.p.length; i++) {
      const far = Math.hypot(this.p[i].x - at.x, this.p[i].y - at.y, this.p[i].z - at.z);
      const legs = i >= 9 && i <= 14 || i >= 18 ? low : 1;
      const v = speed * (0.42 + 0.9 * Math.exp(-far * 3.2)) * legs * H;
      this.was[i].x -= dir.x * v; this.was[i].y -= (Math.max(-0.2, dir.y) * v * 0.6 + lift * legs * H); this.was[i].z -= dir.z * v;
    }
  }

  step(dt: number, floorAt: (x: number, z: number) => number, thud?: Thud) {
    this.bank = Math.min(this.bank + dt, 0.05);
    this.age += dt; this.loud -= dt;
    let moved = 0;
    while (this.bank >= H) {
      this.bank -= H;
      const n = this.p.length;
      for (let i = 0; i < n; i++) {
        const p = this.p[i], w = this.was[i];
        const vx = (p.x - w.x) * 0.9985, vy = (p.y - w.y) * 0.9985, vz = (p.z - w.z) * 0.9985;
        w.copy(p);
        p.x += vx; p.y += vy - G * H * H; p.z += vz;
        moved += Math.abs(vx) + Math.abs(vy) + Math.abs(vz);
      }
      for (let round = 0; round < 5; round++) {
        for (const { a, b, d, k } of this.rods) this.pull(a, b, d, k * 0.5);
        for (const { a, b, d } of this.least) if (this.p[a].distanceToSquared(this.p[b]) < d * d) this.pull(a, b, d, 0.25);
      }
      for (let i = 0; i < n; i++) {
        const p = this.p[i], w = this.was[i], r = R[POINTS[i]] ?? 0.055, f = floorAt(p.x, p.z) + r;
        if (p.y >= f) continue;
        const vy = (p.y - w.y) / H;
        if (vy < -2.2 && this.loud <= 0 && (i < 3 || i === I.crown)) { this.loud = 0.22; thud?.(-vy, p); }
        p.y = f;
        // It slides a little, and hardly bounces.
        w.y = p.y + vy * H * 0.12;
        w.x += (p.x - w.x) * 0.24; w.z += (p.z - w.z) * 0.24;
      }
    }
    this.still = moved < 0.012 ? this.still + dt : 0;
  }

  private pull(a: number, b: number, d: number, k: number) {
    const p = this.p[a], q = this.p[b];
    const x = q.x - p.x, y = q.y - p.y, z = q.z - p.z, l = Math.sqrt(x * x + y * y + z * z) || 1e-6, s = ((l - d) / l) * k;
    p.x += x * s; p.y += y * s; p.z += z * s;
    q.x -= x * s; q.y -= y * s; q.z -= z * s;
  }
}

const _v = new THREE.Vector3();
/** Where `rig` has every point of a rag, through `world` (the body's own space to the world). */
export function pointsOf(rig: Rig, world: THREE.Matrix4): THREE.Vector3[] {
  return POINTS.map((n) => {
    if (n === 'crown') _v.set(0, 0.34, 0.04).applyQuaternion(delta(rig, 'head')).add(rig.placeOf('head'));
    else if (n === 'tip_L' || n === 'tip_R') { const s = n.slice(-1); _v.subVectors(rig.placeOf(`hand_${s}`), rig.placeOf(`fore_${s}`)).setLength(0.16).add(rig.placeOf(`hand_${s}`)); }
    else if (n === 'toe_L' || n === 'toe_R') _v.set(0, -0.06, 0.16).applyQuaternion(delta(rig, `foot_${n.slice(-1)}`)).add(rig.placeOf(`foot_${n.slice(-1)}`));
    else _v.copy(rig.placeOf(n));
    return _v.clone().applyMatrix4(world);
  });
}
/** The same from the bones themselves, whatever posed them: world. */
export function pointsOfBones(root: THREE.Object3D): THREE.Vector3[] {
  root.updateWorldMatrix(true, true);
  const at = (n: string, x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z).applyMatrix4(root.getObjectByName(n)!.matrixWorld);
  return POINTS.map((n) => {
    const s = n.slice(-1);
    if (n === 'crown') return at('head', 0, 0.34, 0.04);
    if (n === 'tip_L' || n === 'tip_R') { const h = at(`hand_${s}`); return h.clone().sub(at(`fore_${s}`)).setLength(0.16).add(h); }
    if (n === 'toe_L' || n === 'toe_R') return at(`foot_${s}`, 0, -0.06, 0.16);
    return at(n);
  });
}
/** How a killing blow throws the body: away from whoever struck, bent the way the edge went; a great blow lifts it off its feet. */
export function throwOf(dir: Vec3, away: Vec3, force: number) {
  const w = force > 3 ? 0.8 : 0.62, x = dir.x * (1 - w) + away.x * w, z = dir.z * (1 - w) + away.z * w, n = Math.hypot(x, z) || 1;
  return { dir: { x: x / n, y: Math.max(-0.3, dir.y) * (1 - w), z: z / n }, speed: force > 3 ? 3.5 + force * 1.7 : 4.2 + force * 1.3, lift: force > 3 ? 3.3 : 1.5 };
}
const _d = new THREE.Quaternion();
const delta = (rig: Rig, name: string) => _d.copy(rig.turnOf(name)).multiply(rig.restOf(name).q.clone().invert());
export const indexOf = (n: Point) => I[n];
