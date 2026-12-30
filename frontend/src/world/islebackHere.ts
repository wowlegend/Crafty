// The Isleback as it is this frame, for what draws it (IslebackView.tsx) and for what stands on it: where it is, and its back, which is solid
// and carries whoever is on it (game/movingGround.ts). What is solid is its own picture: the land on its back and what is built there.
import * as THREE from 'three';
import type { RigidBody, World } from '@dimforge/rapier3d-compat';
import { DAWN_RUSH_UNITS_PER_SECOND, GAME_UNITS_PER_SECOND } from '../game/dayNight.ts';
import { addCarrier, stepCarriers } from '../game/movingGround.ts';
import { followSkyClock, makeSkyClock } from '../render/skyClock.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { Flat, Point } from '../types/place.ts';
import { getClimateSeed, surfaceBlockAt } from './climate.ts';
import { layWay, newPose, poseAt, visitAt, type Way } from './islebackWay.ts';
import { HOME, PART } from './islebackShape.ts';
import { CREATURE_GROUPS } from './structureColliders.ts';

/** Its wings' beat, radians a second, and how far that lifts all of it. */
export const BEATS = 0.82;
const BOBS = 1.3;
/** For a film or a picture: the clock it goes by in place of the world's. */
export const islebackLive: { clock: number | null } = { clock: null };

const sky = makeSkyClock(), pose = newPose(), turn = new THREE.Euler(0, 0, 0, 'YXZ'), at = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1), back = new THREE.Matrix4(), _v = new THREE.Vector3();
/** `way` null while it is not in the sky; `t` how long since it was over the fire, units of the clock; `seconds` its own time, for its wings; `place` and `lies` where it is and how. */
export const isle = { pose, way: null as Way | null, t: 0, seconds: 0, place: new THREE.Vector3(), lies: new THREE.Quaternion(), solid: false };
let world: unknown = null, body: RigidBody | null = null, ground: { points: Float32Array; corners: Uint32Array } | null = null;

/** One frame of it, `dt` seconds: whoever asks first, the player who may stand on it or its picture. */
function step(dt: number) {
  const st = useGameStore.getState(), seed = getClimateSeed(), clock = islebackLive.clock ?? followSkyClock(sky, st.gameTime, Math.min(dt, 0.25), st.dawnRush ? DAWN_RUSH_UNITS_PER_SECOND : GAME_UNITS_PER_SECOND), visit = visitAt(clock);
  isle.seconds += dt;
  if (!visit) isle.way = null;
  else if (isle.way?.visit.at !== visit.at || world !== seed) { isle.way = layWay(visit, (x, z) => surfaceBlockAt(x, z).groundY); world = seed; }
  if (isle.way) {
    poseAt(clock, isle.way, pose);
    isle.t = clock - isle.way.visit.at;
    isle.place.copy(pose.at); isle.place.y -= BOBS * Math.sin(isle.seconds * BEATS);
    isle.lies.setFromEuler(turn.set(pose.climb, Math.atan2(-pose.heads.x, -pose.heads.y), pose.bank));
    at.compose(isle.place, isle.lies, one); back.copy(at).invert();
  }
  // In the haze it is no ground any more: whoever is still on it comes down through it.
  const solid = !!isle.way?.visit.stops && pose.here > 0.5;
  if (!body?.isValid()) return;
  if (solid) { body.setTranslation(isle.place, true); body.setRotation(isle.lies, true); }
  if (solid !== isle.solid) { isle.solid = solid; for (let i = 0; i < body.numColliders(); i++) body.collider(i).setEnabled(solid); }
}
/** For what draws it: the frame `now`, `dt` long. Where it can be stood on it is moved with all else that carries. */
export function stepIsle(now: number, dt: number) { if (body) stepCarriers(now, dt); else if (now !== stepped) { stepped = now; step(dt); } }
let stepped: number | null = null;

/** A place in its own space in the world, and back. */
export const fromIsle = (p: Readonly<Point>, out: THREE.Vector3) => out.set(p.x, p.y, p.z).applyMatrix4(at);
export const toIsle = (p: Readonly<Point>, out: THREE.Vector3) => out.set(p.x, p.y, p.z).applyMatrix4(back);
/** Whether somebody whose middle is at `p` is on its back or in the air just over it. */
export const onIsle = (p: Readonly<Point>) => isle.solid && (toIsle(p, _v), Math.abs(_v.x) < WIDE && _v.z > FORE && _v.z < AFT && _v.y > -3 && _v.y < 40);

/** How far its back is ground, in its own space: past that are its wings, which give. */
const WIDE = 34, FORE = -54, AFT = 40;
/** The house on it, as whoever stands before it finds it: four walls and a roof, half their width and depth, and how high the eaves and the ridge are. */
const HOUSE = { wide: 3.2, long: 2.3, eaves: 2.9, ridge: 6 };
function house(): { points: number[]; corners: number[] } {
  const { wide: w, long: l, eaves: e, ridge: r } = HOUSE, points: number[] = [], c = Math.cos(HOME.turn), s = Math.sin(HOME.turn);
  for (const [x, y, z] of [[-w, -1, -l], [w, -1, -l], [w, -1, l], [-w, -1, l], [-w, e, -l], [w, e, -l], [w, e, l], [-w, e, l], [-w, r, 0], [w, r, 0]] as const) points.push(HOME.x + x * c + z * s, HOME.y + y, HOME.z + z * c - x * s);
  return { points, corners: [0, 4, 5, 0, 5, 1, 2, 6, 7, 2, 7, 3, 1, 5, 6, 1, 6, 2, 3, 7, 4, 3, 4, 0, 5, 9, 6, 7, 8, 4, 4, 8, 9, 4, 9, 5, 6, 9, 8, 6, 8, 7] };
}
/** What of its picture bears a foot (islebackShape.ts PART), and the house. */
export function backOf(g: THREE.BufferGeometry) {
  const p = g.getAttribute('position'), kind = g.getAttribute('kind'), index = g.index!, seat = new Map<number, number>(), points: number[] = [], corners: number[] = [];
  const inside = (i: number) => Math.abs(p.getX(i)) < WIDE && p.getZ(i) > FORE && p.getZ(i) < AFT && p.getY(i) > -4, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < index.count; i += 3) {
    const of = [index.getX(i), index.getX(i + 1), index.getX(i + 2)] as const, k = kind.getX(of[0]);
    if (k === PART.leaves || k === PART.house || k === PART.pane || k === PART.weed || !of.every(inside)) continue;
    // Of the beast itself, what looks up.
    if (k < 0.5) { a.fromBufferAttribute(p, of[0]); b.fromBufferAttribute(p, of[1]).sub(a); c.fromBufferAttribute(p, of[2]).sub(a); if (b.cross(c).y <= 0) continue; }
    for (const j of of) { let s = seat.get(j); if (s === undefined) { s = points.length / 3; seat.set(j, s); points.push(p.getX(j), p.getY(j), p.getZ(j)); } corners.push(s); }
  }
  const { points: walls, corners: faces } = house(), from = points.length / 3;
  points.push(...walls); corners.push(...faces.map((i) => i + from));
  return { points: new Float32Array(points), corners: new Uint32Array(corners) };
}
/** The height of its ground at (x, z), in its own space, or null: what stands there is set down by it. */
export function heightOf({ points: p, corners }: { points: Float32Array; corners: Uint32Array }, { x, z }: Flat): number | null {
  let best: number | null = null;
  for (let i = 0; i < corners.length; i += 3) {
    const [a, b, c] = [corners[i]! * 3, corners[i + 1]! * 3, corners[i + 2]! * 3] as const, ax = p[a]!, az = p[a + 2]!, bx = p[b]! - ax, bz = p[b + 2]! - az, cx = p[c]! - ax, cz = p[c + 2]! - az, d = bx * cz - cx * bz;
    if (Math.abs(d) < 1e-9) continue;
    const u = ((x - ax) * cz - cx * (z - az)) / d, v = (bx * (z - az) - (x - ax) * bz) / d;
    if (u < 0 || v < 0 || u + v > 1) continue;
    const y = p[a + 1]! + (p[b + 1]! - p[a + 1]!) * u + (p[c + 1]! - p[a + 1]!) * v;
    if (best === null || y > best) best = y;
  }
  return best;
}

/** Its picture has come. */
export function shapeIsle(g: THREE.BufferGeometry) { ground = backOf(g); }
export const isleGround = () => ground;
/** Its body in this physics world; answers the way to take it out. Its colliders come with the first visit on which it stops. */
export function attachIsle(physics: World, rapier: typeof import('@dimforge/rapier3d-compat')) {
  const { ColliderDesc, RigidBodyDesc } = rapier, mine = physics.createRigidBody(RigidBodyDesc.fixed()), off = addCarrier(mine, step);
  body = mine; isle.solid = false;
  return {
    /** Makes its back solid once it is wanted. */
    want() {
      if (!ground || mine.numColliders()) return;
      physics.createCollider(ColliderDesc.trimesh(ground.points, ground.corners).setCollisionGroups(CREATURE_GROUPS), mine).setEnabled(false);
      isle.solid = false;
    },
    remove() { off(); if (body === mine) { body = null; isle.solid = false; } if (mine.isValid()) physics.removeRigidBody(mine); },
  };
}
