import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { sureWorker } from './sureWorker.ts';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

type Said = ((e: { data?: unknown }) => void) | null;
/** Workers whose first `lost` scripts never come; the rest say back what they are told. */
function workers(lost: number) {
  const made: { told: unknown[]; ended: boolean; onerror: Said }[] = [];
  return { made, make: () => {
    const dead = made.length < lost, told: unknown[] = [];
    const w = { told, ended: false, onmessage: null as Said, onerror: null as Said, terminate() { w.ended = true; },
      postMessage(m: unknown) { told.push(m); if (!dead) setTimeout(() => w.onmessage?.({ data: m }), 1); } };
    if (dead) setTimeout(() => w.onerror?.({}), 1);
    made.push(w);
    return w as unknown as Worker;
  } };
}

it('a worker whose script was lost is made again and told what the first was told, once', () => {
  const { made, make } = workers(1), heard: unknown[] = [], w = sureWorker(make);
  w.onmessage = ({ data }) => { heard.push(data); };
  w.postMessage('seed'); w.postMessage('land');
  vi.advanceTimersByTime(5000);
  w.postMessage('more');
  vi.advanceTimersByTime(5000);
  expect(heard).toEqual(['seed', 'land', 'more']);
  expect([made.length, made[0]!.ended]).toEqual([2, true]);
});

it('one that has spoken and then errs is told of, not made again', () => {
  const { made, make } = workers(0), w = sureWorker(make), wrong = vi.fn();
  w.addEventListener('error', wrong);
  w.postMessage('seed');
  vi.advanceTimersByTime(10);
  made[0]!.onerror?.({});
  expect([wrong.mock.calls.length, made.length]).toEqual([1, 1]);
});

it('one that was ended while it waited stays ended', () => {
  const { made, make } = workers(1), w = sureWorker(make);
  vi.advanceTimersByTime(10);
  w.terminate();
  vi.advanceTimersByTime(60_000);
  expect(made).toHaveLength(1);
});
