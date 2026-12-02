import { NeutralToneMapping } from 'three';

// Which renderer draws the world. The game's is three's WebGLRenderer. `?renderer=webgpu` opts into three's
// WebGPURenderer, which draws with WebGPU where the browser has it and with its own WebGL 2 backend where not: step 1 of
// docs/superpowers/plans/2026-12-01-webgpu-renderer-plan.md. Nothing a player opens without the flag changes. This module
// loads at boot, so it holds only the flag; the factory is render/webgpuRenderer.js, fetched under the flag alone.

/** PURE. True for exactly `renderer=webgpu` in a query string. */
export function isWebGPUSearch(search) {
  return /[?&]renderer=webgpu(?:&|$)/.test(search ?? '');
}

/** The page's choice, read once: the Canvas builds its renderer once, at mount. */
export const WEBGPU = typeof window !== 'undefined' && isWebGPUSearch(window.location.search);

/**
 * GameScene's onCreated calls this with the renderer R3F has configured. A WebGPURenderer tone maps with Neutral, the
 * operator the WebGL post chain (GameScene's PostFX, pmndrs postprocessing, WebGL only) applies, since that chain is
 * not mounted under it until the plan's step 3. It is set here and not in the factory: R3F 9.8's first configure
 * writes ACESFilmic over a factory renderer's tone mapping (no `flat` prop), and re-writes it only when `flat` changes.
 */
export function configureCreatedRenderer(gl) {
  if (gl.isWebGPURenderer) gl.toneMapping = NeutralToneMapping;
}
