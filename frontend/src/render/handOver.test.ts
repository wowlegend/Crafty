import { describe, expect, it } from 'vitest';
import { installHandOver } from './handOver.ts';

/** A queue that keeps what it was given, and the bytes a card would read of it. */
function queueOf() {
  const got: { given: number; read: number[] }[] = [];
  const queue = {
    writeTexture(_to: unknown, data: Uint8Array, { offset = 0, bytesPerRow = 0 }: GPUTexelCopyBufferLayout, [, rows = 1]: number[]) {
      got.push({ given: data.byteLength, read: [...new Uint8Array(data.buffer, data.byteOffset + offset, bytesPerRow * rows)] });
    },
    writeBuffer(_to: unknown, _at: number, data: Float32Array | Uint8Array, from = 0, count = data.length - from) {
      const wide = data.BYTES_PER_ELEMENT;
      got.push({ given: data.byteLength, read: [...new Uint8Array(data.buffer, data.byteOffset + from * wide, count * wide)] });
    },
  } as unknown as GPUQueue;
  return { queue, got };
}
const to = {} as GPUTexelCopyTextureInfo, buffer = {} as GPUBuffer;

describe('what the browser is given to hand the card', () => {
  const all = Uint8Array.from({ length: 64 * 64 * 4 * 8 }, (_, i) => (i * 7) & 255);
  const write = (queue: GPUQueue) => {
    const inside = new Uint8Array(all.buffer, 64), floats = new Float32Array(all.buffer);
    queue.writeTexture(to, all, { offset: 3 * 64 * 64 * 4, bytesPerRow: 256, rowsPerImage: 64 }, [64, 64]); // a layer
    queue.writeTexture(to, inside, { offset: 256, bytesPerRow: 256 }, [64, 16]); // of a view that begins inside its buffer
    queue.writeTexture(to, all, { bytesPerRow: 256 * 8 }, [512, 64]); // all of it
    queue.writeTexture(to, all, { offset: all.length - 700, bytesPerRow: 256 }, [47, 2]); // the last rows, the last of them not whole
    queue.writeBuffer(buffer, 0, floats, 32, 100);
    queue.writeBuffer(buffer, 0, inside, all.length - 1024);
    queue.writeBuffer(buffer, 0, inside);
  };
  it('is the bytes a write is for, and the card reads the same ones', () => {
    const plain = queueOf(), trimmed = queueOf();
    installHandOver(trimmed.queue);
    write(plain.queue); write(trimmed.queue);
    expect(trimmed.got.map((g) => g.read)).toEqual(plain.got.map((g) => g.read));
    expect(trimmed.got.map((g) => g.given)).toEqual([64 * 64 * 4, 256 * 16, all.length, 512, 400, 960, all.length - 64]);
  });
});
