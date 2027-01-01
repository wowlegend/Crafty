// wandererHere.ts: the Wanderer as it is this frame (wanderer.ts), for what draws it (render/Wanderer.tsx) and for whoever is on it. Its back is ground and carries them
// (game/movingGround.ts), a rope ladder hangs from the landing on its side (render/wanderer/camp.ts), and while it lies in the land as a hill all of it is rock.
import * as THREE from 'three';
import type { RigidBody, World } from '@dimforge/rapier3d-compat';
import { DAWN_RUSH_UNITS_PER_SECOND, GAME_UNITS_PER_SECOND } from '../game/dayNight.ts';
import { addCarrier, stepCarriers } from '../game/movingGround.ts';
import { GameMethods } from '../GameMethods.ts';
import { BONES, type Sculpted } from '../render/wanderer/sculpt.ts';
import type { Solid } from '../render/wanderer/solid.ts';
import { followSkyClock, makeSkyClock } from '../render/skyClock.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { addLadder, type Ladder } from './ladders.ts';
import type { Point } from '../types/place.ts';
import { helper } from '../utils/helpers.ts';
import { inTheDark } from './caves/eyeLight.ts';
import { getClimateSeed } from './climate.ts';
import { giantSeen } from './giantSeen.ts';
import { heightOf } from './islebackHere.ts';
import { CREATURE_GROUPS } from './structureColliders.ts';
import { gaitAt, layWalk, newGait, type Walk } from './wanderer.ts';
import { SIZE } from './wandererSize.ts';
import { groundUnder, standsUnder } from './wandererWalk.job.ts';

/** For a film or a picture: the clock it goes by in place of the world's. */
export const wandererLive: { clock: number | null } = { clock: null };
/** Its walk (null until that is laid), how it stands, the clock it goes by, and whether it is out of the player's world: they are in a mission's own rooms or sky, or in a cave. */
export const wanderer = { walk: null as Walk | null, gait: newGait(), clock: 0, out: true };

/** Whoever is as near as this, metres, it looks at, if it can turn its head so far. */
const LOOKS = 150, TURNS = 0.95;
const sky = makeSkyClock(), looks: [number, number] = [0, 0], _to = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), rigid = BONES.map(() => ({ at: new THREE.Vector3(), lies: new THREE.Quaternion() }));
let land: unknown, asked: unknown;

/** What players built and dug, by squares of the land SQUARE metres wide. */
const SQUARE = 8, squares = { of: null as unknown, much: new Map<string, number>() };
function made(x: number, z: number, reach: number) {
  const { worldBlocks } = useGameStore.getState(), { much } = squares;
  if (squares.of !== worldBlocks) {
    squares.of = worldBlocks; much.clear();
    for (const [k, block] of worldBlocks) { const i = k.indexOf('_'), at = `${Math.floor(Number(k.slice(0, i)) / SQUARE)}_${Math.floor(Number(k.slice(k.lastIndexOf('_') + 1)) / SQUARE)}`; much.set(at, (much.get(at) ?? 0) + (block > 0 ? 10 : 1)); }
  }
  let sum = 0;
  if (much.size) for (let i = Math.floor((x - reach) / SQUARE); i <= Math.floor((x + reach) / SQUARE); i++) for (let j = Math.floor((z - reach) / SQUARE); j <= Math.floor((z + reach) / SQUARE); j++)
    if (Math.hypot(Math.max(i * SQUARE - x, 0, x - (i + 1) * SQUARE), Math.max(j * SQUARE - z, 0, z - (j + 1) * SQUARE)) < reach) sum += much.get(`${i}_${j}`) ?? 0;
  return sum;
}

function laysWalk(seed: number) {
  if (asked === seed) return;
  asked = seed; wanderer.walk = null;
  const comes = (walk: Omit<Walk, 'groundAt'>) => { if (asked === seed) { wanderer.walk = { ...walk, groundAt: groundUnder, made }; land = seed; } };
  if (typeof Worker === 'undefined') { comes(layWalk(groundUnder, standsUnder)); return; }
  const h = helper('walk');
  h.onmessage = ({ data }: MessageEvent<Walk>) => { comes(data); h.terminate(); };
  h.onerror = () => { h.terminate(); comes(layWalk(groundUnder, standsUnder)); };
  h.postMessage(seed);
}

/** One frame of it, `dt` seconds: whoever asks first, the player who may stand on it or its picture. */
function step(dt: number) {
  const st = useGameStore.getState(), { gait } = wanderer, seed = getClimateSeed();
  if (land !== seed || !wanderer.walk) laysWalk(seed);
  wanderer.clock = wandererLive.clock ?? followSkyClock(sky, st.gameTime, Math.min(dt, 0.25), st.dawnRush ? DAWN_RUSH_UNITS_PER_SECOND : GAME_UNITS_PER_SECOND);
  wanderer.out = !wanderer.walk || !!GameMethods.mission?.apart() || inTheDark() > 0.95;
  if (!wanderer.walk) return;
  // It turns its head, slowly, after whoever is near, but not in its sleep.
  const p = st.playerPosition, head = _to.setFromMatrixPosition(gait.bones[2]!), dx = p ? p.x - head.x : 0, dz = p ? p.z - head.z : 0, off = Math.hypot(dx, dz), aside = Math.atan2(dx, dz) - gait.heads, turn = Math.atan2(Math.sin(aside), Math.cos(aside));
  const much = p && !onWanderer(p) ? THREE.MathUtils.smoothstep(LOOKS - off, 0, 40) * THREE.MathUtils.smoothstep(2.6 - Math.abs(turn), 0, 0.7) * (1 - gait.doing.lies) : 0, eases = 1 - Math.exp(-dt * 0.7);
  looks[0] += (THREE.MathUtils.clamp(turn, -TURNS, TURNS) * much - looks[0]) * eases; looks[1] += ((p ? THREE.MathUtils.clamp(Math.atan2(p.y - head.y, Math.max(8, off)), -0.6, 0.2) : 0) * much - looks[1]) * eases;
  gaitAt(wanderer.clock, wanderer.walk, gait, looks);
  gait.bones.forEach((m, i) => { m.decompose(rigid[i]!.at, rigid[i]!.lies, _s); });
  if (solid) moves(solid, p);
  hangs(dt);
}
let stepped: number | null = null;
/** For what draws it: the frame `now`, `dt` long. Where it can be stood on it is moved with all else that carries. */
export function stepWanderer(now: number, dt: number) { if (solid) stepCarriers(now, dt); else if (now !== stepped) { stepped = now; step(dt); } }

/** Where its breast is, unscaled: what is built on it goes by this. */
export const seat = rigid[0]!;
/** Whether somebody at `p` is on its back or in the air just over it. */
export const onWanderer = (p: Readonly<Point>) => !wanderer.out && (_s.set(p.x, p.y, p.z).sub(seat.at).applyQuaternion(_q.copy(seat.lies).invert()), Math.abs(_s.x) < 28 * SIZE * 0.8 && Math.abs(_s.z + 4) < 24 * SIZE && _s.y > 8 * SIZE && _s.y < 60);

// THE LADDER. It hangs from the outer edge of a landing on its right side, behind the arm: in its breast's own space, metres.
/** The landing: its middle, half its width along the beast and out from it, and its floor's height (setLanding). The ladder reaches the land when it lies. */
export const LANDING = { x: -15.6 * SIZE, z: -11.4 * SIZE, long: 2.1, wide: 2.9, y: 20 }, HANGS_M = 55;
const goes = { x: 0, y: 0, z: 0 }, ladder: { -readonly [K in keyof Ladder]: Ladder[K] } = { x: 0, y: -999, z: 0, ox: 1, oz: 0, top: HANGS_M, goes };
let hung: (() => void) | null = null;
function hangs(dt: number) {
  const at = _to.set(LANDING.x - LANDING.wide, LANDING.y, LANDING.z).applyQuaternion(seat.lies).add(seat.at), fresh = ladder.y < -900;
  goes.x = fresh || !dt ? 0 : (at.x - ladder.x) / dt; goes.y = fresh || !dt ? 0 : (at.y - HANGS_M - ladder.y) / dt; goes.z = fresh || !dt ? 0 : (at.z - ladder.z) / dt;
  ladder.x = at.x; ladder.y = at.y - HANGS_M; ladder.z = at.z;
  ladder.ox = -Math.cos(wanderer.gait.heads); ladder.oz = Math.sin(wanderer.gait.heads);
  if (!wanderer.out && solid?.up) hung ??= addLadder(ladder); else { hung?.(); hung = null; }
}
/** Finds how high the turf stands where the landing meets it, on the body as it is drawn. */
export function setLanding({ place, told }: Pick<Sculpted, 'place' | 'told'>) {
  const points: number[] = [], x = (LANDING.x + LANDING.wide) / SIZE, z = LANDING.z / SIZE;
  for (let i = 0; i < place.length; i += 9) if (told[(i / 3) * 4] === 0 && Math.abs(place[i]! - x) < 3 && Math.abs(place[i + 2]! - z) < 3) for (let k = 0; k < 9; k++) points.push(place[i + k]!);
  const y = heightOf({ points: Float32Array.from(points), corners: Uint32Array.from({ length: points.length / 3 }, (_, i) => i) }, { x, z });
  if (y !== null) LANDING.y = y * SIZE + 0.35;
}
/** Where the ladder hangs now, for its picture. */
export const rungs: Readonly<Ladder> = ladder;
giantSeen.now = () => ({ ...wanderer.gait, walk: wanderer.walk, clock: wanderer.clock, out: wanderer.out, on: onWanderer, rungs, live: wandererLive });

// WHAT IS SOLID.
interface Held { bodies: RigidBody[]; /** Its tops are there. */ up: boolean; /** All of it is. */ rock: boolean; tops: number; /** What of it is still to be made, a bone to a frame. */ owed: (() => void)[] }
let solid: Held | null = null;
/** How near to a bone's joint one is inside of its stone, metres. */
const WITHIN = BONES.map((b) => SIZE * ({ chest: 21, pelvis: 15, head: 12 } as Record<string, number>)[b]! || SIZE * 9);
const inside = (p: Readonly<Point>) => rigid.some(({ at }, i) => (at.x - p.x) ** 2 + (at.y - p.y) ** 2 + (at.z - p.z) ** 2 < WITHIN[i]! ** 2);
function moves(held: Held, p: Readonly<Point> | null | undefined) {
  held.bodies.forEach((body, i) => { if (body.isValid()) { body.setTranslation(rigid[i]!.at, true); body.setRotation(rigid[i]!.lies, true); } });
  held.owed.shift()?.();
  const up = !wanderer.out && held.tops > 0, rock = up && !held.owed.length && wanderer.gait.doing.lies >= 1 && (held.rock || !p || onWanderer(p) || !inside(p));
  if (up !== held.up || rock !== held.rock) {
    held.up = up; held.rock = rock;
    held.bodies.forEach((body, i) => { for (let k = 0; k < body.numColliders(); k++) body.collider(k).setEnabled(k === 0 && i < held.tops ? up : rock); });
  }
}
/** Its bodies in this physics world; answers the way to give them their shape and to take them out. */
export function attachWanderer(physics: World, rapier: typeof import('@dimforge/rapier3d-compat')) {
  const { ColliderDesc, RigidBodyDesc } = rapier, bodies = BONES.map(() => physics.createRigidBody(RigidBodyDesc.fixed())), offs = bodies.map((b, i) => addCarrier(b, i ? null : step)), mine: Held = { bodies, up: false, rock: false, tops: 0, owed: [] };
  solid = mine;
  return {
    /** What bears a foot (solid.ts), and the landing. */
    shape({ tops, walls }: Solid) {
      if (mine.tops) return;
      const { x, z, long, wide } = LANDING;
      const add = (i: number, desc: InstanceType<typeof ColliderDesc>) => { physics.createCollider(desc.setCollisionGroups(CREATURE_GROUPS), bodies[i]!).setEnabled(false); };
      tops.forEach(({ points, corners }, i) => {
        if (i) { add(i, ColliderDesc.trimesh(points, corners)); return; }
        // The landing's floor and its underside are of a piece with the turf.
        const n = points.length / 3, box: number[] = [], faces = [0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5];
        for (const y of [LANDING.y, LANDING.y - 0.3]) for (const a of [-1, 1]) for (const b of [-1, 1]) box.push(x + a * wide, y, z + b * long);
        add(0, ColliderDesc.trimesh(Float32Array.from([...points, ...box]), Uint32Array.from([...corners, ...faces.map((k) => k + n)])));
      });
      mine.owed = walls.map(({ points, corners }, i) => () => { add(i, ColliderDesc.trimesh(points, corners)); });
      mine.tops = tops.length;
    },
    remove() {
      for (const off of offs) off();
      if (solid === mine) { solid = null; hung?.(); hung = null; }
      for (const b of bodies) if (b.isValid()) physics.removeRigidBody(b);
    },
  };
}
