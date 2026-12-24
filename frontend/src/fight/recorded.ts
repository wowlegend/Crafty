// recorded.ts: fighters whose moves were performed (motion/). The clip poses the body; where its hand and what it holds go in that clip is
// what the blow hits, so what is seen and what lands are one thing.
import * as THREE from 'three';
import type { Clip, Motion } from '../motion/pack.ts';
import type { BlowShape, Move, Path, Tell, Track } from './types.ts';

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
  held?: Move['held'];
}

const NONE: BlowShape = { damage: 0, force: 1, poise: 0, kind: 'blunt' };
const STILL: Track = [[0, 0]];
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _d = new THREE.Vector3();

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
  const out = {} as Record<K, Move>, paths = new Map<Clip, Path>(); // three stages of one great blow go one way
  for (const name of Object.keys(shapes) as K[]) {
    const clip = motion.clips.get(shapes[name].clip ?? name), s = shapes[name];
    if (!clip) continue;
    const path = (g: Grip) => { let p = g === grip ? paths.get(clip) : undefined; if (!p) { p = pathOf(body, root, motion, clip, g); if (g === grip) paths.set(clip, p); } return p; };
    const live = s.live ?? (clip.live ? (Array.isArray(clip.live[0]) ? clip.live as unknown as Move['live'] : [clip.live]) : []), end = s.hold ?? clip.ms, last = live[live.length - 1]?.[1] ?? 0;
    out[name] = {
      id: `${kind}.${name}`, clip: clip.name, live, next: s.next ?? (clip.next || last || end), out: s.out ?? (clip.out || last || end), end, step: clip.step && !clip.loop ? clip.step : STILL,
      ...(s.aside && { aside: s.aside }), ...(s.safe && { safe: s.safe }), ...(s.floor && { floor: s.floor }), ...(s.tell && { tell: s.tell }), ...(s.held && { held: s.held }),
      turn: s.turn ?? 0, edge: s.edge ?? [0, 0.1], blow: s.blow ?? NONE, path: live.length ? path(s.grip ?? grip) : STILL_PATH,
    };
  }
  return out;
}
const STILL_PATH: Path = [[0, 0, 1, 0, 0, 0, 1]];

