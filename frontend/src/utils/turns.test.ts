import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { afterTheBars, atRest, barsCome, barsFirst, barsUp, buildsWhile, curtainUp, landLaid, letPeopleWait, outOfSight, shown, spare, turn, worldSeen } from './turns.ts';

const frames = new Map<number, (at: number) => void>();
let asked = 0, now = 0;
/** A frame `ms` after the last, and what its drawing leaves behind it. */
const frame = async (ms = 16) => { now += ms; const all = [...frames.values()]; frames.clear(); for (const f of all) f(now); await vi.advanceTimersByTimeAsync(4); };

describe('getting ready while the game is played', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    frames.clear(); now += 10;
    vi.stubGlobal('requestAnimationFrame', (f: (at: number) => void) => { frames.set(++asked, f); return asked; });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => { frames.delete(id); });
  });
  afterEach(() => { worldSeen(null); vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('goes a few small pieces to a frame, what is wanted before what can wait', async () => {
    worldSeen(true);
    const done: string[] = [];
    void spare().then(() => done.push('stone'));
    for (const name of ['hero', 'wolf', 'ox', 'boar', 'spider']) void turn().then(() => done.push(name));
    const seen: number[] = [];
    for (let i = 0; i < 12 && done.length < 6; i++) { await frame(); seen.push(done.length); }
    expect(done).toEqual(['hero', 'wolf', 'ox', 'boar', 'spider', 'stone']);
    expect(Math.max(...seen.map((n, i) => n - (seen[i - 1] ?? 0)))).toBe(4);
  });

  it('puts a body before what is none, and what comes first before them all', async () => {
    worldSeen(true);
    const done: string[] = [];
    for (const [name, rank] of [['wall', undefined], ['smith', 'body'], ['leaf', undefined], ['dragon', 'first'], ['guide', 'body'], ['ring', 'first']] as const) void turn(rank).then(() => done.push(name));
    for (let i = 0; i < 8 && done.length < 6; i++) await frame();
    expect(done).toEqual(['dragon', 'ring', 'smith', 'guide', 'wall', 'leaf']);
  });

  it('lets the people wait for the land behind the curtain, and says when the land is there', async () => {
    worldSeen(true); letPeopleWait(true);
    const done: string[] = [];
    for (const [name, rank] of [['smith', 'body'], ['wall', undefined], ['dragon', 'first'], ['guide', 'body'], ['leaf', undefined]] as const) void turn(rank).then(() => done.push(name));
    expect(landLaid()).toBe(false);
    for (let i = 0; i < 8 && done.length < 5; i++) await frame();
    expect(done).toEqual(['dragon', 'wall', 'leaf', 'smith', 'guide']);
    await vi.advanceTimersByTimeAsync(500);
    expect(landLaid()).toBe(true);
    void turn('body').then(() => done.push('healer'));
    expect(landLaid(), 'the people are not the land').toBe(true);
    void turn().then(() => done.push('roof'));
    expect(landLaid()).toBe(false);
    letPeopleWait(false);
    for (let i = 0; i < 8 && done.length < 7; i++) await frame();
    expect(done.slice(5)).toEqual(['healer', 'roof']);
  });

  it('keeps what only makes good better until the curtain is up', async () => {
    worldSeen(true); letPeopleWait(true);
    let grown = 0;
    void curtainUp().then(() => { grown++; });
    await vi.advanceTimersByTimeAsync(500);
    expect(grown).toBe(0);
    letPeopleWait(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(grown).toBe(1);
    void curtainUp().then(() => { grown++; });
    await vi.advanceTimersByTimeAsync(1);
    expect(grown, 'no curtain, no wait').toBe(2);
  });

  it('has it behind the curtain already where all else is done', async () => {
    worldSeen(true); letPeopleWait(true);
    let builds = true, grown = 0;
    buildsWhile(() => builds);
    void curtainUp().then(() => { grown++; });
    await vi.advanceTimersByTimeAsync(3000);
    expect(grown, 'the card still builds').toBe(0);
    builds = false;
    await vi.advanceTimersByTimeAsync(1300);
    expect(grown).toBe(1);
    buildsWhile(() => false);
    letPeopleWait(false);
  });

  it('goes a piece that takes long alone', async () => {
    worldSeen(true);
    let done = 0;
    const now = vi.spyOn(performance, 'now');
    for (let i = 0; i < 3; i++) void turn().then(() => { done++; const at = performance.now(); now.mockImplementation(() => at + 9); });
    const seen: number[] = [];
    for (let i = 0; i < 12 && done < 3; i++) { await frame(); if (done !== seen.at(-1)) seen.push(done); }
    now.mockRestore();
    expect(seen.filter(Boolean)).toEqual([1, 2, 3]);
  });

  it('keeps the recorded sounds off the line until the first picture, and then lets them all come', async () => {
    worldSeen(false);
    let came = 0;
    void shown().then(() => { came++; });
    void shown().then(() => { came++; });
    await vi.advanceTimersByTimeAsync(5000); expect(came).toBe(0);
    worldSeen(true);
    expect(came, 'the frame that shows it comes first').toBe(0);
    await frame(); expect(came).toBe(2);
    await shown();
  });

  it('puts the first picture ahead of what is wanted once Start is pressed, but not for ever', async () => {
    worldSeen(false);
    let houses = 0;
    const house = () => { void turn().then(() => { houses++; }); };
    house(); await vi.advanceTimersByTimeAsync(0); expect(houses, 'on the title nobody waits').toBe(1);
    worldSeen(false, true);
    house(); house(); await vi.advanceTimersByTimeAsync(1000); expect(houses).toBe(1);
    worldSeen(true, true);
    await frame(); await frame(); await frame(); expect(houses).toBe(3);
    worldSeen(false, true); // another world
    house(); await vi.advanceTimersByTimeAsync(5000); await frame(); await frame(); expect(houses, 'a world that does not come').toBe(4);
  });

  it('leaves a frame free after a long one, and goes on where frames are always long', async () => {
    worldSeen(true);
    let made = 0;
    void turn().then(() => { made++; });
    await frame(100); expect(made).toBe(0);
    await frame(100); expect(made).toBe(1);
  });

  it('comes to take every frame of a slow machine, and still rests after one that is long there', async () => {
    worldSeen(true);
    let done = 0;
    for (let i = 0; i < 160; i++) void turn().then(() => { done++; });
    for (let i = 0; i < 20; i++) await frame(90);
    const from = done;
    for (let i = 0; i < 6; i++) await frame(90);
    expect(done - from).toBe(24);
    await frame(300); expect(done - from).toBe(24);
    await frame(90); expect(done - from).toBe(28);
    while (done < 160) await frame(90);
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

  it('may take long pieces on the title and behind the curtain, and not once the world is looked at', () => {
    worldSeen(false);
    expect(outOfSight()).toBe(true);
    letPeopleWait(true);
    worldSeen(true);
    expect(outOfSight()).toBe(true);
    letPeopleWait(false);
    expect(outOfSight()).toBe(false);
  });

  it('leaves the card to the bars from the press on Start until they are painted, once a visit', async () => {
    let clock = 0, grass = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    const drawn = async (ms: number) => { clock += ms; await frame(ms); };
    worldSeen(false);
    barsCome();
    expect(barsFirst(), 'the first picture itself waits for nothing').toBe(false);
    worldSeen(true);
    void afterTheBars().then(() => { grass++; });
    barsUp();
    for (let i = 0; i < 3; i++) await drawn(400);
    for (let i = 0; i < 3; i++) await drawn(16);
    expect([barsFirst(), grass], 'they were still being painted').toEqual([true, 0]);
    await drawn(16);
    expect([barsFirst(), grass]).toEqual([false, 1]);
    barsCome();
    expect(barsFirst()).toBe(false);
  });

  it('waits for no frame while nobody would see one', async () => {
    worldSeen(true);
    letPeopleWait(true);
    let done = 0;
    for (let i = 0; i < 12; i++) void turn().then(() => { done++; });
    await vi.advanceTimersByTimeAsync(30);
    expect(done).toBe(12);
    letPeopleWait(false);
  });

  it('lets nobody go all at once when the world does not come', async () => {
    worldSeen(false, true);
    let houses = 0;
    for (let i = 0; i < 6; i++) void turn().then(() => { houses++; });
    await vi.advanceTimersByTimeAsync(4990); expect(houses).toBe(0);
    await vi.advanceTimersByTimeAsync(20);
    for (let i = 0; i < 2 && !houses; i++) await frame();
    expect(houses).toBe(4);
    await frame(); expect(houses).toBe(6);
  });
});
