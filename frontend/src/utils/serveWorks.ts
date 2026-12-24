// serveWorks.ts: the worker's side of works.ts. What a work is made of is handed over, not copied.
import type { Works } from './works.ts';

export function serveWorks(WORKS: Works) {
  const page = self as unknown as { onmessage: ((e: MessageEvent<string>) => void) | null; postMessage(m: { name: string; work: unknown }, over: ArrayBuffer[]): void };
  page.onmessage = ({ data: name }) => {
    if (!Object.hasOwn(WORKS, name)) return;
    const work = WORKS[name]!(), over = new Set<ArrayBuffer>();
    const hand = (of: unknown) => { if (ArrayBuffer.isView(of)) over.add(of.buffer as ArrayBuffer); else if (of && typeof of === 'object') for (const v of Object.values(of)) hand(v); };
    hand(work);
    page.postMessage({ name, work }, [...over]);
  };
}
