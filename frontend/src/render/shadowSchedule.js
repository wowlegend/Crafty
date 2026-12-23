// shadowSchedule — when the sun's shadow map re-renders (plan docs/superpowers/plans/2026-10-27-crafty-steady-cool.md,
// item h; refute F2).
//
// The directional light's shadow map (2048^2 at high) re-rendered EVERY frame: every terrain chunk and every caster drawn
// into it again, 60 or 120 times a second, standing still or not. three r172 skips a light whose
// `shadow.autoUpdate === false && shadow.needsUpdate === false` (renderers/webgl/WebGLShadowMap.js), so render/Atmosphere
// turns autoUpdate off and asks this schedule each frame. A render is due:
//   - IMMEDIATELY when the world's meshes changed (a chunk mounted, remeshed or left: a placed block must cast within two
//     frames; a treasure chest came or went). A tier change forces its own render (render/shadowReset.js).
//   - otherwise when the sun has turned SUN_STEP_DEG since the LAST RENDER, the snapped frustum centre moved, or a dynamic
//     caster is present — and never more often than SHADOW_MAX_HZ.
//
// F2, with the real arc: 0.5 deg steps of the sun (mood.js sunArcDirection) are about 723 renders a cycle, whatever the
// day length; at the 480 s day (game/dayNight.js) that is about 1.5 a second. The loaded square's mobs and villagers
// make a dynamic caster present most of the time in play, so the main saving there is the 30 Hz cap — half the shadow
// renders at 60 fps; the static path pays off when no caster is loaded. The player's own hands cast no shadow (they draw
// in the viewmodel scene, render/viewmodel.js), so turning the view is not a reason to render. A moving caster's shadow
// updates at 30 Hz; a long shadow can step by up to 0.5 deg between sun steps.

export const SHADOW_MAX_HZ = 30;
export const SUN_STEP_DEG = 0.5;
const COS_STEP = Math.cos((SUN_STEP_DEG * Math.PI) / 180);
// Half a millisecond of slack so a 60 fps frame landing a hair before the 33.3 ms mark is not pushed to the next one.
const MIN_INTERVAL_MS = 1000 / SHADOW_MAX_HZ - 0.5;

let worldEpoch = 0;
/** A chunk's mesh mounted, changed or left, or a treasure chest came or went (world/Terrain.jsx). */
export function markShadowWorldChanged() {
  worldEpoch += 1;
}
export function shadowWorldEpoch() {
  return worldEpoch;
}

let casterEpoch = 0;
/** The trees drawn changed with the view (render/TreeField.jsx draws only those near it): a caster came or went, so the
 *  shadow renders as it does for a moving caster, at most SHADOW_MAX_HZ. */
export function markShadowCastersChanged() {
  casterEpoch += 1;
}
export function shadowCasterEpoch() {
  return casterEpoch;
}

/** One schedule per shadowed light. */
export function createShadowSchedule() {
  return { lastAt: -Infinity, sun: null, cx: NaN, cy: NaN, cz: NaN, world: -1, renders: 0 };
}

/** What has changed since `s` last rendered: `world` for a mesh, `any` for that or anything else that moves a shadow. */
function stale(s, f) {
  const world = f.worldEpoch !== s.world;
  const sunTurned = !s.sun || s.sun[0] * f.sunDir[0] + s.sun[1] * f.sunDir[1] + s.sun[2] * f.sunDir[2] <= COS_STEP;
  const centreMoved = f.centre.x !== s.cx || (f.centre.y ?? 0) !== s.cy || f.centre.z !== s.cz;
  return { world, any: world || sunTurned || centreMoved || f.dynamic };
}

function record(s, f) {
  s.lastAt = f.now;
  s.sun = [f.sunDir[0], f.sunDir[1], f.sunDir[2]];
  s.cx = f.centre.x;
  s.cy = f.centre.y ?? 0;
  s.cz = f.centre.z;
  s.world = f.worldEpoch;
  s.renders += 1;
}

/**
 * Whether the shadow should render this frame. Records the render when it returns true.
 * @param {{lastAt:number, sun:number[]|null, cx:number, cy:number, cz:number, world:number, renders:number}} s  mutated
 * @param {{ now:number, sunDir:number[], centre:{x:number,y?:number,z:number}, worldEpoch:number, dynamic:boolean }} f
 *   sunDir is a unit vector; centre is the snapped frustum centre.
 */
export function shadowDue(s, f) {
  const { world, any } = stale(s, f);
  if (!any || (!world && f.now - s.lastAt < MIN_INTERVAL_MS)) return false;
  record(s, f);
  return true;
}

// THE CASCADES TAKE TURNS. All three in one frame drew every caster near the player three times over, on a crowded night 530
// of that frame's 740 draws, and none the frame after: a stutter as well as a cost. The far ones are redrawn less often,
// where a shadow is a few pixels long, and a frame draws one of them, or the nearest beside one when frames come slowly.
const CASCADE_MS = [MIN_INTERVAL_MS, 2 * MIN_INTERVAL_MS, 3 * MIN_INTERVAL_MS];

/** One schedule for each of `count` cascades, nearest first. */
export const createCascadeSchedule = (count) => Array.from({ length: count }, createShadowSchedule);

/**
 * Which cascades render this frame, as shadowDue's `f` for each says, into `out` (nearest first), recorded. A mesh that
 * changed is drawn into the nearest at once.
 * @param {ReturnType<typeof createCascadeSchedule>} cascades
 * @param {(i: number) => Parameters<typeof shadowDue>[1]} frameOf
 * @param {number[]} out
 */
export function cascadesDue(cascades, frameOf, out = []) {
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
