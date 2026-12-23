// clay.worker.ts — makes the tower's big shapes off the page (models.ts asks). One message a shape, by its maker's name.
import { buffersOf, type Lumps } from './clay.ts';
import { CLAY, type ClayName } from './makers.ts';

const page = self as unknown as { onmessage: ((e: MessageEvent<ClayName>) => void) | null; postMessage(m: { name: ClayName; lumps: Lumps }, over: ArrayBuffer[]): void };
page.onmessage = ({ data: name }) => {
  if (!Object.hasOwn(CLAY, name)) return;
  const lumps = CLAY[name]() as Lumps;
  page.postMessage({ name, lumps }, buffersOf(lumps));
};
