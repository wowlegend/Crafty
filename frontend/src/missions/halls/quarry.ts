// quarry.ts — asks the worker for a hall's stones, once each; with no worker to be had, the page makes them.
import type { Hall } from './bake.ts';
import type { HallName } from './makers.ts';
import HallsWorker from './halls.worker.ts?worker';

const made = new Map<HallName, Promise<Hall>>(), waiting = new Map<HallName, (h: Hall) => void>();
let mason: Worker | null = null;
const here = (name: HallName) => import('./makers.ts').then(({ HALLS }) => HALLS[name]());
export function hallOf(name: HallName): Promise<Hall> {
  let hall = made.get(name);
  if (hall) return hall;
  if (typeof Worker === 'undefined') hall = here(name);
  else {
    hall = new Promise<Hall>((done) => {
      waiting.set(name, done);
      if (!mason) {
        mason = new HallsWorker();
        mason.onmessage = ({ data }: MessageEvent<{ name: HallName; hall: Hall }>) => {
          waiting.get(data.name)?.(data.hall);
          waiting.delete(data.name);
          if (!waiting.size) { mason?.terminate(); mason = null; }
        };
        mason.onerror = () => { mason = null; for (const [n, tell] of waiting) void here(n).then(tell); waiting.clear(); };
      }
      mason.postMessage(name);
    });
  }
  made.set(name, hall);
  return hall;
}
