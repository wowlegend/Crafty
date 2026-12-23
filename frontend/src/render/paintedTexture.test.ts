// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { PaintedTexture } from './paintedTexture.ts';

afterEach(() => { vi.restoreAllMocks(); });

describe('a painted texture', () => {
  it('holds what the canvas shows, its lowest row first', () => {
    const rows = new Uint8ClampedArray([1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3]);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({ getImageData: () => ({ data: rows.slice() }) }) as never);
    const t = new PaintedTexture(1, 3), was = t.version;
    t.take();
    expect([...(t.image.data as Uint8Array)]).toEqual([3, 3, 3, 3, 2, 2, 2, 2, 1, 1, 1, 1]);
    expect([t.image.width, t.image.height]).toEqual([1, 3]);
    expect(t.version).toBeGreaterThan(was);
  });
});
