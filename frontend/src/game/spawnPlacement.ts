// spawnPlacement.ts: where the player is stood: at home, at a light after a death, and where a save left them; and how long each waits for its ground.
// It is handed the Rapier world, the body and the camera.
import type { Camera } from 'three';
import type { World } from '@dimforge/rapier3d-compat';
import type { RapierRigidBody } from '@react-three/rapier';
import type { Flat, Point } from '../types/place.ts';
import { LOAD_FIT_SPAN } from './formFit.js';
import { BASE_CAPSULE } from './beasts.js';
import { placeBody, CONTROLLER_OFFSET } from './kinematicMove.js';
import { resetStance } from './stanceState.js';
import { chunkOf } from '../world/chunkLayout.js';
import { nearestLit, type Light } from './lights.ts';
import { SHRINE_RISE_M } from './frontier.ts';
import type { FloorAt } from './mobFloor.ts';

/** The ground under a column (Terrain.jsx getMobGroundLevel): null while nothing there answers. */
type Probe = (x: number, z: number) => number | null | undefined;
/** Whether that chunk has landed and been stepped (world/placedCellColliders.js answered). */
type Answered = ((cx: number, cz: number) => boolean) | null | undefined;
interface Capsule { halfHeight: number; radius: number }
/** Where a respawn rises: a light, its floor where it has one. */
export type Anchor = Flat & { y?: number };
/** The spawn's ground this frame, or that it waits. */
export type SpawnGround = { groundY: null; retry: true; incFails: true } | { groundY: number; retry: false; incFails: boolean; blind?: boolean };
interface Ref<T> { current: T }

export const SPAWN_FREEZE_Y = 120;      // hold in the sky until the world builds / on void-fall
// In seconds, not frames. The chunks stream round the camera (world/Terrain.tsx), and at the top tier the last of the four at the corner is asked for
// 3.15 s after a respawn; the worker may still be building it when the wait runs out, so the drop is followed (followBlindDrop).
export const SPAWN_PROBE_MAX_SEC = 6;
export const SPAWN_FALLBACK_Y = 60;      // if the probe never resolves
export const SPAWN_EYE_OFFSET = 1.2;     // player center this far above ground (instant land)
const PROBE_MIN_Y = 15;                  // physicsY <= this is rejected (origin chunks still streaming)
// Frame steps add up to a hair less than the seconds they are: 360 of 1/60 s make 5.99999.
const EPS = 1e-9;

// The lowest floor of the world is the top of the cells at y 0, at 1; a body on their underside, at 0, is out of it. The line is the base capsule's centre
// halfway between the two, and every beast form's falls on the same side of it. It rescues nobody from inside the ground: game/stuckInRock.ts does.
const VOID_LINE_Y = 0.5 + BASE_CAPSULE.halfHeight + BASE_CAPSULE.radius;

/** Has the body, its centre at `y`, fallen out of the bottom of the world. */
export function isVoidFall(y: number) { return y < VOID_LINE_Y; }

const ORIGIN = Object.freeze({ x: 0, z: 0 });
const SPAWN_HOLD = Object.freeze({ x: 0, y: SPAWN_FREEZE_Y, z: 0 });
const STILL = Object.freeze({ x: 0, y: 0, z: 0 });

/**
 * Back to the spawn's wait, after a fall out of the world and after a death (player/place.ts): the body is held over the spawn and stopped, the fight is
 * left behind, and the camera goes there too, since the chunks stream round it.
 *   body   none yet: only the spawn's state and the camera move
 *   eye    the camera's height over the body's centre
 */
export function returnToSpawn(world: World, body: RapierRigidBody | null | undefined, camera: Camera, eye: number,
  spawn: { placed: Ref<boolean>; probeWait: Ref<number>; anchor?: Ref<Anchor | null> }, anchor: Anchor | null = null) {
  spawn.placed.current = false;
  spawn.probeWait.current = 0;
  if (spawn.anchor) spawn.anchor.current = anchor;
  const hold = spawnHold(anchor);
  if (body) {
    placeBody(world, body, hold);
    body.setLinvel(STILL, true);
  }
  resetStance();
  camera.position.set(hold.x, hold.y + eye, hold.z);
}

/** Where the body and the camera wait for the spawn's ground: over the origin corner, or over the light a respawn rises
 *  at (respawnAnchor). */
export function spawnHold(anchor: Flat | null | undefined): Point {
  return anchor ? { x: anchor.x, y: SPAWN_FREEZE_Y, z: anchor.z } : SPAWN_HOLD;
}

// THE RESPAWN RISES AT THE LIT LIGHT NEAREST THE FALL (W3-A N8; the brief's rule, game/lights.js). The Hearth is the origin
// spawn's own plinth, so a fall nearest it, or one with no light lit, rises at the origin corner as before; a fall
// nearest a lantern, or a shrine, rises beside that light. The fall is where the blow found them (player/place.ts
// fellAt), whatever the body came down to since. A void fall is not a death and still goes to the origin.
/** The light a fall at (x, z) rises at ({ kind, x, z, y? }), or null for the origin spawn. */
export function respawnAnchor(x: number, z: number, lights: readonly Light[]): Light | null {
  const near = nearestLit(x, z, lights);
  if (!near || near.kind === 'hearth') return null;
  // A shrine's crystal stands on an 11 m plinth: the fall rises on the ground beside it.
  return near.kind === 'shrine' ? { ...near, z: near.z + SHRINE_RISE_M } : near;
}

// physicsY: what a ray meets, or null. waitedSec: the seconds waited before this frame; stepSec: this frame's step, which the caller adds to its
// wait when `incFails`. The fallback comes on the frame whose step reaches SPAWN_PROBE_MAX_SEC, with `blind`: the caller follows that drop
// (followBlindDrop). Without a probe (probeAvailable) there is nothing to wait for.
export function resolveSpawnGround(physicsY: number | null | undefined, waitedSec: number, probeAvailable = true, stepSec = 0): SpawnGround {
  if (!probeAvailable) return { groundY: SPAWN_FALLBACK_Y, retry: false, incFails: false };
  if (answers(physicsY)) return { groundY: physicsY, retry: false, incFails: false };
  if (waitedSec + stepSec < SPAWN_PROBE_MAX_SEC - EPS) return { groundY: null, retry: true, incFails: true };
  return { groundY: SPAWN_FALLBACK_Y, retry: false, incFails: true, blind: true };
}

export function spawnTargetY(groundY: number) { return groundY + SPAWN_EYE_OFFSET; }

// Before it drops blind, the fallback looks for ground that answers within FALLBACK_REACH: a corner that the player dug out of the world answers nothing,
// and a body dropped into it falls out and waits again, for good. The ground is the highest of the columns the capsule reaches, in the shape the body
// has now: a bull is wider than a column. Once, on the frame the wait runs out.
const FALLBACK_REACH = 8;

/** The middle of the column nearest `at` within FALLBACK_REACH whose ground answers above `min`, its ground and its
 *  distance; or null. */
function nearestAnsweringColumn(probe: Probe, at: Flat = ORIGIN, min = PROBE_MIN_Y): (Point & { d: number }) | null {
  let best: (Point & { d: number }) | null = null;
  for (let x = Math.floor(at.x - FALLBACK_REACH); x <= at.x + FALLBACK_REACH; x++) {
    for (let z = Math.floor(at.z - FALLBACK_REACH); z <= at.z + FALLBACK_REACH; z++) {
      const d = Math.hypot(x + 0.5 - at.x, z + 0.5 - at.z);
      if (d > FALLBACK_REACH || (best && d >= best.d)) continue;
      const y = probe(x, z);
      if (answers(y, min)) best = { x: x + 0.5, z: z + 0.5, y, d };
    }
  }
  return best;
}

/** The highest ground that answers under a capsule of `shape` centred over (x, z), from `ground`, the column's own: every
 *  column its radius and the controller's offset reach. */
function groundUnder(probe: Probe, x: number, z: number, ground: number, shape: Capsule): number {
  const reach = shape.radius + CONTROLLER_OFFSET;
  let top = ground;
  for (let cx = Math.floor(x - reach); cx <= Math.floor(x + reach); cx++) {
    for (let cz = Math.floor(z - reach); cz <= Math.floor(z + reach); cz++) {
      const y = probe(cx, cz);
      if (answers(y, -Infinity)) top = Math.max(top, y);
    }
  }
  return top;
}

/**
 * Where the spawn stands the body (player/place.ts's spawn branch): over the corner on resolveSpawnGround's ground, or, once
 * its wait has run out (`blind`), on the nearest column whose ground answers, as high as the highest column the body's
 * capsule reaches there. Returns { x, y, z, blind }: the centre to place the body at, and whether the drop is blind (the
 * caller follows it, followBlindDrop).
 *   spawn  resolveSpawnGround's answer for a frame that spawns (not a retry)
 *   probe  the ground probe (Terrain.jsx getMobGroundLevel), or null when there is none
 *   shape  the body's capsule as it is now ({ halfHeight, radius }: a beast form's, or the base one)
 *   at     where it stands: the origin corner, or for a respawn at a light the column beside it (besideLightGround), or
 *          the light itself while that ground has not answered
 */
export function spawnSpot(spawn: { groundY: number; blind?: boolean }, probe: Probe | null | undefined, shape: Capsule = BASE_CAPSULE, at: Flat = ORIGIN): Point & { blind: boolean } {
  if (spawn.blind && probe) {
    const near = nearestAnsweringColumn(probe, at);
    if (near) return { x: near.x, y: spawnTargetY(groundUnder(probe, near.x, near.z, near.y, shape)), z: near.z, blind: false };
  }
  // The origin corner's ground is already the highest of the four columns the base capsule stands across
  // (spawnCornerGround); a column beside a light is read alone (besideLightGround), so a beast form's wider capsule there
  // is stood clear of the columns it reaches, the lantern's among them.
  const onColumn = at !== ORIGIN && probe && !spawn.blind;
  const y = onColumn ? groundUnder(probe, at.x, at.z, spawn.groundY, shape) : spawn.groundY;
  return { x: at.x, y: spawnTargetY(y), z: at.z, blind: !!spawn.blind };
}

// A chunk that lands round a body in its blind drop leaves it in the rock. So for as long again as the wait the corner is read each frame, and once it
// answers, a body whose lowest point is under that ground is stood on it. A body that has walked
// off the corner, or a corner that never answers, is left to the stuck-in-rock recovery (game/stuckInRock.js).
const CORNER_REACH = 1; // further from the corner than this, the body stands on other ground, not the corner's

/**
 * One frame of following the blind drop. Returns the centre's y to stand the body at, over the corner, or null; counts
 * the follow's time down and ends it once the corner answers or the body has left it.
 *   follow  { left }: the seconds of following left (SPAWN_PROBE_MAX_SEC from the drop)
 *   ground  spawnCornerGround's answer this frame (null until every column answers)
 *   at      the body's centre; reach: its centre's height over its lowest point (half-height + radius)
 *   from    where the drop was made: the origin corner, or the light a respawn rises at
 */
export function followBlindDrop(follow: { left: number }, ground: number | null | undefined, at: Point, reach: number, stepSec: number, from: Flat = ORIGIN): number | null {
  if (Math.hypot(at.x - from.x, at.z - from.z) > CORNER_REACH) { follow.left = 0; return null; }
  if (ground == null) { follow.left = Math.max(0, follow.left - stepSec); return null; }
  follow.left = 0;
  return at.y - reach < ground ? spawnTargetY(ground) : null;
}

// Home is the corner where four columns meet, and the capsule stands across all four: its ground is the highest of them.
const SPAWN_COLUMNS = [[-1, -1], [0, -1], [-1, 0], [0, 0]];

/** The ground under the spawn corner from `probe(x, z)` (Terrain.jsx getMobGroundLevel, which casts at x + 0.1, z + 0.1):
 *  the highest of the four columns, or null until every one answers above PROBE_MIN_Y (its chunk has streamed in). */
export function spawnCornerGround(probe: Probe): number | null {
  let top = -Infinity;
  for (const [x, z] of SPAWN_COLUMNS) {
    const y = probe(x, z);
    if (!answers(y)) return null;
    top = Math.max(top, y);
  }
  return top;
}

// A LIGHT STANDS ON ONE BLOCK, NOT AT A CORNER OF FOUR. A lantern's column is the lantern, its top the probe's ground there,
// so a respawn at a light rises on a column beside it, at that column's middle: the one whose ground is nearest the floor
// the light stands on (its cell's y), the four sides before the four corners on a tie. A light given without a floor (a
// shrine, as x and z) is read against its own column's ground. The light's own column answering is the proof its chunk
// is in; a column beside it that answers nothing (dug out, or across a chunk border still streaming) is passed over.
const BESIDE = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
const answers = (y: number | null | undefined, min = PROBE_MIN_Y): y is number => typeof y === 'number' && Number.isFinite(y) && y > min;

/** Where a respawn at `light` ({ x, z, y? }) stands: { x, z, y }, the middle of the column beside it and that column's
 *  ground; or null until the light's own column answers and one beside it does. */
export function besideLightGround(probe: Probe, light: Anchor): Point | null {
  const cx = Math.floor(light.x);
  const cz = Math.floor(light.z);
  const own = probe(cx, cz);
  if (own !== Infinity && !answers(own)) return null; // Infinity: a wall, and in (riseGround)
  const floor = answers(light.y, -Infinity) ? light.y : own!;
  let best: (Point & { off: number }) | null = null;
  for (const [dx, dz] of BESIDE) {
    const y = probe(cx + dx, cz + dz);
    if (!answers(y)) continue;
    const off = Math.abs(y - floor);
    if (!best || off < best.off) best = { x: cx + dx + 0.5, z: cz + dz + 0.5, y, off };
  }
  return best && { x: best.x, z: best.z, y: best.y };
}

/** The room a body needs over the floor it rises on: spawnTargetY stands its middle this far up, and half of it is over that. */
const RISE_ROOM_M = SPAWN_EYE_OFFSET + BASE_CAPSULE.halfHeight + BASE_CAPSULE.radius;

/**
 * The probe a rise at `anchor` reads its ground from: the floors its light stands on. A column's top is another place under the Ember Rift's
 * island (46 m up on it, for a shrine that stands there), in a cave or under a roof. Where no column beside the light has room for the body
 * on that floor, the tops.
 *   top, floor  the ground index's (the store's getMobGroundLevel and getMobFloor)
 */
export function riseGround(anchor: Anchor | null | undefined, top: Probe | null | undefined, floor: FloorAt | null | undefined): Probe | null | undefined {
  if (!top || !floor || anchor?.y === undefined) return top;
  const feet = anchor.y + 0.5; // smooth ground runs up to half a cell over its block
  const beside: Probe = (x, z) => floor(x, z, feet, RISE_ROOM_M);
  return besideLightGround(beside, anchor) ? beside : top;
}

/** The spawn's ground and where it stands, { x, z, y }: the origin corner's (spawnCornerGround) with no anchor, else
 *  beside the light (besideLightGround); or null until it answers. */
export function anchorGround(probe: Probe, anchor: Anchor | null | undefined): Point | null {
  if (anchor) return besideLightGround(probe, anchor);
  const y = spawnCornerGround(probe);
  return y == null ? null : { x: ORIGIN.x, z: ORIGIN.z, y };
}

// A load stands the player where they were. It waits longer than the origin's: the column may be chunks away, and the streaming starts for it only
// once the camera is there. A save that never loads falls back to the origin.
export const RESUME_PROBE_MAX_SEC = 10;

/** The ground at a loaded save's column, or null until every chunk the load fit reads (game/formFit.ts LOAD_FIT_SPAN round the saved centre) has
 *  answered: with the one across a border not back yet, the fit would stand the capsule into it.
 *   answered  whether that chunk has landed and been stepped (world/placedCellColliders.ts) */
export function resumeColumnProbe(probe: Probe, answered: Answered, r: Flat) {
  return cornersAnswer(answered, r) ? probe(r.x, r.z) : null;
}

// Whether every chunk within `span` of the centre has answered. A chunk is 16 m wide, so the corners of a square no wider lie in every chunk it touches.
// It asks for the chunks and not for the corners' ground: a column dug through the world has none.
function cornersAnswer(answered: Answered, r: Flat, span = LOAD_FIT_SPAN) {
  const sides = [-span, span];
  return sides.every((dx) => sides.every((dz) => answered?.(chunkOf(r.x + dx), chunkOf(r.z + dz))));
}

/**
 * Where a load stands the base capsule when the saved column has nothing in it, a shaft dug through the world: the middle of the nearest column with
 * ground, within FALLBACK_REACH. Null while the saved column answers, while a chunk nearer than that one may still be streaming in, or with none in reach.
 *   probe  the ground probe (Terrain.jsx getMobGroundLevel); answered  as resumeColumnProbe's; r  the saved centre
 */
export function resumeBesideEmptyColumn(probe: Probe, answered: Answered, r: Flat): Point | null {
  if (!cornersAnswer(answered, r) || answers(probe(r.x, r.z), -Infinity)) return null;
  const best = nearestAnsweringColumn(probe, r, -Infinity);
  if (!best || !cornersAnswer(answered, r, best.d) || !cornersAnswer(answered, best)) return null;
  return { x: best.x, y: best.y + BASE_CAPSULE.halfHeight + BASE_CAPSULE.radius + CONTROLLER_OFFSET, z: best.z };
}

// resume: the saved centre of the body. physicsY: the ground at that column, which only proves that its colliders exist, whatever its height: the player may
// have stood under a roof, and the seabed is deep. waitedSec, stepSec: as resolveSpawnGround's. beside: resumeBesideEmptyColumn's answer. `hold`: keep the
// body there and wait. `place`: the saved centre or the spot beside it, which the caller fits the capsule near (game/formFit.ts fitLoadedSpot).
// Neither: give up, and use the origin spawn.
export function resolveResumeSpawn(resume: Point | null | undefined, physicsY: number | null | undefined, waitedSec: number, stepSec = 0, beside: Point | null = null): { place: Point | null; hold: boolean } {
  const usable = !!resume && [resume.x, resume.y, resume.z].every(Number.isFinite) && !isVoidFall(resume.y);
  if (!usable) return { place: null, hold: false };
  if (answers(physicsY, -Infinity)) return { place: { x: resume.x, y: resume.y, z: resume.z }, hold: false };
  if (beside) return { place: beside, hold: false };
  if (waitedSec + stepSec < RESUME_PROBE_MAX_SEC - EPS) return { place: null, hold: true };
  return { place: null, hold: false };
}
