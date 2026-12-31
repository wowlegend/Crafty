// lair.job.ts — makes the lair off the page, once.
import type { Tell } from '../../utils/helper.worker.ts';
import { make } from './make.ts';

export const job = (_: unknown, tell: Tell) => {
  const lair = make(), over: ArrayBuffer[] = [];
  for (const part of Object.values(lair)) for (const v of Object.values(part) as unknown[]) if (ArrayBuffer.isView(v)) over.push(v.buffer as ArrayBuffer);
  tell(lair, over);
};
