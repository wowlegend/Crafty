import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { atRest, buildsWhile, shown, spare, turn, worldSeen } from './turns.ts';

let frames: ((at: number) => void)[] = [], now = 0;
/** A frame `ms` after the last, and what its drawing leaves behind it. */
const frame = async (ms = 16) => { now += ms; for (const f of frames.splice(0)) f(now); await vi.advanceTimersByTimeAsync(0); };

describe('getting ready while the game is played', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    frames = []; now = 1000;
    vi.stubGlobal('requestAnimationFrame', (f: (at: number) => void) => { frames.push(f); return frames.length; });
    vi.stubGlobal('cancelAnimationFrame', () => { frames = []; });
  });
  afterEach(() => { worldSeen(null); vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('goes a piece to a frame, what is wanted before what can wait', async () => {
    worldSeen(true);
    const done: string[] = [];
    void spare().then(() => done.push('stone'));
    void turn().then(() => done.push('hero'));
    void turn().then(() => done.push('wolf'));
    const seen: string[] = [];
    for (let i = 0; i < 12 && done.length < 3; i++) { await frame(); seen.push(done.join(' ')); }
    expect(done).toEqual(['hero', 'wolf', 'stone']);
    expect(seen.filter(Boolean).length, 'never two in one frame').toBeGreaterThanOrEqual(3);
  });

  it('keeps the recorded sounds off the line until the first picture, and then lets them all come', async () => {
    worldSeen(false);
    let came = 0;
    void shown().then(() => { came++; });
    void shown().then(() => { came++; });
    await vi.advanceTimersByTimeAsync(5000); expect(came).toBe(0);
    worldSeen(true);
    await vi.advanceTimersByTimeAsync(0); expect(came).toBe(2);
    await shown();
  });

  it('leaves a frame free after a long one, and goes on where frames are always long', async () => {
    worldSeen(true);
    let made = 0;
    void turn().then(() => { made++; });
    await frame(100); expect(made).toBe(0);
    await frame(100); expect(made).toBe(1);
  });

  it('holds nothing up before the world is drawn but what can wait, and goes on in a page nobody looks at', async () => {
    worldSeen(false);
    let hero = 0, stone = 0;
    void turn().then(() => { hero++; });
    void spare().then(() => { stone++; });
    await vi.advanceTimersByTimeAsync(5000);
    expect([hero, stone]).toEqual([1, 0]);
    worldSeen(true);
    await vi.advanceTimersByTimeAsync(300); // no frame comes
    expect(stone).toBe(1);
  });

  it('leaves the walk alone for a while between two that can wait, and never makes one that is wanted wait for that', async () => {
    worldSeen(true);
    let stones = 0, hero = 0;
    for (let i = 0; i < 3; i++) void spare().then(() => { stones++; });
    for (let i = 0; i < 6; i++) await frame();
    expect(stones).toBe(1);
    void turn().then(() => { hero++; });
    await frame(); await frame();
    expect([stones, hero]).toEqual([1, 1]);
    await vi.advanceTimersByTimeAsync(130);
    await frame(); await frame();
    expect(stones).toBe(2);
  });

  it('says it is at rest once nothing waits and the card has built what it had to, and never to who has left', async () => {
    worldSeen(true);
    let building = true, moves = 0;
    buildsWhile(() => building);
    const left = new AbortController();
    void atRest(new AbortController().signal).then(() => { moves++; });
    void atRest(left.signal).then(() => { moves += 10; });
    left.abort();
    await vi.advanceTimersByTimeAsync(5000);
    expect(moves).toBe(0);
    building = false;
    await vi.advanceTimersByTimeAsync(800);
    expect(moves).toBe(0);
    await vi.advanceTimersByTimeAsync(400);
    expect(moves).toBe(1);
  });

  it('is at rest at a friend\'s door too, behind which no world is built', async () => {
    worldSeen(false);
    buildsWhile(() => false);
    let moves = 0;
    void atRest(new AbortController().signal).then(() => { moves++; });
    await vi.advanceTimersByTimeAsync(1200);
    expect(moves).toBe(1);
  });
});
