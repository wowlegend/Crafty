import { describe, it, expect } from 'vitest';
import { createArena, installUniformArena } from '../../src/render/uniformArena.js';

/** A GPU whose buffers are memory, which reads them at each submit as the draws in it would. */
function gpu() {
  const writes = [];
  const device = {
    createBuffer: ({ size }) => ({ bytes: new Uint8Array(size), destroy() {} }),
    createBindGroup: (d) => d,
    queue: {
      writeBuffer(buffer, at, data, from, n) { writes.push(n); buffer.bytes.set(data.subarray(from, from + n), at); },
      submit() {},
    },
  };
  return { device, writes };
}
const floats = (r) => Array.from(new Float32Array(r.buffer.bytes.buffer, r.offset, r.size / 4));

/** three's backend, as far as the arena touches it. */
function backendOn(device) {
  const data = new Map();
  return {
    device,
    get: (o) => { if (!data.has(o)) data.set(o, {}); return data.get(o); },
    createUniformBuffer(b) { this.get(b).buffer = device.createBuffer({ size: b.byteLength }); this.own = (this.own ?? 0) + 1; },
    updateBinding(b) { device.queue.writeBuffer(this.get(b).buffer, 0, new Uint8Array(b.buffer.buffer), 0, b.byteLength); },
  };
}
const binding = (...v) => { const buffer = new Float32Array(v); return { buffer, byteLength: buffer.byteLength }; };

describe('the uniform arena', () => {
  it('a hundred changed objects go up in one write, and each draw reads its own values', () => {
    const { device, writes } = gpu();
    const backend = backendOn(device);
    installUniformArena(backend);
    const objects = Array.from({ length: 100 }, (_, i) => binding(i, i + 0.5, -i, 1));
    const groups = objects.map((b) => { backend.createUniformBuffer(b); return device.createBindGroup({ entries: [{ resource: { buffer: backend.get(b).buffer } }] }); });
    objects.forEach((b) => backend.updateBinding(b));
    device.queue.submit([]);
    expect(writes).toHaveLength(1);
    groups.forEach((g, i) => expect(floats(g.entries[0].resource)).toEqual([i, i + 0.5, i === 0 ? -0 : -i, 1]));
    device.queue.submit([]);
    expect(writes, 'nothing changed, nothing sent').toHaveLength(1);
  });

  it('room given back is not handed out until the commands that may read it are submitted, and comes back zeroed', () => {
    const { device } = gpu();
    const arena = createArena(device);
    const a = arena.take(64);
    arena.write(a, new Float32Array(16).fill(7));
    a.destroy();
    expect(arena.take(64).offset).not.toBe(a.offset);
    arena.flush();
    const again = arena.take(64);
    expect(again.offset).toBe(a.offset);
    arena.flush();
    expect(Array.from(again.page.gpu.bytes.subarray(again.offset, again.offset + 64))).toEqual(new Array(64).fill(0));
  });

  it('leaves a buffer too large to share a page to three', () => {
    const { device } = gpu();
    const backend = backendOn(device);
    installUniformArena(backend);
    const big = { buffer: new Float32Array(8192), byteLength: 32768 };
    backend.createUniformBuffer(big);
    backend.updateBinding(big);
    expect(backend.own).toBe(1);
  });
});
