// serveWorks.ts: a helper's side of works.ts. What a work is made of is handed over, not copied.
import type { Tell } from './helper.worker.ts';
import type { Works } from './works.ts';

export const serveWorks = (WORKS: Works) => (name: string, tell: Tell) => {
  if (!Object.hasOwn(WORKS, name)) return;
  const work = WORKS[name]!(), over = new Set<ArrayBuffer>();
  const hand = (of: unknown) => { if (ArrayBuffer.isView(of)) over.add(of.buffer as ArrayBuffer); else if (of && typeof of === 'object') for (const v of Object.values(of)) hand(v); };
  hand(work);
  tell({ name, work }, [...over]);
};
