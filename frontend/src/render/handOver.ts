// handOver.ts: the browser is given the bytes a write is for, and no others. One layer of an array of pictures is written with the whole array and an
// offset into it, and what a browser does with the rest is its own affair: Safari has copied it all to the process that draws, for every layer and every
// step (WebKit bug 275422), and iOS ended pages for the memory. A first visit handed over 2,000 MB in two seconds for the 130 it needed.

const SPARE = 4096; // fewer than this to spare are not worth a view of their own
type Source = Parameters<GPUQueue['writeTexture']>[1];

/** `length` bytes of `data` from `offset` on. */
const part = (data: Source, offset: number, length: number) => (ArrayBuffer.isView(data)
  ? new Uint8Array(data.buffer as ArrayBuffer, data.byteOffset + offset, length)
  : new Uint8Array(data as ArrayBuffer, offset, length));

/** From here on a write is large. */
const LARGE = 128 * 1024, MOST_WAITING = 8 * 1024 * 1024;
/** Texels to a side of one block. */
const block = (format: GPUTextureFormat) => (/^(astc-4x4|bc|etc2|eac)/.test(format) ? 4 : 1);

/**
 * THE WAY ROUND THE LINE. Chrome sends what is written down the one line that all commands go by, a few megabytes long, and whoever writes when it is full waits
 * until the process that draws has read on: behind the programs of a first visit that was 0.2 to 2 s at a time, and most long stops of its first half minute.
 * A large write goes by memory both can see, and down the line goes only the word to copy it: in the order it was asked for, before all that is asked after it.
 */
function largeOnesApart(queue: GPUQueue, device: GPUDevice) {
  const { writeTexture, writeBuffer, submit, copyExternalImageToTexture } = queue;
  let copies: GPUCommandEncoder | null = null, given: GPUBuffer[] = [], waiting = 0;
  const send = (after?: readonly GPUCommandBuffer[]) => {
    if (!copies) return after && submit.call(queue, after);
    const first = copies.finish();
    copies = null; waiting = 0;
    submit.call(queue, [first, ...after ?? []]);
    for (const b of given) b.destroy();
    given = [];
  };
  /** Memory of `size` bytes, filled by `fill`, to copy from. */
  const lend = (size: number, fill: (into: Uint8Array) => void) => {
    const b = device.createBuffer({ label: 'handed over', size, usage: GPUBufferUsage.COPY_SRC, mappedAtCreation: true });
    fill(new Uint8Array(b.getMappedRange()));
    b.unmap();
    given.push(b); waiting += size;
    copies ??= device.createCommandEncoder({ label: 'handed over' });
    return b;
  };
  const bytes = (data: Source) => (ArrayBuffer.isView(data) ? new Uint8Array(data.buffer as ArrayBuffer, data.byteOffset, data.byteLength) : new Uint8Array(data as ArrayBuffer));
  queue.submit = (list) => { send([...list]); };
  queue.copyExternalImageToTexture = (from, to, size) => { send(); return copyExternalImageToTexture.call(queue, from, to, size as Iterable<number>); };
  queue.writeTexture = (to, data, layout, size) => {
    const [width, height = 1, layers = 1] = Symbol.iterator in size ? [...size as Iterable<number>] : [(size as GPUExtent3DDict).width, (size as GPUExtent3DDict).height, (size as GPUExtent3DDict).depthOrArrayLayers];
    const { offset = 0, bytesPerRow } = layout, rows = Math.ceil(height / block(to.texture.format)), all = layout.rowsPerImage ?? rows, pitch = Math.ceil((bytesPerRow ?? 0) / 256) * 256;
    if (!bytesPerRow || pitch * rows * layers < LARGE) { send(); return writeTexture.call(queue, to, data, layout, size as Iterable<number>); }
    const from = bytes(data);
    const buffer = lend(pitch * rows * layers, (into) => {
      if (pitch === bytesPerRow && all === rows) return into.set(from.subarray(offset, offset + into.length));
      for (let k = 0; k < layers; k++) for (let y = 0; y < rows; y++) { const at = offset + (k * all + y) * bytesPerRow; into.set(from.subarray(at, at + bytesPerRow), (k * rows + y) * pitch); }
    });
    copies!.copyBufferToTexture({ buffer, bytesPerRow: pitch, rowsPerImage: rows }, to, [width!, height, layers]);
    if (waiting > MOST_WAITING) send();
  };
  queue.writeBuffer = ((to: GPUBuffer, at: number, data: Source, start = 0, count?: number) => {
    const wide = (data as Uint8Array).BYTES_PER_ELEMENT ?? 1, need = count === undefined ? data.byteLength - start * wide : count * wide;
    if (need < LARGE) { send(); return writeBuffer.call(queue, to, at, data, start, count); }
    const buffer = lend(need, (into) => into.set(bytes(data).subarray(start * wide, start * wide + need)));
    copies!.copyBufferToBuffer(buffer, 0, to, at, need);
    if (waiting > MOST_WAITING) send();
  }) as typeof writeBuffer;
}

/** `device`: where large writes are to go apart from the rest, whose queue this is. */
export function installHandOver(queue: GPUQueue, device: GPUDevice | null = null) {
  if (device) largeOnesApart(queue, device);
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
