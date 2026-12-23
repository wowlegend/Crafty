// shadowSchedule — when the sun's shadow map re-renders (plan docs/superpowers/plans/2026-10-27-crafty-steady-cool.md,
// item h; refute F2).
//
// The directional light's shadow map (2048^2 at high) re-rendered EVERY frame: every terrain chunk and every caster drawn
// into it again, 60 or 120 times a second, standing still or not. three r172 skips a light whose
// `shadow.autoUpdate === false && shadow.needsUpdate === false` (renderers/webgl/WebGLShadowMap.js), so render/Atmosphere
// turns autoUpdate off and asks this schedule each frame. A render is due:
//   - IMMEDIATELY when the world's meshes changed (a chunk mounted, remeshed or left: a placed block must cast within two
//     frames; a treasure chest came or went). A tier change forces its own render (render/shadowReset.js).
//   - otherwise when the map's aim turned or moved (render/shadowAim.js: whole steps of both), or a dynamic caster is
//     present — and never more often than SHADOW_MAX_HZ.
//
// F2, with the real arc: 0.5 deg steps of the sun (mood.js sunArcDirection) are about 723 renders a cycle, whatever the
// day length; at the 480 s day (game/dayNight.js) that is about 1.5 a second. The loaded square's mobs and villagers
// make a dynamic caster present most of the time in play, so the main saving there is the 30 Hz cap — half the shadow
// renders at 60 fps; the static path pays off when no caster is loaded. The player's own hands cast no shadow (they draw
// in the viewmodel scene, render/viewmodel.js), so turning the view is not a reason to render. A moving caster's shadow
// updates at 30 Hz; a long shadow can step by up to 0.5 deg between sun steps.

export const SHADOW_MAX_HZ = 30;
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
/** The trees that cast changed with the view (render/trees/forest.js draws only those near it): a caster came or went, so the
 *  shadow renders as it does for a moving caster, at most SHADOW_MAX_HZ. */
export function markShadowCastersChanged() {
  casterEpoch += 1;
}
const MOVED_M = 0.02;
const TURNED = Math.cos((0.25 * Math.PI) / 180); // half a degree, the sun's own step, as a quaternion's dot has it
const stood = new WeakMap();
/** `o` casts a shadow and is no mob, villager, ally or pickup, which Atmosphere.jsx watches itself: a friend, a bell, a
 *  mirror. Call it each frame after posing it: the shadow follows once it has moved or turned enough to see. */
export function casterMoved(o) {
  const was = stood.get(o);
  if (was && was.position.distanceTo(o.position) < MOVED_M && Math.abs(was.quaternion.dot(o.quaternion)) > TURNED) return;
  if (was) { was.position.copy(o.position); was.quaternion.copy(o.quaternion); }
  else stood.set(o, { position: o.position.clone(), quaternion: o.quaternion.clone() });
  markShadowCastersChanged();
}
export function shadowCasterEpoch() {
  return casterEpoch;
}

/** One schedule per shadowed light. */
export function createShadowSchedule() {
  return { lastAt: -Infinity, sun: null, cx: NaN, cy: NaN, cz: NaN, world: -1, renders: 0 };
}

/**
 * Whether the shadow should render this frame. Records the render when it returns true.
 * @param {{lastAt:number, sun:number[]|null, cx:number, cy:number, cz:number, world:number, renders:number}} s  mutated
 * @param {{ now:number, aim:{dir:{x:number,y:number,z:number}, centre:{x:number,y:number,z:number}}, worldEpoch:number, dynamic:boolean }} f
 */
export function shadowDue(s, f) {
  const { dir, centre } = f.aim;
  const worldChanged = f.worldEpoch !== s.world;
  const sunTurned = !s.sun || dir.x !== s.sun[0] || dir.y !== s.sun[1] || dir.z !== s.sun[2];
  const centreMoved = centre.x !== s.cx || centre.y !== s.cy || centre.z !== s.cz;
  if (!worldChanged && !sunTurned && !centreMoved && !f.dynamic) return false;
  if (!worldChanged && f.now - s.lastAt < MIN_INTERVAL_MS) return false;
  s.lastAt = f.now;
  s.sun = [dir.x, dir.y, dir.z];
  s.cx = centre.x;
  s.cy = centre.y;
  s.cz = centre.z;
  s.world = f.worldEpoch;
  s.renders += 1;
  return true;
}
