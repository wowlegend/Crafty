// serveWorks.ts: a helper's side of works.ts. What a work is made of is handed over, not copied.
import type { Tell } from './helper.worker.ts';
import type { Works } from './works.ts';

/** Every buffer something is made of. */
export function buffersIn(made: unknown) {
  const over = new Set<ArrayBuffer>();
  const look = (of: unknown) => { if (ArrayBuffer.isView(of)) over.add(of.buffer as ArrayBuffer); else if (of && typeof of === 'object') for (const v of Object.values(of)) look(v); };
  look(made);
  return [...over];
}

export const serveWorks = (WORKS: Works) => (name: string, tell: Tell) => {
  if (!Object.hasOwn(WORKS, name)) return;
  const work = WORKS[name]!();
  tell({ name, work }, buffersIn(work));
};
