// @vitest-environment jsdom
// How long a paused world goes on being drawn, through the real FrameCap over a beat turned by hand. On a phone the PAUSED page drew the whole standing
// world sixty times a second for as long as it was up.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { CompressedTexture, RGBA_ASTC_4x4_Format, Texture } from 'three';

let queue: { id: number; fn: (t: number) => void }[] = [], now = 100_000, id = 0;
const shaders = { time: 0 }, three = { frameloop: 'demand', clock: { elapsedTime: 0, oldTime: 0 }, internal: { frames: 0 }, gl: { _nodes: { nodeFrame: shaders } } };
const advance = vi.fn();
vi.mock('@react-three/fiber', async (orig) => ({ ...(await orig<object>()), useFrame: () => {}, useThree: (pick: (s: object) => unknown) => pick({ advance, get: () => three, set: () => {} }) }));

import { FrameCap } from './FrameCap.ts';
import { createStill, hearNews, worldStands, NOW_AND_THEN_MS, SETTLES } from './stillPicture.ts';
import { canDraw, comingBack, letGo } from './letGo.ts';
import { mayGoSmall, wantPictures } from './nearPictures.ts';
import { expose, pictureAsked, takePicture } from './snapshot.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { resetInput, setActive } from '../input/inputState.ts';
import { setFriends, type Player } from '../net/players.ts';
import { whenLoaded } from '../../tests/_support/whenLoaded.js';

const PACE = 30, A_MINUTE = 60_000 / NOW_AND_THEN_MS;
/** Frames drawn in `seconds` of a sixty hertz screen. */
function drawn(seconds: number) {
  const from = advance.mock.calls.length;
  for (let i = 0; i < seconds * 60; i++) {
    now += 1000 / 60;
    const due = queue;
    queue = [];
    shaders.time += 1 / 60; // by a loop of three's own
    for (const { fn } of due) fn(now);
    vi.advanceTimersByTime(1000 / 60);
  }
  return advance.mock.calls.length - from;
}
let deaf = () => {};
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval'] });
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
afterEach(() => { cleanup(); deaf(); queue = []; setFriends([]); resetInput(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('a paused world settles and is then drawn but now and then, until something in it changes; play draws at once', () => {
  expect(drawn(3), 'in play').toBeGreaterThan(2.9 * PACE);
  setActive(false);
  expect(drawn(1.5), 'the pause begins').toBe(SETTLES);
  expect(drawn(60) / A_MINUTE, 'a minute of it').toBeCloseTo(1, 1);
  three.internal.frames = 1; // the canvas has another size
  expect(drawn(1.5)).toBe(SETTLES);
  useGameStore.getState().setShowSettings(true);
  expect(drawn(1.5)).toBe(SETTLES);
  document.dispatchEvent(new Event('visibilitychange'));
  expect(drawn(1.5)).toBe(SETTLES);
  expect(drawn(60) / A_MINUTE).toBeCloseTo(1, 1);
  useGameStore.getState().setShowSettings(false);
  setActive(true);
  expect(drawn(1), 'back in play').toBeGreaterThan(0.9 * PACE);
});

it('through a long pause whoever stands before the player keeps their pictures whole', () => {
  const steps = [256, 128, 64].map((n) => ({ width: n, height: n, data: new Uint8Array(4) })), face = new CompressedTexture(steps, 256, 256, RGBA_ASTC_4x4_Format), body = {};
  mayGoSmall(body, face, { here: () => true, drop() {}, bring: async () => {} });
  advance.mockImplementation(() => { three.internal.frames = 0; wantPictures(body); });
  drawn(1);
  setActive(false);
  drawn(90);
  expect(face.mipmaps).toHaveLength(3);
});

it('the wind and a hall\'s water go on from where they stood, and no frame is told that minutes have passed', () => {
  setActive(false);
  drawn(2);
  const told: number[] = [], ran: number[] = [];
  let was = shaders.time;
  advance.mockImplementation(() => { told.push(now - three.clock.oldTime); three.clock.oldTime = now; ran.push(shaders.time - was); was = shaders.time; });
  drawn(120);
  expect([Math.max(...told) < 20, Math.max(...ran) < 0.05], 'nor is one that is drawn now and then').toEqual([true, true]);
  setActive(true);
  drawn(1 / 60);
  expect(now - three.clock.oldTime).toBeLessThan(20);
});

it('a picture of the moment, taken from the pause, is of the very next frame, and not of one two seconds on', async () => {
  setActive(false);
  useGameStore.getState().setShowSettings(true);
  drawn(4);
  const asked: boolean[] = [];
  advance.mockImplementation(() => { three.internal.frames = 0; asked.push(pictureAsked()); expose({ getContext: () => null } as unknown as HTMLCanvasElement, {} as GPUDevice); });
  vi.spyOn(console, 'warn').mockImplementation(() => {}); // this card has no frame to give
  const taken = takePicture();
  drawn(0.1);
  expect(asked[0]).toBe(true);
  await taken;
  drawn(2);
  expect(drawn(5)).toBeLessThan(4);
});

it('what a frame writes to the store does not keep the next one coming', () => {
  advance.mockImplementation(() => useGameStore.setState({ playerPosition: { x: now, y: 0, z: 0 } }));
  setActive(false);
  drawn(2);
  expect(drawn(60) / A_MINUTE).toBeCloseTo(1, 1);
});

it('it is drawn on with a friend in it, while lost graphics and their pictures come back, and behind the painting that says the world wakes', async () => {
  setFriends([{ id: 2, self: false, alive: true, x: 0, y: 0, z: 0 } satisfies Player]);
  setActive(false);
  expect(drawn(5), 'the friend plays on').toBeGreaterThan(4.9 * PACE);
  setFriends([]);
  drawn(2);
  expect(drawn(5), 'SETUP: alone again it stands').toBeLessThan(4);
  useGameStore.setState({ graphicsLost: true });
  expect(drawn(5), 'the way back counts frames').toBeGreaterThan(4.9 * PACE);
  // The world shows again before the last of its pictures is back from the file.
  const ground = letGo(new Texture(), { here: () => false, drop() {}, bring: () => new Promise((ok) => { back = ok; }) });
  let back: (v: unknown) => void = () => {};
  canDraw(ground);
  useGameStore.setState({ graphicsLost: false });
  expect(drawn(5), 'the pictures that went with the graphics').toBeGreaterThan(4.9 * PACE);
  back(0);
  await whenLoaded(() => comingBack() === 0);
  drawn(2);
  expect(drawn(5)).toBeLessThan(4);
  useGameStore.setState({ worldWaking: true });
  expect(drawn(5), 'the world is still being made').toBeGreaterThan(4.9 * PACE);
});
