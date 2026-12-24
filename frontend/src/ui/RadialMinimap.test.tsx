// @vitest-environment jsdom
// The small map is taken down with the HUD by every pause, page and shut chest, and comes back with the land on it.
import { expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { RadialMinimap } from './RadialMinimap.tsx';
import { useGameStore } from '../store/useGameStore.tsx';

it('the land is there at once when play goes on where it stopped', () => {
  vi.useFakeTimers();
  vi.stubGlobal('Path2D', class {});
  vi.stubGlobal('ImageData', class {});
  let land = 0;
  const pen = { drawImage: () => { land += 1; } };
  HTMLCanvasElement.prototype.getContext = (() => new Proxy(pen, { get: (o, k) => (k in o ? o[k as keyof typeof pen] : () => {}), set: () => true })) as never;
  useGameStore.setState({ playerPosition: { x: 200, y: 60, z: 200 } });
  const map = render(<RadialMinimap />);
  expect(land, 'SETUP: it takes a while to sample').toBe(0);
  vi.advanceTimersByTime(3000);
  expect(land).toBeGreaterThan(0);
  map.unmount();
  land = 0;
  render(<RadialMinimap />);
  expect(land).toBeGreaterThan(0);
});
