// halls.worker.ts — makes the missions' halls off the page: one takes the better part of a second. One message a hall, by its name.
import { HALLS, type HallName } from './makers.ts';
import type { Hall } from './bake.ts';

const page = self as unknown as { onmessage: ((e: MessageEvent<HallName>) => void) | null; postMessage(m: { name: HallName; hall: Hall }, over: ArrayBuffer[]): void };
page.onmessage = ({ data: name }) => {
  if (!Object.hasOwn(HALLS, name)) return;
  const hall: Hall = HALLS[name]();
  page.postMessage({ name, hall }, Object.values(hall).flatMap((b) => Object.values(b).map((a) => a.buffer as ArrayBuffer)));
};
