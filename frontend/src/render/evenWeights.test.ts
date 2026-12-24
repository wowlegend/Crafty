import { expect, it } from 'vitest';
import { BufferAttribute, BufferGeometry, InterleavedBuffer, InterleavedBufferAttribute, SkinnedMesh } from 'three';

const threes = SkinnedMesh.prototype.normalizeSkinWeights;
const { evenWeights } = await import('./evenWeights.ts');

it('leaves a body with the shares three would give it', () => {
  let seed = 3;
  const roll = (n: number) => { seed = (seed * 16807) % 2147483647; return seed % n; };
  const some = (n: number, most: number) => Array.from({ length: n * 4 }, (_, i) => (i < 4 ? 0 : roll(most)));
  for (const make of [
    () => new BufferAttribute(new Uint8Array(some(400, 128)), 4, true), () => new BufferAttribute(new Uint16Array(some(400, 30000)), 4, true),
    () => new BufferAttribute(new Float32Array(some(400, 90)).map((v) => v / 100), 4), () => new BufferAttribute(new Int8Array(some(40, 120)), 4, true),
    () => new InterleavedBufferAttribute(new InterleavedBuffer(new Uint8Array(some(800, 128)), 8), 4, 4, true),
  ]) {
    const of = (even: () => void) => { const at = seed, mesh = new SkinnedMesh(new BufferGeometry().setAttribute('skinWeight', make())); seed = at; even.call(mesh); return Array.from(mesh.geometry.getAttribute('skinWeight').array); };
    const mine = of(evenWeights), his = of(threes);
    expect(Math.max(...mine.map((v, i) => Math.abs(v - his[i]!)))).toBeLessThanOrEqual(mine.some((v) => v > 1) ? 1 : 1e-6);
    seed = seed * 7 % 2147483647;
  }
});
