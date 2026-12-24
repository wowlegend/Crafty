// A graphics card made of the processor, for a browser on a machine that has none (GitHub's Linux machines): Chromium's own SwiftShader, through WebGPU,
// which is how the game draws (render/rendererBackend.ts). It takes seconds a frame, so what plays on it plays with nothing drawn (noPicture.js)
// and draws only where a picture is asked for.
import { dirname, join } from 'node:path';
import { chromium } from '@playwright/test';

/** Playwright's launch options for it. The full Chromium, not the headless shell, which has no such card. */
export function softCard({ executablePath = chromium.executablePath() } = {}) {
  const home = dirname(executablePath);
  return {
    executablePath,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan'],
    env: { ...process.env, VK_ICD_FILENAMES: join(home, 'vk_swiftshader_icd.json'), LD_LIBRARY_PATH: home }, // without the first it loses its device
  };
}

/** IN THE PAGE, before its own scripts, and alone, since it is handed over as text. The game takes no card that says it is only a stand-in, so this one
 *  does not say so; and it packs no pictures, which takes it seconds a model (render/packPictures.ts). */
export function takeSoftCard() {
  if (!window.GPUAdapter) return;
  Object.defineProperty(GPUAdapterInfo.prototype, 'isFallbackAdapter', { get: () => false });
  const { get } = Object.getOwnPropertyDescriptor(GPUAdapter.prototype, 'features');
  Object.defineProperty(GPUAdapter.prototype, 'features', { get() { return new Set([...get.call(this)].filter((f) => !f.startsWith('texture-compression'))); } });
}
