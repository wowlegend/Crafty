// @vitest-environment jsdom
// An authored body shows only once its materials are built: render/useShadersBuilt.js waits on the renderer's
// compileAsync before it reports the body built and calls onReady, and shows at once on a renderer without one.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const three = { gl: {}, camera: {}, scene: {} };
vi.mock('@react-three/fiber', () => ({ useThree: () => three }));
const { useShadersBuilt, shadersBuiltBefore } = await import('../../src/render/useShadersBuilt.js');

beforeEach(() => { three.gl = {}; });

describe('useShadersBuilt', () => {
  it('stays hidden until compileAsync resolves, then shows and calls onReady once', async () => {
    let finish;
    three.gl.compileAsync = vi.fn(() => new Promise((r) => { finish = r; }));
    const root = { current: { name: 'body' } };
    const onReady = vi.fn();
    const { result } = renderHook(() => useShadersBuilt(root, 'model', onReady));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(three.gl.compileAsync).toHaveBeenCalledTimes(1);
    expect(three.gl.compileAsync.mock.calls[0]).toEqual([root.current, three.camera, three.scene]);
    expect(result.current).toBe(false);
    expect(onReady).not.toHaveBeenCalled();
    await act(async () => { finish(); await Promise.resolve(); await Promise.resolve(); });
    expect(result.current).toBe(true);
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it('shows even when the build fails, so a body is never lost to a shader error', async () => {
    three.gl.compileAsync = vi.fn(() => Promise.reject(new Error('link failed')));
    const onReady = vi.fn();
    const root = { current: {} };
    const { result } = renderHook(() => useShadersBuilt(root, 'model', onReady));
    await act(async () => { for (let i = 0; i < 4; i++) await Promise.resolve(); });
    expect(result.current).toBe(true);
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it('shows at once on a renderer with no compileAsync', async () => {
    const onReady = vi.fn();
    const root = { current: {} };
    const { result } = renderHook(() => useShadersBuilt(root, 'model', onReady));
    await act(async () => {});
    expect(result.current).toBe(true);
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it('draws the next body of a model that built before at once, with no build and no stand-in frame', async () => {
    three.gl.compileAsync = vi.fn(() => Promise.resolve());
    const model = { name: 'gltf' };
    expect(shadersBuiltBefore(model)).toBe(false);
    const first = renderHook(() => useShadersBuilt({ current: {} }, 'a', vi.fn(), model));
    await act(async () => { for (let i = 0; i < 4; i++) await Promise.resolve(); });
    expect(first.result.current).toBe(true);
    expect(shadersBuiltBefore(model)).toBe(true);
    const onReady = vi.fn();
    const second = renderHook(() => useShadersBuilt({ current: {} }, 'b', onReady, model));
    expect(second.result.current, 'the second body waited a frame: its caller draws the stand-in meanwhile').toBe(true);
    await act(async () => { for (let i = 0; i < 4; i++) await Promise.resolve(); });
    expect(three.gl.compileAsync).toHaveBeenCalledTimes(1);
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it('does not count a failed build as built', async () => {
    three.gl.compileAsync = vi.fn(() => Promise.reject(new Error('link failed')));
    const model = { name: 'gltf' };
    renderHook(() => useShadersBuilt({ current: {} }, 'a', vi.fn(), model));
    await act(async () => { for (let i = 0; i < 4; i++) await Promise.resolve(); });
    expect(shadersBuiltBefore(model)).toBe(false);
  });
});
