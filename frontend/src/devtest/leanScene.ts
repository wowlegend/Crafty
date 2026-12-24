// leanScene.ts: DEV only: a lighter scene for play specs about the game's rules and not its look. A processor draws the whole
// world at 2 to 6 frames a second, and a spec that plays a night out runs past its time. Hiding a mesh changes only what is
// drawn: colliders, floors and the store are untouched.

import type { Camera, Object3D } from 'three';

/** What is asked of a renderer here. */
interface Drawer {
  shadowMap?: { autoUpdate?: boolean };
  userData?: { blind?: boolean; seeAgain?(): void };
  render(scene: Object3D, camera: Camera): unknown;
}

/** The scenery a rules spec never reads, by name. */
export const LEAN_PART = /^(trees$|tree-|cover|grass-|sward$|far[ -]|landmark-)/;

/** Hide every part `LEAN_PART` names under `scene` and freeze the shadow map: how many it hid now, and whether the map is frozen. */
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

/** Draw nothing: `renderer.render` keeps only what three's own does to `scene` before it draws, its matrices, which systems read
 *  after the frame. Everything else in the frame runs. Says whether it took effect, once per renderer. */
export function blindRender(renderer: Drawer | null | undefined, scene: Object3D, camera: () => Camera) {
  if (!renderer || renderer.userData?.blind) return false;
  const kept = renderer.userData = renderer.userData || {};
  kept.blind = true;
  const drawn = renderer.render;
  kept.seeAgain = () => { renderer.render = drawn; kept.blind = false; };
  renderer.render = function blindFrame() {
    if (scene.matrixWorldAutoUpdate) scene.updateMatrixWorld();
    const eye = camera();
    if (eye.parent === null && eye.matrixWorldAutoUpdate) eye.updateMatrixWorld();
  };
  return true;
}

/** Lean now and every second from now, since the trees and the far land come late; answers with the first pass. `blind` stops
 *  every draw too, and `see` starts them again (scripts/play/film.mjs draws only the frames it shoots). */
export function holdLean(scene: Object3D, renderer: Drawer | null | undefined, camera: () => Camera, { everyMs = 1000, blind = false, see = false } = {}) {
  if (see) renderer?.userData?.seeAgain?.();
  const first = applyLean(scene, renderer);
  if (!scene.userData.leanTimer) scene.userData.leanTimer = setInterval(() => applyLean(scene, renderer), everyMs);
  if (blind) blindRender(renderer, scene, camera);
  return { ...first, blind: !!renderer?.userData?.blind };
}
