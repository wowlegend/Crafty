// shadowSchedule.ts — when the sun's shadow map is drawn again.
//
// Drawing it is drawing the land and everything that casts once more, so it is done when something it shows has changed and never for its own sake:
// three leaves a light's map alone while `shadow.autoUpdate` and `needsUpdate` are both false, and Atmosphere asks this each frame. It is due
//   - at once when the world's own shapes changed (a chunk came, was dug in or left: a placed block casts within two frames);
//   - otherwise when the map's aim turned or slid (shadowAim.ts, whole steps of both: the sun alone makes it one to three a second), when something that casts
//     came or went, or when something in the map's reach has gone as far as the map can show, a part of one of its texels (shadowCasters.ts). A monster that
//     runs asks for every one of SHADOW_MAX_HZ, the hero's breath for one or two a second, and an empty meadow for none.
import type { Point } from '../types/place.ts';

export const SHADOW_MAX_HZ = 30;
// Half a millisecond of slack so a 60 fps frame landing a hair before the 33.3 ms mark is not pushed to the next one.
const MIN_INTERVAL_MS = 1000 / SHADOW_MAX_HZ - 0.5;
/** The same where no sunlight is seen: it only has to go along with whoever walks there. */
const UNSEEN_MS = 100;

let worldEpoch = 0;
/** A chunk's mesh mounted, changed or left, or a treasure chest came or went. */
export function markShadowWorldChanged() {
  worldEpoch += 1;
}
export function shadowWorldEpoch() {
  return worldEpoch;
}

let casterEpoch = 0;
/** Something that casts came, went or changed its shape: the shadow follows, at most SHADOW_MAX_HZ. What only moves need not say so (shadowCasters.ts). */
export function markShadowCastersChanged() {
  casterEpoch += 1;
}
export function shadowCasterEpoch() {
  return casterEpoch;
}

/** When a shadow last rendered, and what it rendered then. */
export interface ShadowSchedule { lastAt: number; sun: [number, number, number] | null; cx: number; cy: number; cz: number; world: number; casters: number; way: number; renders: number }
/** The world as a shadow would be drawn of it now. */
export interface ShadowFrame {
  now: number; aim: { dir: Point; centre: Point }; worldEpoch: number; casterEpoch: number;
  /** How far what casts in it has gone in all, and how far something must go for this map to show it, metres. */
  way: number; step: number;
  /** The view it is fitted to is another. */
  turned?: boolean;
  /** No sunlight can be seen from here, so nobody sees what moves in it. */
  unseen?: boolean;
}

/** One schedule per shadowed light. */
export function createShadowSchedule(): ShadowSchedule {
  return { lastAt: -Infinity, sun: null, cx: NaN, cy: NaN, cz: NaN, world: -1, casters: -1, way: 0, renders: 0 };
}

/** What has changed since `s` last rendered: `world` for a mesh, `any` for that or anything else that moves a shadow. */
function stale(s: ShadowSchedule, f: ShadowFrame) {
  const world = f.worldEpoch !== s.world;
  const { dir, centre } = f.aim;
  const sunTurned = !s.sun || dir.x !== s.sun[0] || dir.y !== s.sun[1] || dir.z !== s.sun[2];
  const centreMoved = centre.x !== s.cx || centre.y !== s.cy || centre.z !== s.cz;
  const casters = !f.unseen && (f.casterEpoch !== s.casters || f.way - s.way >= f.step);
  return { world, any: world || sunTurned || centreMoved || casters || !!f.turned };
}

function record(s: ShadowSchedule, f: ShadowFrame) {
  s.lastAt = f.now;
  const { dir, centre } = f.aim;
  s.sun = [dir.x, dir.y, dir.z];
  s.cx = centre.x;
  s.cy = centre.y;
  s.cz = centre.z;
  s.world = f.worldEpoch;
  s.casters = f.casterEpoch;
  s.way = f.way;
  s.renders += 1;
}

/** Whether the shadow should render this frame. Records the render in `s` when it returns true. */
export function shadowDue(s: ShadowSchedule, f: ShadowFrame) {
  const { world, any } = stale(s, f);
  if (!any || (!world && f.now - s.lastAt < (f.unseen ? UNSEEN_MS : MIN_INTERVAL_MS))) return false;
  record(s, f);
  return true;
}

// THE CASCADES TAKE TURNS. All three in one frame drew every caster near the player three times over, on a crowded night 530
// of that frame's 740 draws, and none the frame after: a stutter as well as a cost. The far ones are redrawn less often,
// where a shadow is a few pixels long, and a frame draws one of them, or the nearest beside one when frames come slowly.
const CASCADE_MS = [MIN_INTERVAL_MS, 2 * MIN_INTERVAL_MS, 3 * MIN_INTERVAL_MS];

/** One schedule for each of `count` cascades, nearest first. */
export const createCascadeSchedule = (count: number) => Array.from({ length: count }, createShadowSchedule);

/**
 * Which cascades render this frame, as shadowDue's `f` for each says, into `out` (nearest first), recorded. A mesh that
 * changed is drawn into the nearest at once.
 */
export function cascadesDue(cascades: readonly ShadowSchedule[], frameOf: (i: number) => ShadowFrame, out: number[] = []) {
  out.length = 0;
  let near = 0, far = 0, farthestBehind = -1;
  cascades.forEach((s, i) => {
    const f = frameOf(i), { world, any } = stale(s, f);
    const late = !any ? 0 : world && i === 0 ? Infinity : (f.now - s.lastAt) / CASCADE_MS[i];
    if (late < 1) return;
    if (i === 0) near = late;
    else if (late > far) { far = late; farthestBehind = i; }
  });
  const slow = near >= 1.9 && near < Infinity; // two of its turns gone by: one a frame no longer keeps up
  if (near > 0 && (near >= far || slow)) out.push(0);
  if (far > 0 && (far > near || slow)) out.push(farthestBehind);
  for (const i of out) record(cascades[i], frameOf(i));
  return out;
}
