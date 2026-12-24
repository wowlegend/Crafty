import { WebGPURenderer } from 'three/webgpu';
import type { Texture } from 'three';
import { terrainTextures } from '../world/terrainTextures.ts';
import { shown } from '../utils/turns.ts';
import { buildAhead } from './buildAhead.ts';
import { skyLight } from './skyLight.ts';
import { installUniformArena } from './uniformArena.ts';
import { installQuickDraws } from './quickDraws.ts';
import { installSharpTextures } from './sharpTextures.ts';
import { drawInOnePass } from './onePass.ts';
import { bringGraphicsBack } from './graphicsBack.ts';
import type { Losing } from './glDiagnostics.ts';
import { livingDevice, NoDevice } from './pageDevice.ts';
import { inSight } from './pageSight.ts';
import { restage, type StagedRenderer } from './stagedDraws.ts';
import { installLetGo } from './letGo.ts';
import { installHandOver } from './handOver.ts';
import { installPictureLoader } from './pictureLoader.ts';
import { shareSkyLight } from './skyLightNode.ts';
import { installSamePrograms } from './samePrograms.ts';
import { installStandsStill } from './standsStill.ts';
import { OneWalk } from './oneWalk.ts';

/** R3F's async `gl` factory. R3F 9.8 configures and renders the renderer as soon as the promise settles, so init() is awaited first. */
export async function createWebGPURenderer(defaults: object, options: object) {
  // Only the chain's last picture is drawn to the canvas itself (nodePostFx.tsx ChainDrawsAlone), and that needs no depth.
  // The device the page itself asked for (index.html), once: the next one is asked for by three.
  const asked = livingDevice();
  terrainTextures(); // built while the browser opens it, not after
  const device = await asked;
  delete window.__device;
  const renderer = new WebGPURenderer({ ...defaults, ...options, ...(device && { device }), depth: (defaults as { depth?: boolean }).depth ?? false });
  (renderer as unknown as { _getFallback: null })._getFallback = null; // three's own is WebGL 2, which draws a broken world: a card that is gone says so instead
  hearLosses(renderer as unknown as Required<Losing>);
  await renderer.init().catch((cause: unknown) => { throw new NoDevice(String(cause), { cause }); });
  installSamePrograms(renderer);
  installStandsStill();
  renderer.drawingPipeline = new OneWalk();
  delete (renderer.backend as unknown as { parameters: { device?: GPUDevice } }).parameters.device; // a renderer that lost its card asks for another by these
  quicken(renderer);
  drawInOnePass(renderer as unknown as Parameters<typeof drawInOnePass>[0]);
  installPictureLoader();
  shareSkyLight(renderer);
  void shown().then(() => readyMirrors(renderer));
  return renderer;
}

/** Whether the page was in sight is known only as the card goes: the scene that asks (glDiagnostics.ts) may stand long after. */
function hearLosses(renderer: Required<Losing>) {
  const three = renderer.onDeviceLost;
  renderer.onDeviceLost = function onDeviceLost(info) { this.lostAway = !inSight(); three.call(this, info); };
}

/** The first body with metal on it has three blur the sky for it, with programs of its own: built before one comes, or the card stands still for them. */
function readyMirrors(renderer: WebGPURenderer) {
  const generator = (renderer as unknown as { getPMREMGenerator(): { fromEquirectangular(sky: Texture, into?: object | null): { dispose(): void } } }).getPMREMGenerator();
  const blur = generator.fromEquirectangular, early: Texture[] = [];
  let mine: { dispose(): void } | null = null;
  const built = buildAhead(renderer, () => { mine = generator.fromEquirectangular(skyLight()); });
  // One blurred meanwhile, for a body that is here already, is blurred with programs that are not: once more when they are.
  generator.fromEquirectangular = function meanwhile(sky, into) { early.push(sky); return blur.call(this, sky, into); };
  return built.then(() => {
    generator.fromEquirectangular = blur;
    mine?.dispose();
    for (const sky of new Set(early)) sky.needsPMREMUpdate = true;
  });
}

/** What the game puts over three's own drawing, once the backend has its device. */
function quicken(renderer: WebGPURenderer) {
  installHandOver((renderer.backend as unknown as { device: GPUDevice }).device.queue);
  installUniformArena(renderer.backend as unknown as Parameters<typeof installUniformArena>[0]);
  installLetGo(renderer.backend as unknown as Parameters<typeof installLetGo>[0]);
  installQuickDraws(renderer as unknown as Parameters<typeof installQuickDraws>[0]);
  installSharpTextures(renderer);
}

/** A new device under a renderer that lost its own. False when the browser gives none. */
export const reopenWebGPU = (renderer: WebGPURenderer) => bringGraphicsBack(renderer, () => {
  quicken(renderer);
  restage(renderer as unknown as StagedRenderer);
});
