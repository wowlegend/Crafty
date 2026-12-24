// leanScene.ts: a DEV-only lighter scene for e2e specs whose subject is the game's rules, not its look.
//
// CI's software rasteriser draws a world frame of about 440,000 triangles at 2 to 6 frames a second, and one CI
// processor runs it at half that, where specs that watch a night play out run past their budgets
// (REVIEW:ci:shard-headroom). A frame's vertex work is CPU work there. The parts hidden here draw scenery nothing in
// such a spec reads: the trees (drawn twice, once into the sun's shadow map), the far field, the horizon and the far
// landmarks. Hiding a mesh changes only what is drawn: colliders, mob floors, raycasts against Rapier and the store
// are untouched. The shadow map keeps the last one drawn instead of redrawing every caster each frame.

import type { Camera, Object3D } from 'three';

/** What is asked of a renderer here. */
interface Drawer {
  shadowMap?: { autoUpdate?: boolean };
  userData?: { blind?: boolean; seeAgain?(): void };
  render(scene: Object3D, camera: Camera): unknown;
  getRenderTarget?(): unknown;
}

/** The scenery a rules spec never reads, by name (render/trees/treePainter.ts, CoverProps.tsx, GroundCover.tsx, LandmarkModels.tsx, world/FarLand.tsx, FarTreesView.tsx). */
export const LEAN_PART = /^(trees$|tree-|cover|grass-|sward$|far[ -]|landmark-)/;

/**
 * Hide every part `LEAN_PART` names under `scene` and freeze `renderer`'s shadow map. Returns how many parts it hid
 * now (a part already hidden is not counted again) and whether the shadow map is frozen.
 */
export function applyLean(scene: Object3D | null | undefined, renderer: Drawer | null | undefined) {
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
 * Draw nothing: `renderer.render` keeps only what three's own render does to `scene` before it draws, every world matrix (a camera's update sets its
 * inverse), so a system that reads a matrix after the frame reads the value it would have, and no draw call is made. What the game asks the renderer to
 * draw is the last pass of its chain (render/nodePostFx.tsx), which would draw the scene on its way. For a spec that reads no pixel and no draw: the
 * frame loop, the store, Rapier and every useFrame still run. Returns whether it took effect (once per renderer). `aside`: what is drawn once and kept, into a
 * picture of its own (the clouds, the far trees), is drawn all the same: a film that sees again later would show it empty.
 */
export function blindRender(renderer: Drawer | null | undefined, scene: Object3D, camera: () => Camera, { aside = false } = {}) {
  if (!renderer || renderer.userData?.blind) return false;
  const kept = renderer.userData = renderer.userData || {};
  kept.blind = true;
  const drawn = renderer.render;
  kept.seeAgain = () => { renderer.render = drawn; kept.blind = false; };
  renderer.render = function blindFrame(...what: unknown[]) {
    if (aside && what[0] !== scene && renderer.getRenderTarget?.()) { drawn.apply(renderer, what as Parameters<typeof drawn>); return; }
    if (scene.matrixWorldAutoUpdate) scene.updateMatrixWorld();
    const eye = camera();
    if (eye.parent === null && eye.matrixWorldAutoUpdate) eye.updateMatrixWorld();
  };
  return true;
}

/**
 * Lean now and once a second after, since the trees and the far field mount lazily once the world streams; returns
 * the first pass's result. Calling it again keeps the one timer. `blind` also stops every draw (blindRender), and `see`
 * starts them again (scripts/play/film.mjs draws only the frames it shoots).
 */
export function holdLean(scene: Object3D, renderer: Drawer | null | undefined, camera: () => Camera, { everyMs = 1000, blind = false, see = false } = {}) {
  if (see) renderer?.userData?.seeAgain?.();
  const first = applyLean(scene, renderer);
  if (!scene.userData.leanTimer) scene.userData.leanTimer = setInterval(() => applyLean(scene, renderer), everyMs);
  if (blind) blindRender(renderer, scene, camera);
  return { ...first, blind: !!renderer?.userData?.blind };
}
