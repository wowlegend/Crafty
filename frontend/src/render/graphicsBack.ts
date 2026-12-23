// graphicsBack.ts — a lost graphics device, opened again under the same renderer. A phone short of memory, a driver reset or
// a laptop changing cards takes the device away, and three stops for good: the way back was to reload the page. But all that
// was on the card is still in the page's memory, or can be drawn again from it. So the renderer gets a new backend and
// starts its own bookkeeping afresh: every buffer, picture and pipeline goes up again in the next frame, and the world, the
// fight and the players in it stand where they stood.
import type { WebGPURenderer } from 'three/webgpu';

/** three's renderer (r188), as far as this reaches into it. */
interface Inside {
  backend: { isWebGPUBackend?: boolean; parameters: object; constructor: new (parameters: object) => Inside['backend'] };
  info: { memory: Record<string, number>; resources: Set<unknown>; memoryMap: WeakMap<object, unknown> };
  /** Its frame counter and what it drew, both made anew by init(). */
  _animation: { dispose(): void };
  _objects: { dispose(): void };
  _isDeviceLost: boolean;
  _initialized: boolean;
  _initPromise: Promise<unknown> | null;
  _getFallback: unknown;
  _renderObjectDirect?: unknown;
}

const redraws = new Set<() => void>();
/** For a picture the card drew once and keeps: `fn` has it drawn again after the card has gone. */
export function onGraphicsBack(fn: () => void): () => void {
  redraws.add(fn);
  return () => { redraws.delete(fn); };
}

/** For a sky that surfaces mirror: three filters it on the card, and keeps the filtered one for as long as the renderer lives. */
export function mirrorAgain<T extends { needsPMREMUpdate: boolean }>(texture: T): T {
  onGraphicsBack(() => { texture.needsPMREMUpdate = true; });
  return texture;
}

/** The waits before each try. The browser's own graphics process may still be starting again. */
const TRIES_MS = [0, 300, 1000, 2500];
const wait = (ms: number) => new Promise((done) => { setTimeout(done, ms); });
/** A page in the background is given no device. */
const seen = () => new Promise<void>((done) => {
  if (document.visibilityState !== 'hidden') { done(); return; }
  const look = () => {
    if (document.visibilityState === 'hidden') return;
    document.removeEventListener('visibilitychange', look);
    done();
  };
  document.addEventListener('visibilitychange', look);
});

/** Opens a new device under `renderer`. `dress` puts back what the game adds to three. False when there is none to be had. */
export async function bringGraphicsBack(renderer: WebGPURenderer, dress: (renderer: WebGPURenderer) => void): Promise<boolean> {
  const inside = renderer as unknown as Inside;
  if (!inside.backend.isWebGPUBackend) return false; // three's WebGL 2 backend shares the canvas's one context, and that is gone
  const { parameters, constructor: Backend } = inside.backend;
  inside._getFallback = null; // the canvas is WebGPU's now, and WebGL can't have it
  // Left alone the old counter would tick on beside the new one, and what was drawn would hang on every material for good.
  inside._animation.dispose();
  inside._objects.dispose();
  for (const ms of TRIES_MS) {
    await wait(ms);
    await seen();
    inside.backend = new Backend(parameters);
    inside._initPromise = null;
    try { await renderer.init(); } catch { continue; }
    for (const k in inside.info.memory) inside.info.memory[k] = 0;
    inside.info.resources.clear();
    inside.info.memoryMap = new WeakMap();
    delete inside._renderObjectDirect; // three's own again, for the game's to be put over
    dress(renderer);
    inside._isDeviceLost = false;
    for (const again of redraws) again();
    return true;
  }
  return false;
}
