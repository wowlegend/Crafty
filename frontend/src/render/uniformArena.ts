// uniformArena.ts — every uniform buffer three's WebGPU backend makes, as slices of a few large ones. The backend (three
// r188) gives each drawn object its own GPUBuffer and sends its matrices with a queue.writeBuffer of its own: some 1,200
// calls into the browser on a crowded night, the largest single cost in a frame's JavaScript. Here an update is a copy into
// this page's memory, and each page of slices that changed goes up in one write just before the commands that read it are
// submitted. A write lands before the next submit either way, so every draw reads what it read before.
const PAGE = 1 << 16;
const ALIGN = 256; // minUniformBufferOffsetAlignment is 256 or less on every device

/** What of WebGPU's own the arena touches. */
interface GpuDevice {
  createBuffer(d: { label: string; size: number; usage: number }): object;
  createBindGroup(d: { entries: Iterable<{ resource?: { buffer?: unknown; offset?: number; size?: number } }> }): object;
  queue: { writeBuffer(buffer: object, at: number, data: Uint8Array, from: number, bytes: number): void; submit(commands: Iterable<object>): void };
}
/** And of three's backend. */
interface Binding { byteLength: number; buffer: Float32Array }
interface Backend {
  device: GpuDevice;
  get(binding: Binding): { buffer?: unknown };
  createUniformBuffer(binding: Binding): void;
  updateBinding(binding: Binding): void;
}
interface Page { gpu: object; bytes: Uint8Array; floats: Float32Array; used: number; from: number; to: number }

class Slice {
  readonly page: Page;
  readonly offset: number;
  readonly size: number;
  readonly arena: { freed: Slice[] };
  constructor(page: Page, offset: number, size: number, arena: { freed: Slice[] }) {
    this.page = page;
    this.offset = offset;
    this.size = size;
    this.arena = arena;
  }

  /** Called by the backend as it would a buffer's. Handed out again only after the next submit: commands already recorded
   *  may still read it. */
  destroy() { this.arena.freed.push(this); }
}

export function createArena(device: Pick<GpuDevice, 'createBuffer' | 'queue'>) {
  const pages: Page[] = [];
  const free = new Map<number, Slice[]>(); // slot bytes -> slices to hand out again
  const slotOf = (size: number) => Math.ceil(size / ALIGN) * ALIGN;

  const touch = (page: Page, from: number, to: number) => {
    if (from < page.from) page.from = from;
    if (to > page.to) page.to = to;
  };

  return {
    pages,
    freed: [] as Slice[],
    /** Room for `size` bytes, all zero, or null for a buffer too large to share a page. */
    take(size: number): Slice | null {
      const slot = slotOf(size);
      if (slot > PAGE / 4) return null;
      const again = free.get(slot)?.pop();
      let page = again?.page ?? pages.at(-1);
      let offset = again?.offset ?? 0;
      if (!again || !page) {
        if (!page || page.used + slot > PAGE) {
          const bytes = new Uint8Array(PAGE);
          page = {
            gpu: device.createBuffer({ label: `uniformArena${pages.length}`, size: PAGE, usage: 0x40 | 0x08 }), // UNIFORM | COPY_DST
            bytes, floats: new Float32Array(bytes.buffer), used: 0, from: PAGE, to: 0,
          };
          pages.push(page);
        }
        offset = page.used;
        page.used += slot;
      }
      page.bytes.fill(0, offset, offset + slot);
      touch(page, offset, offset + slot);
      return new Slice(page, offset, size, this);
    },
    write(slice: Slice, array: Float32Array | Exclude<ArrayBufferView, DataView>) {
      const { page, offset } = slice;
      if (array instanceof Float32Array) page.floats.set(array, offset / 4);
      else page.bytes.set(new Uint8Array(array.buffer, array.byteOffset, array.byteLength), offset);
      touch(page, offset, offset + array.byteLength);
    },
    /** Send what changed. Called before every submit. */
    flush() {
      for (const page of pages) {
        if (page.to <= page.from) continue;
        device.queue.writeBuffer(page.gpu, page.from, page.bytes, page.from, page.to - page.from);
        page.from = PAGE;
        page.to = 0;
      }
      for (const slice of this.freed) {
        const slot = slotOf(slice.size);
        if (!free.has(slot)) free.set(slot, []);
        free.get(slot)!.push(slice);
      }
      this.freed.length = 0;
    },
  };
}

/** Make three's WebGPU backend, after its init, draw its uniform buffers from an arena. */
export function installUniformArena(backend: Backend) {
  const { device } = backend;
  const arena = createArena(device);

  const createUniformBuffer = backend.createUniformBuffer.bind(backend);
  backend.createUniformBuffer = (binding) => {
    const data = backend.get(binding);
    if (data.buffer !== undefined) return;
    const slice = arena.take(binding.byteLength);
    if (slice) data.buffer = slice;
    else createUniformBuffer(binding);
  };

  const updateBinding = backend.updateBinding.bind(backend);
  backend.updateBinding = (binding) => {
    const { buffer } = backend.get(binding);
    if (buffer instanceof Slice) arena.write(buffer, binding.buffer);
    else updateBinding(binding);
  };

  const createBindGroup = device.createBindGroup.bind(device);
  device.createBindGroup = (descriptor) => {
    for (const entry of descriptor.entries) {
      const slice = entry.resource?.buffer;
      if (slice instanceof Slice) entry.resource = { buffer: slice.page.gpu, offset: slice.offset, size: slice.size };
    }
    return createBindGroup(descriptor);
  };

  const submit = device.queue.submit.bind(device.queue);
  device.queue.submit = (commands) => {
    arena.flush();
    submit(commands);
  };
  return arena;
}
