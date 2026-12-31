import { beforeEach, describe, expect, it, vi } from 'vitest';

interface Asked { n: number; name: string; ask: unknown }
/** The workers there are, and what each was told; a test answers for them. */
const all = vi.hoisted(() => [] as { heard: Asked[]; gone: boolean; onmessage?: (e: { data: unknown }) => void; onerror?: (e: unknown) => void }[]);
vi.mock('./helper.worker.ts?worker', () => ({ default: class {
  heard: Asked[] = []; gone = false;
  constructor() { all.push(this); }
  postMessage(m: Asked) { this.heard.push(m); }
  terminate() { this.gone = true; }
} }));
beforeEach(() => { all.length = 0; vi.resetModules(); vi.stubGlobal('navigator', { hardwareConcurrency: 6 }); });
const done = (hand: number, at: number, answer: unknown = null) => { const { n } = all[hand]!.heard[at]!; all[hand]!.onmessage!({ data: { n, answer } }); all[hand]!.onmessage!({ data: { n, over: true } }); };
const says = (hand: number, at: number, what: object) => { all[hand]!.onmessage!({ data: { n: all[hand]!.heard[at]!.n, over: true, ...what } }); };
const LOST = { lost: 'TypeError: Importing a module script failed.' };
const asks = (hand: number) => all[hand]!.heard.map((a) => a.ask);
const names = (hand: number) => all[hand]!.heard.map((a) => a.name);

it('two of them do all that is asked for, what the first picture waits for before the rest, and none is put away', async () => {
  const { helper } = await import('./helpers.ts'), halls = helper('halls'), trees = helper('trees'), place = helper('place'), came: unknown[] = [];
  halls.onmessage = trees.onmessage = place.onmessage = ({ data }) => { came.push(data); };
  for (let i = 0; i < 3; i++) halls.postMessage(i);
  for (let i = 0; i < 3; i++) trees.postMessage(i);
  place.postMessage('hearth');
  expect(all).toHaveLength(2);
  expect([names(0), names(1)], 'each holds one and the next').toEqual([['halls', 'halls'], ['halls', 'trees']]);
  done(0, 0, 'a hall');
  expect(names(0).at(-1)).toBe('place');
  done(1, 0);
  expect(names(1).at(-1)).toBe('trees');
  expect(came).toEqual(['a hall', null]);
  expect(all.some((w) => w.gone)).toBe(false);
});

it('who no longer listens hears nothing, and what they asked for and nobody began is not begun', async () => {
  const { helper } = await import('./helpers.ts'), trees = helper('trees'), heard = vi.fn();
  trees.onmessage = heard;
  for (let i = 0; i < 5; i++) trees.postMessage(i);
  trees.terminate();
  done(0, 0, 'late');
  expect(heard).not.toHaveBeenCalled();
  expect(names(0)).toHaveLength(2);
});

it('the village is laid by the hand that has read its models, though the other has nothing to do', async () => {
  const { helper } = await import('./helpers.ts'), place = helper('place'), trees = helper('trees');
  place.postMessage('the models'); trees.postMessage(0);
  done(1, 0);
  place.postMessage('lay them');
  expect([names(0), names(1)]).toEqual([['place', 'place'], ['trees']]);
  place.postMessage('one more'); trees.postMessage(1);
  expect([names(0), names(1)], 'and while it is full the rest go on').toEqual([['place', 'place'], ['trees', 'trees']]);
  done(0, 0);
  expect(names(0)).toEqual(['place', 'place', 'place']);
});

it('says so where a job fails', async () => {
  const { helper } = await import('./helpers.ts'), seek = helper('seek'), wrong = vi.fn();
  seek.onerror = wrong;
  seek.postMessage(1);
  says(0, 0, { failed: 'no such land' });
  expect(wrong).toHaveBeenCalledExactlyOnceWith({ message: 'no such land' });
});

describe('what is lost on the way', () => {
  beforeEach(() => { vi.useFakeTimers(); return () => { vi.useRealTimers(); }; });

  it('a job whose script did not come is asked for again, in its order, of a helper made anew, and other work goes on meanwhile', async () => {
    const { helper } = await import('./helpers.ts'), place = helper('place'), seek = helper('seek'), came: unknown[] = [];
    place.onmessage = ({ data }) => { came.push(data); };
    for (const ask of ['the models', 'lay them', 'one more']) place.postMessage(ask);
    says(0, 0, LOST);
    expect(all[0]!.gone, 'not while it has something in hand').toBe(false);
    says(0, 1, LOST);
    expect(all[0]!.gone, 'a browser may keep a loss as long as a worker lives').toBe(true);
    seek.postMessage('home');
    expect(asks(1), 'the third waits for the script too').toEqual(['home']);
    done(1, 0);
    await vi.advanceTimersByTimeAsync(1000);
    for (let at = 1; at < 4; at++) done(1, at, asks(1)[at]);
    expect(came).toEqual(['the models', 'lay them', 'one more']);
  });

  it('the hand that has read the village keeps it, whatever else is lost on it, and is asked for nothing but that', async () => {
    const { helper } = await import('./helpers.ts'), place = helper('place'), trees = helper('trees');
    place.postMessage('the models'); trees.postMessage(0); trees.postMessage(1);
    done(0, 0); says(0, 1, LOST);
    place.postMessage('lay them');
    await vi.advanceTimersByTimeAsync(1000);
    expect([all[0]!.gone, asks(0), asks(1), asks(2)]).toEqual([false, ['the models', 1, 'lay them'], [0], [1]]);
  });

  it('who listens for a failure is told after half a minute, and who does not is served once the line is back', async () => {
    const { helper } = await import('./helpers.ts'), clay = helper('clay'), falls = helper('torrents'), told = vi.fn(), came = vi.fn(), met: number[] = [];
    clay.onerror = told; falls.onmessage = came;
    clay.postMessage('tortoise'); falls.postMessage('here');
    for (let s = 0; s < 200; s++) {
      if (s === 30) expect(told).not.toHaveBeenCalled();
      for (let hand = 0; hand < all.length; hand++) while ((met[hand] ??= 0) < all[hand]!.heard.length) { const at = met[hand]!++; if (s > 150) done(hand, at, 'a fall'); else says(hand, at, LOST); }
      await vi.advanceTimersByTimeAsync(1000);
    }
    expect([told.mock.calls.length, came.mock.calls.length]).toEqual([1, 1]);
    expect(all.filter((w) => !w.gone).length, 'and none is left over').toBeLessThanOrEqual(2);
  });

  it('what a lost helper held is done by another, but not what has cost two of them', async () => {
    const { helper } = await import('./helpers.ts'), seek = helper('seek'), wrong = vi.fn(), err = (hand: number) => all[hand]!.onerror!({ preventDefault() {} });
    seek.onerror = wrong;
    for (const k of [1, 2, 3]) seek.postMessage(k);
    done(0, 0); done(1, 0);
    err(0);
    expect([wrong.mock.calls.length, asks(1)]).toEqual([0, [2, 3]]);
    seek.postMessage(4); seek.postMessage(5); done(2, 0);
    err(1);
    expect([wrong.mock.calls, asks(2)]).toEqual([[[{ message: 'no helper' }]], [4, 5]]);
  });
});
