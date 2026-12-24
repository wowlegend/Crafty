// @vitest-environment jsdom
import 'three';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { useGameStore } from '../../src/store/useGameStore.jsx';

// The land can be ready before the player presses Start. The real App, with only the 3D scene stubbed.
vi.mock('../../src/render/rendererBackend.ts', () => ({ cardFound: Promise.resolve(true) }));
vi.mock('../../src/GameScene', () => ({ GameScene: () => null }));

const asks = vi.fn();
beforeEach(() => {
  asks.mockClear();
  localStorage.setItem('crafty_onboarded', '1');
  window.HTMLMediaElement.prototype.play = () => Promise.resolve();
  window.HTMLMediaElement.prototype.pause = () => {};
  useGameStore.setState({ requestPointerLock: asks, isSpawnChunkLoaded: false, gameStarted: false });
});
afterEach(() => { cleanup(); });

const landReady = async () => {
  const App = (await import('../../src/App.jsx')).default;
  render(<App />);
  act(() => { useGameStore.setState({ isSpawnChunkLoaded: true, worldDrawn: true }); });
  await act(() => new Promise((r) => { setTimeout(r, 250); }));
};

it('land ready behind the title asks for no pointer: nobody has pressed Start', async () => {
  await landReady();
  expect(useGameStore.getState().isSpawnChunkLoaded).toBe(true);
  expect(asks).not.toHaveBeenCalled();
});

it('land ready after Start asks for it', async () => {
  useGameStore.setState({ gameStarted: true });
  await landReady();
  expect(asks).toHaveBeenCalledTimes(1);
});
