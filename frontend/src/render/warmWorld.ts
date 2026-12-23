// warmWorld.js — the world's shaders, built behind the title a few milliseconds a frame. three builds a material's program
// inside the first draw that needs it, so the world's first frame built all of them at once: a third of a second on a fast
// machine with nothing on the page answering, and every model that came later cost another. While the title covers the
// canvas nobody sees its frames, so a frame that would meet a new material waits here until the renderer's compileAsync,
// which gives the main thread back every 8 ms, has built it. Play is never held: the moment the title goes, frames draw.

import type { Camera, Material, Object3D, RenderTarget, Scene } from 'three';
import type { MRTNode } from 'three/webgpu';

/** three's WebGPURenderer, as far as this reaches into it. */
interface Precompiling {
  opaque: boolean;
  transparent: boolean;
  getRenderTarget(): RenderTarget | null;
  setRenderTarget(target: RenderTarget | null): unknown;
  getMRT(): MRTNode | null;
  setMRT(mrt: MRTNode | null): unknown;
  compileAsync(scene: Object3D, camera: Camera): Promise<unknown>;
  /** three's own, on the class: it runs each time the build gives the thread back. */
  _finishPreCompile?(): void;
}
/** How a pass draws. */
interface DrawState { target: RenderTarget | null; mrt: MRTNode | null; opaque?: boolean; transparent?: boolean }
/** The world's pass (render/nodePostFx.jsx WorldAndHandsPassNode), as far as its programs depend on it. */
interface WorldPass {
  scene: Scene & { backgroundNode?: unknown };
  camera: Camera;
  renderTarget: RenderTarget;
  opaque: boolean;
  transparent: boolean;
  transparentMRT: MRTNode | null;
  getMRT(): MRTNode | null;
  viewmodel: { hands: Object3D; scene: Object3D; camera: Camera };
}

/**
 * Runs compileAsync with the renderer set to draw as `state` says, and leaves the renderer as it was: at once, and each
 * time three gives the thread back. compileAsync (three r187) restores between its slices what it found when it was called,
 * which is `state`, so a frame drawn meanwhile would draw its full-screen passes into the world's four targets.
 */
async function compileUnder(renderer: Precompiling, state: DrawState, scene: Object3D, camera: Camera) {
  const target = renderer.getRenderTarget(), mrt = renderer.getMRT();
  const { opaque, transparent } = renderer;
  const finish = renderer._finishPreCompile;
  const rest = () => { renderer.setRenderTarget(target); renderer.setMRT(mrt); };
  renderer._finishPreCompile = function finishAndRest() { finish?.call(this); rest(); };
  let built;
  renderer.setRenderTarget(state.target);
  renderer.setMRT(state.mrt);
  renderer.opaque = state.opaque ?? true;
  renderer.transparent = state.transparent ?? true;
  try {
    built = renderer.compileAsync(scene, camera);
  } finally {
    rest();
    renderer.opaque = opaque;
    renderer.transparent = transparent;
  }
  try {
    await built;
  } finally {
    delete renderer._finishPreCompile; // the class's own again
  }
}

// One build at a time: two would each restore the renderer to what the other gave it.
let last: Promise<unknown> = Promise.resolve();
/** Builds every program the world's pass (render/nodePostFx.jsx WorldAndHandsPassNode) would build in its next draw. */
export function compileWorld(renderer: Precompiling, world: WorldPass) {
  const build = last.then(() => compilePasses(renderer, world));
  last = build.catch(() => {});
  return build;
}

async function compilePasses(renderer: Precompiling, world: WorldPass) {
  const { scene, camera, renderTarget: target } = world;
  const mrt = world.getMRT();
  await compileUnder(renderer, { target, mrt, opaque: world.opaque, transparent: world.transparent }, scene, camera);
  if (world.transparentMRT !== null) {
    const { background, backgroundNode } = scene;
    scene.background = null; // as drawTransparents draws: the sky is the opaque draw's
    scene.backgroundNode = null;
    const built = compileUnder(renderer, { target, mrt: world.transparentMRT, opaque: false }, scene, camera);
    scene.background = background;
    scene.backgroundNode = backgroundNode;
    await built;
  }
  const { hands, scene: handScene, camera: handCamera } = world.viewmodel;
  if (hands.children.length > 0) await compileUnder(renderer, { target, mrt }, handScene, handCamera);
}

/**
 * The gate a frame passes before it draws: `hold(covered)` is true while the frame should wait. `compile()` resolves once
 * what `scene` shows is built; it is asked again each time the scene shows a material no frame has drawn.
 */
export function createWarmGate(scene: Object3D, compile: () => Promise<unknown>) {
  const drawn = new WeakSet<Material>();
  let building = false;
  const meetsNew = () => {
    let found = false;
    scene.traverseVisible((o: Object3D & { material?: Material | Material[] }) => {
      if (!o.material) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (!drawn.has(m)) { drawn.add(m); found = true; }
    });
    return found;
  };
  return {
    hold(covered: boolean) {
      if (!covered) return false;
      if (!building && meetsNew()) {
        building = true;
        // A build that fails is the draw's to report: it builds the same program again.
        Promise.resolve().then(compile).catch(() => {}).finally(() => { building = false; });
      }
      return building;
    },
  };
}
