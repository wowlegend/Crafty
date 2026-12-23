import { NeutralToneMapping, type WebGLRenderer } from 'three';

/**
 * GameScene's onCreated calls this with the renderer R3F has configured. A WebGPURenderer tone maps with Neutral, the
 * operator the WebGL post chain (GameScene's PostFX, pmndrs postprocessing, WebGL only) applies, since that chain is
 * not mounted under it until the plan's step 3. It is set here and not in the factory: R3F 9.8's first configure
 * writes ACESFilmic over a factory renderer's tone mapping (no `flat` prop), and re-writes it only when `flat` changes.
 */
export function configureCreatedRenderer(gl: WebGLRenderer) {
  if (gl.isWebGPURenderer) gl.toneMapping = NeutralToneMapping;
}
