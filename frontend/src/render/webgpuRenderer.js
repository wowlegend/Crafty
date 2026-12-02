import { WebGPURenderer } from 'three/webgpu';

/**
 * R3F's async `gl` factory under `?renderer=webgpu` (render/rendererBackend.js). GameScene imports this module
 * dynamically, so it and three's WebGPU build are fetched only under the flag (vite.config.js keeps the build out of the
 * boot `three` chunk and out of the precache). R3F 9.8 configures and renders the renderer as soon as the promise
 * settles, so init() is awaited first.
 */
export async function createWebGPURenderer(defaults, options) {
  const renderer = new WebGPURenderer({ ...defaults, ...options });
  await renderer.init();
  return renderer;
}
