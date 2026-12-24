// quarry.ts — asks the worker for a hall's stones, or for what can be seen from it, once each; with no worker to be had, the page makes them.
import type { Work, WorkName } from './makers.ts';
import HallsWorker from './halls.worker.ts?worker';
import { sureWorker } from '../../utils/sureWorker.ts';
import { untilItComes } from '../../utils/askAgain.ts';

const made = new Map<WorkName, Promise<unknown>>(), waiting = new Map<WorkName, (w: unknown) => void>();
let mason: Worker | null = null;
// A hall that never comes leaves its doors unseen, and they still stop whoever walks into them.
const here = (name: WorkName): Promise<unknown> => untilItComes(() => import('./makers.ts')).then(({ WORKS }) => WORKS[name]());
const rest = () => { mason?.terminate(); mason = null; };
const there = (name: WorkName) => new Promise<unknown>((done) => {
  waiting.set(name, done);
  if (!mason) {
    mason = sureWorker(() => new HallsWorker());
    mason.onmessage = ({ data }: MessageEvent<{ name: WorkName; work: unknown }>) => {
      waiting.get(data.name)?.(data.work);
      waiting.delete(data.name);
      if (!waiting.size) rest();
    };
    mason.onerror = () => { rest(); for (const [n, tell] of waiting) void here(n).then(tell); waiting.clear(); };
  }
  mason.postMessage(name);
});
export function workOf<N extends WorkName>(name: N): Promise<Work<N>> {
  let work = made.get(name);
  if (!work) made.set(name, work = typeof Worker === 'undefined' ? here(name) : there(name));
  return work as Promise<Work<N>>;
}
