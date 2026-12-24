// handOver.ts: the browser is given the bytes a write is for, and no others. One layer of an array of pictures is written with the whole array and an
// offset into it, and what a browser does with the rest is its own affair: Safari has copied it all to the process that draws, for every layer and every
// step (WebKit bug 275422), and iOS ended pages for the memory. A first visit handed over 2,000 MB in two seconds for the 130 it needed.

const SPARE = 4096; // fewer than this to spare are not worth a view of their own
type Source = Parameters<GPUQueue['writeTexture']>[1];

/** `length` bytes of `data` from `offset` on. */
const part = (data: Source, offset: number, length: number) => (ArrayBuffer.isView(data)
  ? new Uint8Array(data.buffer as ArrayBuffer, data.byteOffset + offset, length)
  : new Uint8Array(data as ArrayBuffer, offset, length));

export function installHandOver(queue: GPUQueue) {
  const texture = queue.writeTexture, buffer = queue.writeBuffer;
  queue.writeTexture = function writeTexture(to, data, layout, size) {
    const [, height, layers] = Symbol.iterator in size ? [...size as Iterable<number>] : [0, (size as GPUExtent3DDict).height, (size as GPUExtent3DDict).depthOrArrayLayers];
    const { offset = 0, bytesPerRow, rowsPerImage = height ?? 1 } = layout, left = data.byteLength - offset;
    const need = bytesPerRow === undefined ? left : Math.min(left, bytesPerRow * rowsPerImage * (layers ?? 1));
    if (data.byteLength - need < SPARE) return texture.call(queue, to, data, layout, size as Iterable<number>);
    return texture.call(queue, to, part(data, offset, need), { ...layout, offset: 0 }, size as Iterable<number>);
  };
  queue.writeBuffer = function writeBuffer(to: GPUBuffer, at: number, data: Source, from = 0, count?: number) {
    const wide = (data as Uint8Array).BYTES_PER_ELEMENT ?? 1, need = count === undefined ? data.byteLength - from * wide : count * wide;
    if (data.byteLength - need < SPARE) return buffer.call(queue, to, at, data, from, count);
    return buffer.call(queue, to, at, part(data, from * wide, need));
  } as typeof buffer;
}
