// caves.worker.ts: grows a cave's stone, fungi and water off the page (grow.ts): a tenth of a second's work.
import { growCave, type Ask, type Grown } from './grow.ts';

const page = self as unknown as { onmessage: ((e: MessageEvent<Ask & { n: number }>) => void) | null; postMessage(m: { n: number; grown: Grown }, over: ArrayBuffer[]): void };
page.onmessage = ({ data: { n, ...ask } }) => {
  const grown = growCave(ask), over: ArrayBuffer[] = [];
  const hand = (of: object) => { for (const v of Object.values(of) as unknown[]) if (ArrayBuffer.isView(v)) over.push(v.buffer as ArrayBuffer); else if (v && typeof v === 'object') hand(v); };
  hand(grown);
  page.postMessage({ n, grown }, over);
};
