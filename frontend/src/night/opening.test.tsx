// @vitest-environment jsdom
// A new player's wait for the opening film, with the real curtain, clock and film: it begins behind the curtain, or not at all.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';

const model = vi.hoisted(() => ({ asked: 0 }));
vi.mock('../render/heroBody.tsx', async (real) => ({ ...await real<object>(), heroHere: () => true }));
vi.mock('../dragon/model.ts', () => ({ loadDragonModel: async () => { model.asked++; return null; }, dragonModel: () => null, DRAGON_MODEL_URL: '' }));

/** Start is pressed, and nothing has come in yet: `nightComes` is the night's part, `ring` the missions' and the dragon. */
async function start() {
  const [{ useGameStore }, { Curtain }, { opening }, { ringShown }, { endShot }, clock, input, { setActive }] = await Promise.all([
    import('../store/useGameStore.tsx'), import('../ui/Curtain.tsx'), import('./opening.ts'), import('../missions/mend/RingView.tsx'),
    import('../missions/shot.ts'), import('../game/worldClock.ts'), import('../input/inputLive.ts'), import('../input/inputState.ts'),
  ]);
  const S = useGameStore.getState;
  useGameStore.setState({ gameStarted: true, hearthLit: false, isSpawnChunkLoaded: true, worldDrawn: true, isAlive: true, playerPosition: { x: 8, y: 52, z: 8 }, spineViews: { Card: () => null } } as never);
  setActive(true);
  clock.tickWorldClock();
  render(<Curtain />);
  let night = false;
  const seen = () => document.visibilityState !== 'hidden';
  return {
    endShot, ring: () => { ringShown.yet = true; opening.dragonReady(); }, ringAlone: () => { ringShown.yet = true; }, nightComes: () => { night = true; opening.due(); }, holds: () => opening.holds(), wanted: opening.wanted,
    look: () => ({ curtain: input.curtainDown(S()), film: !!S().missionShot, theirs: input.isInputLive(S(), true) }),
    /** Seconds go by; a page out of sight draws no frame, and its timers go on. */
    seconds: (n: number) => { for (let i = 0; i < n * 4; i++) act(() => { vi.advanceTimersByTime(250); if (seen()) clock.tickWorldClock(); if (night && !clock.isWorldFrozenNow()) { opening.holds(); opening.tick(); } }); },
    away: (gone: boolean) => { Object.defineProperty(document, 'visibilityState', { value: gone ? 'hidden' : 'visible', configurable: true }); clock.tickWorldClock(); },
  };
}

beforeEach(() => { vi.resetModules(); model.asked = 0; vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'] }); });
afterEach(() => { cleanup(); delete (document as { visibilityState?: unknown }).visibilityState; vi.useRealTimers(); });

const WAITS = { curtain: true, film: false, theirs: false }, PLAYS = { curtain: false, film: false, theirs: true }, FILMED = { curtain: false, film: true, theirs: false };

it.each([[6, 1], [30, 0]])('on a slow line the game begins without it, and is not taken back when the film could be shown after all: night at %s s', async (at, asked) => {
  const g = await start();
  g.seconds(Math.min(at, 23));
  if (at < 23) { g.nightComes(); g.seconds(23 - at); }
  expect(g.look()).toEqual(WAITS);
  g.seconds(2);
  expect(g.look()).toEqual(PLAYS);
  if (at > 25) { g.seconds(at - 25); g.nightComes(); }
  g.seconds(1);
  expect([g.holds(), g.wanted(), model.asked], 'the first husk waits, or the film\'s dragon is fetched, for a film that will not be').toEqual([false, false, asked]);
  g.ring();
  g.seconds(10);
  expect(g.look()).toEqual(PLAYS);
});

it('gives its dragon seven seconds more than all the rest, however long that took', async () => {
  const g = await start();
  g.nightComes();
  g.seconds(9);
  g.ringAlone();
  g.seconds(6);
  expect(g.look(), 'without its dragon').toEqual(WAITS);
  g.seconds(2);
  expect(g.look()).toEqual(FILMED);
});

it('who puts the phone away while they wait comes back to the film, which is shown once', async () => {
  const g = await start();
  g.nightComes();
  g.seconds(10);
  g.away(true);
  g.seconds(60);
  g.away(false);
  g.seconds(1);
  expect([g.look(), g.holds()]).toEqual([WAITS, true]);
  g.ring();
  g.seconds(1);
  expect([g.look(), g.holds()]).toEqual([FILMED, true]);
  g.endShot(); // a press
  g.seconds(10);
  expect([g.look(), g.holds()]).toEqual([PLAYS, false]);
});

/** The recording of its first three cuts (night/recorded), in a browser that plays it, or whose line never brings it. */
async function withRecording(comes = true, loud = 1) {
  const g = await start(), [{ Recorded }, rec, { useGameStore }] = await Promise.all([import('./recorded/RecordedView.tsx'), import('./recorded/recorded.ts'), import('../store/useGameStore.tsx')]);
  const V = HTMLMediaElement.prototype;
  vi.spyOn(V, 'canPlayType').mockReturnValue('probably');
  vi.spyOn(V, 'pause').mockReturnValue(undefined);
  vi.spyOn(V, 'play').mockImplementation(function (this: HTMLMediaElement) { if (comes) queueMicrotask(() => { this.dispatchEvent(new Event('playing')); }); return comes ? Promise.resolve() : new Promise(() => {}); });
  render(<Recorded />);
  await act(async () => { rec.playRecorded(loud); await Promise.resolve(); });
  return { ...g, rec, film: () => document.querySelector('video'), shot: () => useGameStore.getState().missionShot, ends: () => { act(() => { document.querySelector('video')!.dispatchEvent(new Event('ended')); }); } };
}

it('is recorded up to the player\'s own cut, which the game films itself: no dragon is fetched for it', async () => {
  const g = await withRecording();
  g.nightComes();
  g.seconds(9);
  expect([g.look().film, g.holds(), model.asked, g.film() !== null]).toEqual([false, true, 0, true]);
  g.ends();
  g.seconds(1);
  expect([g.shot()?.cuts.map((c) => c.title), model.asked]).toEqual([['story.open.you'], 0]);
  expect(g.film(), 'its last picture stands until then, and no longer').toBeNull();
  expect(g.rec.filmCovers(g.rec.useRecorded.getState()), 'the game goes on being drawn as if a film lay over it, three times a second').toBe(false);
});

it('the recording is as loud as the effects are, on a phone that keeps a film\'s volume to itself too, and says nothing where they are off', async () => {
  const first = await withRecording(true, 0.1);
  expect([first.film()!.volume, first.film()!.muted]).toEqual([0.1, false]);
  cleanup();
  vi.resetModules();
  const { setAudioBridge } = await import('../audio/audioBridge.ts'), mix = {}, connect = vi.fn(), createMediaElementSource = vi.fn(() => ({ connect }));
  setAudioBridge({ state: 'running', createMediaElementSource } as unknown as AudioContext, mix as AudioNode);
  const kept = vi.spyOn(HTMLMediaElement.prototype, 'volume', 'get').mockReturnValue(1);
  const phone = await withRecording(true, 0.1);
  expect([createMediaElementSource.mock.calls, connect.mock.calls]).toEqual([[[phone.film()]], [[mix]]]);
  kept.mockRestore();
  cleanup();
  vi.resetModules();
  expect((await withRecording(true, 0)).film()!.muted).toBe(true);
});

it('a press ends the recording, and the game after it', async () => {
  const g = await withRecording();
  g.seconds(1);
  act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' })); });
  expect([g.film(), g.look()]).toEqual([null, WAITS]);
  g.nightComes();
  g.seconds(1);
  expect([g.look(), g.holds(), model.asked]).toEqual([PLAYS, false, 0]);
});

it('a recording that does not come is filmed on the spot', async () => {
  const g = await withRecording(false);
  g.nightComes();
  g.seconds(5);
  g.ring();
  g.seconds(1);
  expect([g.shot()?.cuts.length, model.asked]).toEqual([4, 1]);
});

it('a thumb set down on the black goes on being told of as the game begins', async () => {
  const g = await start(), black = document.querySelector<HTMLElement>('.curtain')!, moved = vi.fn();
  expect(black.hidden).toBe(false);
  g.seconds(25);
  expect(g.look()).toEqual(PLAYS);
  expect(black.hidden).toBe(true);
  window.addEventListener('touchmove', moved);
  black.dispatchEvent(new Event('touchmove', { bubbles: true }));
  window.removeEventListener('touchmove', moved);
  expect(moved).toHaveBeenCalledOnce();
});
