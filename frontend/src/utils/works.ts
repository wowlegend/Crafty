// works.ts: what is made of numbers alone, by name, by a helper: one message a work, asked for once and kept, unless who asks says to `forget` it as it comes. A list of them is `serve`d by a job of its own and
// asked for through `works`; with no helper to be had, the page makes them.
import { helper, type Helper } from './helpers.ts';
import type { JobName } from './helper.worker.ts';
import { untilItComes } from './askAgain.ts';

export type Works = Record<string, () => unknown>;

export function works<W extends Works>(job: JobName, list: () => Promise<{ WORKS: W }>) {
  type Name = keyof W & string;
  const made = new Map<Name, Promise<unknown>>(), waiting = new Map<Name, (w: unknown) => void>();
  let worker: Helper | null = null;
  // What never comes leaves a door unseen, or a fire undrawn.
  const here = (name: Name): Promise<unknown> => untilItComes(list).then(({ WORKS }) => WORKS[name]!());
  const rest = () => { worker?.terminate(); worker = null; };
  const there = (name: Name) => new Promise<unknown>((done) => {
    waiting.set(name, done);
    if (!worker) {
      worker = helper(job);
      worker.onmessage = ({ data }: MessageEvent<{ name: Name; work: unknown }>) => {
        waiting.get(data.name)?.(data.work);
        waiting.delete(data.name);
        if (!waiting.size) rest();
      };
      worker.onerror = () => { rest(); for (const [n, tell] of waiting) void here(n).then(tell); waiting.clear(); };
    }
    worker.postMessage(name);
  });
  return <N extends Name>(name: N, forget = false): Promise<ReturnType<W[N]>> => {
    let work = made.get(name);
    if (!work) made.set(name, work = typeof Worker === 'undefined' ? here(name) : there(name));
    if (forget) void work.then(() => { made.delete(name); });
    return work as Promise<ReturnType<W[N]>>;
  };
}
