// caves.job.ts: grows a cave's stone, fungi and water off the page (grow.ts): a tenth of a second's work.
import type { Tell } from '../../utils/helper.worker.ts';
import { growCave, type Ask, type Grown } from './grow.ts';

export const job = ({ n, ...ask }: Ask & { n: number }, tell: Tell) => {
  const grown = growCave(ask), over: ArrayBuffer[] = [];
  const hand = (of: object) => { for (const v of Object.values(of) as unknown[]) if (ArrayBuffer.isView(v)) over.push(v.buffer as ArrayBuffer); else if (v && typeof v === 'object') hand(v); };
  hand(grown);
  tell({ n, grown } satisfies { n: number; grown: Grown }, over);
};
