// lair.worker.ts — makes the lair off the page, once.
import { make } from './make.ts';

const lair = make(), over: ArrayBuffer[] = [];
for (const part of Object.values(lair)) for (const v of Object.values(part) as unknown[]) if (ArrayBuffer.isView(v)) over.push(v.buffer as ArrayBuffer);
(self as unknown as { postMessage(m: unknown, over: ArrayBuffer[]): void }).postMessage(lair, over);
