// brush.ts: asks the book's helper (workers/book.worker.ts), one for the page, made when the first picture is kept or painted.
import BookWorker from '../workers/book.worker.ts?worker';
import type { Frame } from '../render/snapshot.ts';
import type { Asked, Picture } from '../workers/book.worker.ts';
import type { Painting } from './paint.ts';

/** With nothing asked for so long it goes, and its memory with it. */
const IDLE_MS = 60_000;
let helper: Worker | null = null, n = 0, idle = 0;
const waits = new Map<number, { ok: (made: never) => void; no: (why: Error) => void }>();

const over = () => { helper?.terminate(); helper = null; for (const { no } of waits.values()) no(new Error("the book's helper stopped")); waits.clear(); };
function ask<T>(job: Record<string, unknown>, take: Transferable[] = []): Promise<T> {
  if (!helper) {
    helper = new BookWorker();
    helper.onmessage = ({ data }: MessageEvent<{ id: number; made: never; failed?: string }>) => {
      const w = waits.get(data.id);
      waits.delete(data.id);
      if (data.failed) w?.no(new Error(data.failed)); else w?.ok(data.made);
      if (!waits.size) { clearTimeout(idle); idle = window.setTimeout(() => { if (!waits.size) over(); }, IDLE_MS); }
    };
    helper.onerror = over;
  }
  const id = ++n, { promise, resolve, reject } = Promise.withResolvers<T>();
  waits.set(id, { ok: resolve, no: reject });
  helper.postMessage({ id, ...job } as Asked, take);
  return promise;
}
export const keepFrame = (frame: Frame) => ask<Picture | null>({ job: 'keep', frame }, [frame.bytes]);
/** The painting with every stroke on it: thousands of them, which a slow page would stand still for. */
export const laidOf = ({ w, h, n: many, strokes }: Painting) => ask<ImageBitmap>({ job: 'lay', painting: { w, h, n: many, strokes } });
export const paintOf = (from: { blob?: Blob | undefined; scene?: string | undefined; seed: number }) => ask<Painting>({ job: 'paint', ...from });
