// The hands' pass in the WebGL post chain (render/postChain.jsx), apart from render/viewmodel.ts because pmndrs postprocessing
// comes with it: under WebGPU the hands are drawn by render/nodePostFx.jsx, and that page downloads none of this.
import { RenderPass, type EffectComposer, type Pass } from 'postprocessing';
import type { Camera, Object3D, Scene, WebGLRenderer, WebGLRenderTarget } from 'three';
import { getViewmodel } from './viewmodel.ts';

/**
 * Draws the viewmodel scene over the composer's input buffer: no clear pass and no background, and the renderer's
 * autoClear off for the draw, because R3F's composer turns autoClear ON around composer.render (its `autoClear` prop
 * defaults to true) and three would then clear the world before drawing the hands. With `hands` given and empty (the
 * lookbook, capture, no Player) it draws nothing; the composer's depth copy after it still runs, as the frame's one.
 */
export class ViewmodelPass extends RenderPass {
  hands: Object3D | null;
  constructor(scene: Scene, camera: Camera, hands: Object3D | null = null) {
    super(scene, camera);
    this.name = 'ViewmodelPass';
    this.hands = hands;
    this.clearPass.enabled = false;
    this.ignoreBackground = true;
    // RenderPass.render turns the shadow map's autoUpdate off for the draw and restores it after.
    this.skipShadowMapUpdate = true;
    // After this pass the composer copies the depth buffer into the stable depth texture (postprocessing 6.39.5
    // EffectComposer.render, blitDepthBuffer), which GodRays copies under its light pass so the sun is drawn only where
    // nothing nearer stands (GodRaysEffect.update). With the hands in that copy, a gauntlet in front of the sun hides it.
    // The world's RenderPass, just before, is kept from copying too (oneDepthCopy).
    this.needsDepthBlit = true;
  }

  override render(renderer: WebGLRenderer, inputBuffer: WebGLRenderTarget, outputBuffer: WebGLRenderTarget, deltaTime?: number, stencilTest?: boolean) {
    if (this.hands && this.hands.children.length === 0) return;
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    try {
      super.render(renderer, inputBuffer, outputBuffer, deltaTime, stencilTest);
    } finally {
      renderer.autoClear = autoClear;
    }
  }
}

/**
 * One depth copy a frame. The composer copies the depth buffer after every pass that sets needsDepthBlit, and the
 * world's RenderPass sets it as ViewmodelPass does, so with GodRays mounted the world's copy is overwritten by the one
 * after the hands. While `pass` is enabled and follows a RenderPass directly, that RenderPass does not copy; in
 * any other arrangement it copies again. Returns whether it changed anything. Called each frame by render/postFx.jsx.
 */
export function oneDepthCopy(composer: Pick<EffectComposer, 'passes'> | null | undefined, pass: Pass) {
  const passes = composer && composer.passes;
  if (!passes) return false;
  const i = passes.indexOf(pass);
  let changed = false;
  for (let j = 0; j < passes.length; j++) {
    const p = passes[j];
    if (!(p instanceof RenderPass) || p === pass) continue;
    const copies = !(pass.enabled && i === j + 1);
    if (p.needsDepthBlit !== copies) { p.needsDepthBlit = copies; changed = true; }
  }
  return changed;
}

/** The one pass, made the first time the WebGL chain asks and kept on the viewmodel. */
export function viewmodelPass() {
  const vm = getViewmodel();
  vm.pass ??= new ViewmodelPass(vm.scene, vm.camera, vm.hands);
  return vm.pass;
}
