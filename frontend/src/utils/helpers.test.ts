import { beforeEach, expect, it, vi } from 'vitest';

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

it('says so where a job fails, and where a helper is lost, and goes on with another', async () => {
  const { helper } = await import('./helpers.ts'), seek = helper('seek'), wrong = vi.fn();
  seek.onerror = wrong;
  seek.postMessage(1);
  all[0]!.onmessage!({ data: { n: all[0]!.heard[0]!.n, over: true, failed: 'no such land' } });
  expect(wrong).toHaveBeenLastCalledWith({ message: 'no such land' });
  seek.postMessage(2);
  all[0]!.onerror!({ preventDefault() {} });
  expect(wrong).toHaveBeenCalledTimes(2);
  seek.postMessage(3);
  expect(all).toHaveLength(2);
  expect(names(1)).toEqual(['seek']);
});
