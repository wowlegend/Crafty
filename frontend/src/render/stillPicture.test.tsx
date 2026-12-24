// @vitest-environment jsdom
// How long a paused world goes on being drawn, through the real FrameCap over a beat turned by hand. On a phone the PAUSED page drew the whole standing
// world sixty times a second for as long as it was up.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';

let queue: { id: number; fn: (t: number) => void }[] = [], now = 100_000, id = 0;
const three = { frameloop: 'demand', clock: { elapsedTime: 0, oldTime: 0 }, internal: { frames: 0 } };
const advance = vi.fn();
vi.mock('@react-three/fiber', async (orig) => ({ ...(await orig<object>()), useFrame: () => {}, useThree: (pick: (s: object) => unknown) => pick({ advance, get: () => three, set: () => {} }) }));

import { FrameCap } from './FrameCap.ts';
import { createStill, hearNews, worldStands, SETTLES } from './stillPicture.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { resetInput, setActive } from '../input/inputState.ts';
import { setFriends, type Player } from '../net/players.ts';

const PACE = 30;
/** Frames drawn in `seconds` of a sixty hertz screen. */
function drawn(seconds: number) {
  const from = advance.mock.calls.length;
  for (let i = 0; i < seconds * 60; i++) {
    now += 1000 / 60;
    const due = queue;
    queue = [];
    for (const { fn } of due) fn(now);
  }
  return advance.mock.calls.length - from;
}
let deaf = () => {};
beforeEach(() => {
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.stubGlobal('requestAnimationFrame', (fn: (t: number) => void) => { queue.push({ id: ++id, fn }); return id; });
  vi.stubGlobal('cancelAnimationFrame', (gone: number) => { queue = queue.filter((e) => e.id !== gone); });
  advance.mockReset().mockImplementation(() => { three.internal.frames = 0; });
  useGameStore.setState({ ...useGameStore.getInitialState(), gameStarted: true, isAlive: true, worldDrawn: true, isSpawnChunkLoaded: true }, true);
  setActive(true);
  const still = createStill(worldStands);
  deaf = hearNews(still);
  render(<FrameCap fps={PACE} active still={still} />);
});
afterEach(() => { cleanup(); deaf(); queue = []; setFriends([]); resetInput(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('a paused world settles and is then drawn no more, until something in it changes; play draws at once', () => {
  expect(drawn(3), 'in play').toBeGreaterThan(2.9 * PACE);
  setActive(false);
  expect(drawn(10), 'the pause begins').toBe(SETTLES);
  expect(drawn(60), 'a minute of it').toBe(0);
  three.internal.frames = 1; // the canvas has another size
  expect(drawn(10)).toBe(SETTLES);
  useGameStore.getState().setShowSettings(true);
  expect(drawn(10)).toBe(SETTLES);
  document.dispatchEvent(new Event('visibilitychange'));
  expect(drawn(10)).toBe(SETTLES);
  expect(drawn(10)).toBe(0);
  useGameStore.getState().setShowSettings(false);
  setActive(true);
  expect(drawn(1), 'back in play').toBeGreaterThan(0.9 * PACE);
});

it('the wind goes on from where it stood, and no frame is told that minutes have passed', () => {
  setActive(false);
  drawn(2);
  const from = three.clock.oldTime = now;
  drawn(120);
  expect(three.clock.oldTime, 'nothing is drawn, so nothing is told').toBe(from);
  setActive(true);
  drawn(1 / 60);
  expect(now - three.clock.oldTime).toBeLessThan(20);
});

it('what a frame writes to the store does not keep the next one coming', () => {
  advance.mockImplementation(() => useGameStore.setState({ playerPosition: { x: now, y: 0, z: 0 } }));
  setActive(false);
  drawn(2);
  expect(drawn(10)).toBe(0);
});

it('it is drawn on with a friend in it, while lost graphics come back, and behind the painting that says the world wakes', () => {
  setFriends([{ id: 2, self: false, alive: true, x: 0, y: 0, z: 0 } satisfies Player]);
  setActive(false);
  expect(drawn(5), 'the friend plays on').toBeGreaterThan(4.9 * PACE);
  setFriends([]);
  drawn(2);
  expect(drawn(5), 'SETUP: alone again it stands').toBe(0);
  useGameStore.setState({ graphicsLost: true });
  expect(drawn(5), 'the way back counts frames').toBeGreaterThan(4.9 * PACE);
  useGameStore.setState({ graphicsLost: false, worldWaking: true });
  expect(drawn(5), 'the world is still being made').toBeGreaterThan(4.9 * PACE);
});
