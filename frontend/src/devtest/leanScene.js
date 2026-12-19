// leanScene.js: a DEV-only lighter scene for e2e specs whose subject is the game's rules, not its look.
//
// CI's software rasteriser draws a world frame of about 440,000 triangles at 2 to 6 frames a second, and one CI
// processor runs it at half that, where specs that watch a night play out run past their budgets
// (REVIEW:ci:shard-headroom). A frame's vertex work is CPU work there. The parts hidden here draw scenery nothing in
// such a spec reads: the trees (drawn twice, once into the sun's shadow map), the far field, the horizon and the far
// landmarks. Hiding a mesh changes only what is drawn: colliders, mob floors, raycasts against Rapier and the store
// are untouched. The shadow map keeps the last one drawn instead of redrawing every caster each frame.

/** Names of the scenery a rules spec never reads (render/TreeField.jsx, world/FarField.jsx, world/LandmarkField.jsx). */
export const LEAN_PART = /^(trees-|far-field$|far-horizon$|landmark-field$)/;

/**
 * Hide every part `LEAN_PART` names under `scene` and freeze `renderer`'s shadow map. Returns how many parts it hid
 * now (a part already hidden is not counted again) and whether the shadow map is frozen.
 */
export function applyLean(scene, renderer) {
  let hidden = 0;
  scene?.traverse((o) => {
    if (o.visible && LEAN_PART.test(o.name || '')) {
      o.visible = false;
      hidden += 1;
    }
  });
  const shadows = renderer?.shadowMap;
  if (shadows && 'autoUpdate' in shadows) shadows.autoUpdate = false;
  return { hidden, shadowsFrozen: !!shadows && shadows.autoUpdate === false };
}

/**
 * Lean now and once a second after, since the trees and the far field mount lazily once the world streams; returns
 * the first pass's result. Calling it again keeps the one timer.
 */
export function holdLean(scene, renderer, everyMs = 1000) {
  const first = applyLean(scene, renderer);
  if (!scene.userData.leanTimer) scene.userData.leanTimer = setInterval(() => applyLean(scene, renderer), everyMs);
  return first;
}
