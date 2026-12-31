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

/** A card that keeps what is written to it, in the order it does so: `line` is what came down the line itself, in bytes. */
function cardOf() {
  Object.assign(globalThis, { GPUBufferUsage: { COPY_SRC: 4 } });
  const did: string[] = [], card = { did, line: 0 };
  const sum = (b: Uint8Array) => b.reduce((a, v, i) => (a * 31 + v * (i + 1)) >>> 0, 7), rowsOf = (data: Uint8Array, from: number, pitch: number, all: number, wide: number, rows: number, layers: number) =>
    Uint8Array.from({ length: layers * rows }, (_, i) => i).reduce<number[]>((a, i) => { const at = from + (Math.floor(i / rows) * all + (i % rows)) * pitch; a.push(...data.subarray(at, at + wide)); return a; }, []);
  type To = { texture: { name: string; format: string; wide: number } };
  const copyTexture = (to: To, data: Uint8Array, { offset = 0, bytesPerRow = 0, rowsPerImage }: GPUTexelCopyBufferLayout, [, h = 1, n = 1]: number[]) => {
    const rows = to.texture.format.startsWith('astc') ? h / 4 : h;
    did.push(`${to.texture.name} ${sum(Uint8Array.from(rowsOf(data, offset, bytesPerRow, rowsPerImage ?? rows, to.texture.wide, rows, n)))}`);
  };
  const queue = {
    writeTexture(to: To, data: Uint8Array, layout: GPUTexelCopyBufferLayout, size: number[]) { card.line += data.byteLength; copyTexture(to, data, layout, size); },
    writeBuffer(to: { name: string }, at: number, data: Uint8Array, from = 0, count = data.length - from) { const w = data.BYTES_PER_ELEMENT; card.line += count * w; did.push(`${to.name} at ${at} ${sum(new Uint8Array(data.buffer, data.byteOffset + from * w, count * w))}`); },
    copyExternalImageToTexture() { did.push('an image'); },
    submit(lists: (() => void)[]) { for (const run of lists) run(); },
  } as unknown as GPUQueue;
  const device = {
    createBuffer: ({ size }: { size: number }) => { const memory = new ArrayBuffer(size); return { memory, getMappedRange: () => memory, unmap() {}, destroy() {} }; },
    createCommandEncoder: () => { const list: (() => void)[] = []; return {
      copyBufferToTexture: (from: GPUTexelCopyBufferLayout & { buffer: { memory: ArrayBuffer } }, to: To, size: number[]) => { list.push(() => copyTexture(to, new Uint8Array(from.buffer.memory), from, size)); },
      copyBufferToBuffer: (from: { memory: ArrayBuffer }, _at: number, to: { name: string }, at: number, n: number) => { list.push(() => { did.push(`${to.name} at ${at} ${sum(new Uint8Array(from.memory, 0, n))}`); }); },
      finish: () => () => { for (const f of list) f(); },
    }; },
  } as unknown as GPUDevice;
  return { queue, device, card };
}

it('large writes go round the line, with the same bytes and in the same order', () => {
  const all = Uint8Array.from({ length: 1 << 20 }, (_, i) => (i * 7 + (i >> 9)) & 255), picture = (name: string, wide: number, format = 'rgba8unorm') => ({ texture: { name, wide, format } }) as unknown as GPUTexelCopyTextureInfo;
  const play = (queue: GPUQueue) => {
    queue.writeTexture(picture('six layers', 384 * 4), all, { bytesPerRow: 384 * 4, rowsPerImage: 40 }, [384, 40, 6]); // no row of 256s
    queue.writeTexture(picture('small', 64), all, { bytesPerRow: 64 }, [16, 16]);
    queue.writeTexture(picture('packed', 512 * 4, 'astc-4x4-unorm'), all, { offset: 512 * 512, bytesPerRow: 512 * 4, rowsPerImage: 128 }, [512, 512]);
    queue.writeBuffer({ name: 'numbers' } as unknown as GPUBuffer, 64, new Float32Array(all.buffer), 1000, 90000);
    queue.copyExternalImageToTexture({} as never, {} as never, [1, 1]);
    queue.writeBuffer({ name: 'numbers' } as unknown as GPUBuffer, 0, all);
    queue.submit([(() => {}) as unknown as GPUCommandBuffer]);
  };
  const plain = cardOf(), apart = cardOf();
  installHandOver(apart.queue, apart.device);
  play(plain.queue); play(apart.queue);
  expect(apart.card.did).toEqual(plain.card.did);
  expect(plain.card.did).toHaveLength(6);
  expect(apart.card.line).toBeLessThan(5000);
});
