import { NeutralToneMapping } from 'three';

// Which renderer draws the world. The game's is three's WebGLRenderer. `?renderer=webgpu` opts into three's
// WebGPURenderer, which draws with WebGPU where the browser has it and with its own WebGL 2 backend where not: step 1 of
// docs/superpowers/plans/2026-12-01-webgpu-renderer-plan.md. Nothing a player opens without the flag changes.

/** PURE. 'webgpu' for exactly `renderer=webgpu` in a query string, else 'webgl'. */
export function rendererFromSearch(search) {
  return new URLSearchParams(search ?? '').get('renderer') === 'webgpu' ? 'webgpu' : 'webgl';
}

/** The page's choice, read once: the Canvas builds its renderer once, at mount. */
export const RENDERER = typeof window === 'undefined' ? 'webgl' : rendererFromSearch(window.location.search);

/**
 * R3F's async `gl` factory for the flag. three's WebGPU build is a dynamic import so it is fetched only here: the
 * default path never downloads it (vite.config.js keeps it out of the boot `three` chunk and out of the precache).
 * R3F 9.8 configures and renders the renderer as soon as the promise settles, so init() is awaited first.
 */
export async function createWebGPURenderer(defaults, options) {
  const { WebGPURenderer } = await import('three/webgpu');
  const renderer = new WebGPURenderer({ ...defaults, ...options });
  await renderer.init();
  return renderer;
}

/**
 * GameScene's onCreated calls this with the renderer R3F has configured. A WebGPURenderer tone maps with Neutral, the
 * operator the WebGL post chain (GameScene's PostFX, pmndrs postprocessing, WebGL only) applies, since that chain is
 * not mounted under it until the plan's step 3. It is set here and not in the factory: R3F 9.8's first configure
 * writes ACESFilmic over a factory renderer's tone mapping (no `flat` prop), and re-writes it only when `flat` changes.
 */
export function configureCreatedRenderer(gl) {
  if (gl.isWebGPURenderer) gl.toneMapping = NeutralToneMapping;
}
