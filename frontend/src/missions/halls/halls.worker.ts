// halls.worker.ts — makes the missions' halls off the page: one takes the better part of a second. One message a work, by its name.
import { WORKS, type WorkName } from './makers.ts';

const page = self as unknown as { onmessage: ((e: MessageEvent<WorkName>) => void) | null; postMessage(m: { name: WorkName; work: unknown }, over: ArrayBuffer[]): void };
page.onmessage = ({ data: name }) => {
  if (!Object.hasOwn(WORKS, name)) return;
  const work: object = WORKS[name](), over: ArrayBuffer[] = [];
  const hand = (of: object) => { for (const v of Object.values(of) as unknown[]) if (ArrayBuffer.isView(v)) over.push(v.buffer as ArrayBuffer); else if (v && typeof v === 'object') hand(v); };
  hand(work);
  page.postMessage({ name, work }, over);
};
