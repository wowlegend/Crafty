import { crackBlock } from './crackBlock.ts';

self.onmessage = ({ data }: MessageEvent<[number, number]>) => {
  const block = crackBlock(...data);
  (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(block, [block.buffer]);
};
