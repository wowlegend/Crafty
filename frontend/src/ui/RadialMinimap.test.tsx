// @vitest-environment jsdom
// The small map is taken down with the HUD by every pause, page and shut chest, and comes back with the land on it.
import { beforeAll, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { RadialMinimap } from './RadialMinimap.tsx';
import { useGameStore } from '../store/useGameStore.tsx';
import { getClimateSeed } from '../world/climate.ts';

/** How often land that lies round the player was drawn. */
let land = 0;
beforeAll(() => {
  vi.useFakeTimers();
  vi.stubGlobal('Path2D', class {});
  vi.stubGlobal('ImageData', class {});
  const pen = { drawImage: (_: unknown, x: number) => { land += Number(x > -1000); } };
  HTMLCanvasElement.prototype.getContext = (() => new Proxy(pen, { get: (o, k) => (k in o ? o[k as keyof typeof pen] : () => {}), set: () => true })) as never;
});

it('the land is there at once when play goes on where it stopped', () => {
  useGameStore.setState({ playerPosition: { x: 200, y: 60, z: 200 } });
  const map = render(<RadialMinimap />);
  expect(land, 'SETUP: it takes a while to sample').toBe(0);
  vi.advanceTimersByTime(3000);
  expect(land).toBeGreaterThan(0);
  map.unmount();
  land = 0;
  render(<RadialMinimap />);
  expect(land).toBeGreaterThan(0);
  cleanup();
});

it('what the land\'s worker was asked before a pause is on it after, though it answered in the pause', () => {
  const worker = Object.assign(new EventTarget(), { postMessage: vi.fn() });
  useGameStore.setState({ playerPosition: { x: 4000, y: 60, z: 4000 }, terrainWorker: worker as never });
  land = 0;
  const map = render(<RadialMinimap />);
  const [{ payload }] = worker.postMessage.mock.calls[0];
  map.unmount();
  worker.dispatchEvent(new MessageEvent('message', { data: { type: 'map_is', payload: { ...payload, seed: getClimateSeed(), data: new Uint8ClampedArray(4) } } }));
  land = 0;
  render(<RadialMinimap />);
  expect([worker.postMessage.mock.calls.length, land > 0]).toEqual([1, true]);
});
