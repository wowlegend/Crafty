const WAITS_MS = [1000, 3000, 8000, 20000];

/**
 * The worker `make` makes. Its script comes over the network like anything else, and a worker whose script was lost on the
 * way is silent for good: no land comes, or every monster stands still. Until the first word from it, a worker that errs is
 * made again, and told all it was told, unless what it hears is only ever about now (`tell` false).
 */
export function sureWorker(make: () => Worker, tell = true): Worker {
  const out = new EventTarget() as Worker;
  let silent = true, worker: Worker, again: ReturnType<typeof setTimeout> | undefined, lost = 0;
  const said: unknown[] = [];
  const start = () => {
    worker = make();
    worker.onmessage = ({ data }) => {
      if (silent) { silent = false; said.length = 0; } // the land's is told every block of the save
      const e = new MessageEvent('message', { data });
      out.onmessage?.(e);
      out.dispatchEvent(e);
    };
    worker.onerror = (e) => {
      const wait = silent ? WAITS_MS[lost++] : undefined;
      if (wait === undefined) {
        const gone = new Event('error') as ErrorEvent;
        out.onerror?.(gone);
        out.dispatchEvent(gone);
        return;
      }
      e.preventDefault?.();
      worker.terminate();
      again = setTimeout(() => { start(); for (const m of said) worker.postMessage(m); }, wait);
    };
  };
  start();
  out.postMessage = (message: unknown) => { if (tell && silent) said.push(message); worker.postMessage(message); };
  out.terminate = () => { clearTimeout(again); worker.terminate(); };
  return out;
}
