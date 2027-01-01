import { WebGPURenderer } from 'three/webgpu';
import { terrainTextures } from '../world/terrainTextures.ts';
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
import { installSmallNumbers } from './smallNumbers.ts';
import { installPictureLoader } from './pictureLoader.ts';
import { shareSkyLight } from './skyLightNode.ts';
import { installSamePrograms } from './samePrograms.ts';
import { installFewLookUps } from './fewLookUps.ts';
import { installMirrors } from './mirrors.ts';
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
  hearLosses(renderer as unknown as Parameters<typeof hearLosses>[0]);
  await renderer.init().catch((cause: unknown) => { throw new NoDevice(String(cause), { cause }); });
  installSamePrograms(renderer);
  installFewLookUps();
  renderer.drawingPipeline = new OneWalk();
  delete (renderer.backend as unknown as { parameters: { device?: GPUDevice } }).parameters.device; // a renderer that lost its card asks for another by these
  quicken(renderer);
  drawInOnePass(renderer as unknown as Parameters<typeof drawInOnePass>[0]);
  installPictureLoader();
  shareSkyLight(renderer);
  installMirrors();
  return renderer;
}

/** Whether the page was in sight is known only as the card goes: the scene that asks (glDiagnostics.ts) may stand long after. Disposed of, the renderer ends
 *  its device itself: that is no loss, and nobody is told. */
function hearLosses(renderer: Required<Losing> & { dispose(): Promise<void> }) {
  const three = renderer.onDeviceLost, { dispose } = renderer;
  renderer.onDeviceLost = function onDeviceLost(info) { this.lostAway = !inSight(); three.call(this, info); };
  renderer.dispose = function end() { this.onDeviceLost = () => {}; return dispose.call(this); };
}

/** Safari says `destroyed`, the word for a device the page ended itself, of one that it took back (three.js issue 35903), and three passes that word over: the
 *  picture stood still for good, with the game going on behind it. */
function hearTaken(renderer: WebGPURenderer, device: GPUDevice) {
  void device.lost.then((info) => {
    if (info.reason !== 'destroyed' || (renderer.backend as unknown as { device?: GPUDevice }).device !== device) return;
    (renderer as unknown as Required<Losing>).onDeviceLost({ api: 'WebGPU', message: info.message || 'taken back', reason: info.reason, originalEvent: info });
  });
}

/** What the game puts over three's own drawing, once the backend has its device. */
function quicken(renderer: WebGPURenderer) {
  const { device } = renderer.backend as unknown as { device: GPUDevice };
  hearTaken(renderer, device);
  installHandOver(device.queue, 'userAgentData' in navigator ? device : null); // Chrome's kind alone has that word, and that line
  installSmallNumbers(renderer.backend as unknown as Parameters<typeof installSmallNumbers>[0]);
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
