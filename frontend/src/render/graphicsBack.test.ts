import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { bringGraphicsBack, onGraphicsBack } from './graphicsBack.ts';

class Backend { isWebGPUBackend = true; device = {}; parameters: object; constructor(parameters: object) { this.parameters = parameters; } }
function lostRenderer(opens: (backend: Backend) => boolean) {
  const own = () => 'the game\'s';
  const renderer = {
    backend: new Backend({ alpha: false }), _isDeviceLost: true, _initPromise: Promise.resolve(), _getFallback: () => {}, _renderObjectDirect: own,
    info: { memory: { textures: 7, total: 900 }, resources: new Set([1]), memoryMap: new WeakMap() },
    _animation: { dispose: vi.fn() }, _objects: { dispose: vi.fn() },
    async init() { if (!opens(this.backend)) throw new Error('no adapter'); },
  };
  return renderer;
}
const bring = (r: ReturnType<typeof lostRenderer>, dress: () => void) => bringGraphicsBack(r as never, dress);

beforeEach(() => { vi.stubGlobal('document', { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} }); vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('a lost graphics device', () => {
  it('is opened again under the same renderer, with the game\'s own drawing put back over three\'s', async () => {
    const r = lostRenderer(() => true), first = r.backend;
    const redraw = vi.fn(), stop = onGraphicsBack(redraw);
    const dress = vi.fn(() => {
      expect(r).not.toHaveProperty('_renderObjectDirect');
      expect(r._isDeviceLost, 'a frame drew before the renderer was whole').toBe(true);
    });
    const done = bring(r, dress);
    await vi.runAllTimersAsync();
    expect(await done).toBe(true);
    stop();
    expect(r.backend).not.toBe(first);
    expect(r.backend.parameters).toBe(first.parameters);
    expect(r._isDeviceLost).toBe(false);
    expect(r._objects.dispose, 'what the lost card drew hangs on every material').toHaveBeenCalledOnce();
    expect(r._animation.dispose, 'the old frame counter ticks on beside the new one').toHaveBeenCalledOnce();
    expect(r._getFallback, 'WebGL would be given a canvas that is WebGPU\'s').toBeNull();
    expect(r.info.memory).toEqual({ textures: 0, total: 0 });
    expect(r.info.resources.size, 'what the lost card held is still counted').toBe(0);
    expect(dress).toHaveBeenCalledOnce();
    expect(redraw, 'a picture the card drew once was not asked for again').toHaveBeenCalledOnce();
  });

  it('is asked for again while the browser starts its graphics afresh, and given up after a few seconds', async () => {
    let asks = 0;
    const late = lostRenderer(() => ++asks === 3);
    const back = bring(late, () => {});
    await vi.runAllTimersAsync();
    expect(await back).toBe(true);
    const never = lostRenderer(() => false);
    const gone = bring(never, () => {});
    await vi.runAllTimersAsync();
    expect(await gone).toBe(false);
    expect(never._isDeviceLost).toBe(true);
  });
});
