// recorded.ts: fighters whose moves were performed (motion/). The clip poses the body; where its hand and what it holds go in that clip is
// what the blow hits, so what is seen and what lands are one thing. Over the clip lie the give of a struck body and the look of its eyes.
import * as THREE from 'three';
import { BodyMotion } from '../motion/body.ts';
import type { Clip, Motion } from '../motion/pack.ts';
import { Bend, bonesOf, type Bones } from './bend.ts';
import type { Stand } from './contact.ts';
import type { BlowShape, Move, Path, Tell, Track, Vec3 } from './types.ts';

/** What the eye follows on a body: which bone holds the weapon and which way it points there. */
export interface Grip { bone: string; shaft: readonly number[] }

/** What the game says of a clip that the recording cannot: what it does to whom it meets. */
export interface Shape {
  /** The clip, where it goes by another name. */
  clip?: string;
  blow?: BlowShape;
  edge?: readonly [number, number];
  /** Another hand than the usual one. */
  grip?: Grip;
  turn?: number;
  tell?: Tell;
  safe?: readonly [number, number];
  floor?: number;
  live?: Move['live'];
  next?: number;
  out?: number;
  aside?: Track;
  /** A loop is held this long, ms. */
  hold?: number;
}

const NONE: BlowShape = { damage: 0, force: 1, poise: 0, kind: 'blunt' };
const STILL: Track = [[0, 0]];
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Quaternion(), _r = new THREE.Quaternion();

/** Poses `root` as `clip` has it at frame `i`, nothing laid over it. */
function pose(root: THREE.Object3D, motion: Motion, clip: Clip, i: number) {
  const J = motion.joints.length;
  motion.joints.forEach((n, j) => { root.getObjectByName(n)?.quaternion.fromArray(clip.turns, (i * J + j) * 4); });
  root.getObjectByName('hips')?.position.fromArray(clip.place, i * 3);
}

/** Where the grip is and the way what it holds points, all through `clip`, in the space of `body`: it stands as the game stands it. */
function pathOf(body: THREE.Object3D, root: THREE.Object3D, motion: Motion, clip: Clip, grip: Grip): Path {
  const bone = root.getObjectByName(grip.bone), out: [number, number, number, number, number, number, number][] = [];
  if (!bone) return [[0, 0, 1, 0, 0, 0, 1]];
  for (let i = 0; i < clip.frames; i++) {
    pose(root, motion, clip, i);
    body.updateMatrixWorld(true);
    _m.copy(body.matrixWorld).invert().multiply(bone.matrixWorld);
    _p.setFromMatrixPosition(_m);
    _d.fromArray(grip.shaft as number[]).transformDirection(_m);
    out.push([(i / clip.fps) * 1000, _p.x, _p.y, _p.z, _d.x, _d.y, _d.z]);
  }
  return out;
}

/**
 * The moves of a body from its recording. `shapes` names the clips that are wanted; `kind` is what their ids begin with. `root` holds the
 * skeleton inside `body`, the object that the game moves about.
 */
export function movesOf<K extends string>(kind: string, shapes: Readonly<Record<K, Shape>>, body: THREE.Object3D, root: THREE.Object3D, motion: Motion, grip: Grip): Record<K, Move> {
  const out = {} as Record<K, Move>;
  for (const name of Object.keys(shapes) as K[]) {
    const clip = motion.clips.get(shapes[name].clip ?? name), s = shapes[name];
    if (!clip) continue;
    const live = s.live ?? (clip.live ? (Array.isArray(clip.live[0]) ? clip.live as unknown as Move['live'] : [clip.live]) : []), end = s.hold ?? clip.ms, last = live[live.length - 1]?.[1] ?? 0;
    out[name] = {
      id: `${kind}.${name}`, clip: clip.name, live, next: s.next ?? (clip.next || last || end), out: s.out ?? (clip.out || last || end), end, step: clip.step && !clip.loop ? clip.step : STILL,
      ...(s.aside && { aside: s.aside }), ...(s.safe && { safe: s.safe }), ...(s.floor && { floor: s.floor }), ...(s.tell && { tell: s.tell }),
      turn: s.turn ?? 0, edge: s.edge ?? [0, 0.1], blow: s.blow ?? NONE, path: live.length ? pathOf(body, root, motion, clip, s.grip ?? grip) : STILL_PATH,
    };
  }
  return out;
}
const STILL_PATH: Path = [[0, 0, 1, 0, 0, 0, 1]];

export interface Act {
  move: Move | null;
  ms: number;
  /** Its ground speed, body space. */
  vx: number; vz: number;
  /** A clip on its upper body while its legs do as they will. */
  wears?: string | null;
}

export class RecordedBody {
  readonly motion: BodyMotion;
  readonly bend: Bend;
  /** How much its head follows what it looks at. */
  looks = 0.75;
  private readonly bones: Bones;
  private readonly tall: number;
  private was: Move | null = null;
  private wasMs = 0;
  private yaw = 0; private pitch = 0;

  constructor(root: THREE.Object3D, motion: Motion, tall = 1.7, bend = new Bend()) {
    this.bend = bend;
    this.motion = new BodyMotion(root, motion);
    this.bones = bonesOf(root);
    this.tall = this.bend.tall = tall;
  }

  /** A blow of `force` meets it at `at` going `dir`, both in its own body space. */
  strike(dir: Vec3, at: Vec3, force: number, fling?: 'L' | 'R') { this.bend.strike(dir, at, force, fling); }

  /** One frame: `dt` seconds of the fighter's own clock; `real` of the world's. */
  update(dt: number, real: number, s: Stand, d: Act, look: Vec3 | null) {
    const { motion, bend, bones } = this, m = d.move;
    if (m !== this.was || (m && d.ms < this.wasMs - 1)) {
      // A blow's answer takes the body at once; a swing leaves a moment for the last pose to go; it settles slowly.
      motion.play(m ? m.clip : null, { at: m ? d.ms : 0, blend: !m ? 260 : m.live.length ? 85 : 65 });
      this.was = m;
    }
    this.wasMs = d.ms;
    if (m) motion.ms = Math.max(0, d.ms - dt * 1000);
    motion.wear(d.wears ?? null);
    motion.step(dt, d.vz, d.vx);
    bend.step(dt, real);
    bend.lay(bones);
    if (look) this.turnHead(s, look, real);
  }

  /** The head turns to what it fights, as far as a neck goes. */
  private turnHead(s: Stand, look: Vec3, real: number) {
    const { head, neck } = this.bones;
    if (!head || !neck?.parent) return;
    neck.parent.updateWorldMatrix(true, false);
    const c = Math.cos(s.yaw), n = Math.sin(s.yaw), dx = look.x - s.x, dz = look.z - s.z;
    const x = dx * c - dz * n, z = dx * n + dz * c, want = Math.atan2(x, z), up = Math.atan2(look.y - s.y - this.tall * 0.88, Math.hypot(x, z));
    // Which way it faces as the clip has it, in body space.
    neck.updateWorldMatrix(false, true);
    head.getWorldQuaternion(_q);
    _d.set(0, 0, 1).applyQuaternion(_q);
    const fx = _d.x * c - _d.z * n, fz = _d.x * n + _d.z * c, has = Math.atan2(fx, fz), hasUp = Math.asin(Math.max(-1, Math.min(1, _d.y)));
    const near = (a: number) => a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI)), k = 1 - Math.exp(-real * 12), lim = (v: number, a: number) => Math.max(-a, Math.min(a, v));
    this.yaw += (lim(near(want - has), 1) * this.looks - this.yaw) * k; this.pitch += (lim(up - hasUp, 0.6) * this.looks - this.pitch) * k;
    // About the world's up, then about its own side.
    const side = has + s.yaw;
    _r.setFromAxisAngle(_d.set(Math.cos(side), 0, -Math.sin(side)), -this.pitch * 0.5).premultiply(_q.setFromAxisAngle(_d.set(0, 1, 0), this.yaw * 0.5));
    for (const b of [neck, head]) { b.parent!.getWorldQuaternion(_q); b.quaternion.premultiply(_q.clone().invert().multiply(_r).multiply(_q)); b.updateWorldMatrix(false, false); }
  }
}
