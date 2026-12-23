// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { useGameStore } from '../store/useGameStore.jsx';
import { RadialMinimap } from './RadialMinimap.jsx';

// jsdom has no 2D canvas, so its context keeps the rim's coverage as a real one would: each stroke composites over what
// is there, and only a clear of the whole canvas takes it away.
let rim;
beforeEach(() => {
  vi.useFakeTimers();
  rim = 0;
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function getContext() {
    const canvas = this;
    const ctx = new Proxy({
      clearRect(x, y, w, h) { if (x === 0 && y === 0 && w === canvas.width && h === canvas.height) rim = 0; },
      stroke() { const a = Number(/([\d.]+)\)$/.exec(ctx.strokeStyle)[1]); rim = 1 - (1 - rim) * (1 - a); },
    }, { get: (o, k) => (k in o ? o[k] : () => {}) });
    return ctx;
  });
  useGameStore.setState({ playerPosition: { x: 10, y: 60, z: 10 } });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); useGameStore.setState(useGameStore.getInitialState()); });

describe('the minimap', () => {
  it('has the same faint rim after three seconds as on its first draw', () => {
    render(<RadialMinimap />);
    const first = rim;
    expect(first, 'the first draw left no rim').toBeGreaterThan(0);
    act(() => { vi.advanceTimersByTime(3000); });
    expect(rim).toBeCloseTo(first, 6);
  });
});
