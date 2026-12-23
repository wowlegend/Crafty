// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { useHeldModel } from '../../src/render/playerRender.jsx';
import { whenLoaded } from '../_support/whenLoaded.js';

const failing = (times) => {
  const load = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockResolvedValue(/** @type {any} */ ({ scene: { traverse() {} }, animations: [] }));
  for (let i = 0; i < times; i++) load.mockRejectedValueOnce(new Error('timed out'));
  return load;
};
const clock = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe('a hand or a weapon that failed to download', () => {
  it('is asked for again until it comes, and no more after', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    clock();
    const load = failing(2);
    const { result } = renderHook(() => useHeldModel('/hand-a.glb'));
    expect(await whenLoaded(() => load.mock.calls.length)).toBe(1);
    expect(result.current).toBeNull();
    for (let i = 0; i < 20 && !result.current; i++) await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(result.current?.url, 'the player has no hand until a reload').toBe('/hand-a.glb');
    await act(async () => { await vi.advanceTimersByTimeAsync(120000); });
    expect(load).toHaveBeenCalledTimes(3);
  });

  it('is not asked for once another is in the hand', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    clock();
    const load = failing(1);
    const { result, rerender } = renderHook(({ url }) => useHeldModel(url), { initialProps: { url: '/old.glb' } });
    expect(await whenLoaded(() => load.mock.calls.length)).toBe(1);
    await act(async () => {});
    rerender({ url: '/new.glb' });
    await act(async () => { await vi.advanceTimersByTimeAsync(120000); });
    expect(result.current?.url).toBe('/new.glb');
    expect(load.mock.calls.flat()).toEqual(['/old.glb', '/new.glb']);
  });
});
