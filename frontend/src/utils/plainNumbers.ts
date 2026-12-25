// plainNumbers.ts: a shape's numbers as they lie in its array. three's getX and its kin make a call or two of each and see to its scale every time: over the
// thirty thousand corners of a body, a tenth of a second of a slow machine.
import type { BufferAttribute, InterleavedBufferAttribute } from 'three';

/** `numbers[from + corner * step + k]` is a corner's `k`th number, and `one` what stands for one. */
export interface Plain { numbers: BufferAttribute['array']; from: number; step: number; one: number }
export function plainNumbers(a: BufferAttribute | InterleavedBufferAttribute): Plain {
  const inside = 'isInterleavedBufferAttribute' in a && a.isInterleavedBufferAttribute ? a as InterleavedBufferAttribute : null, { array } = a;
  const one = !a.normalized ? 1 : array instanceof Uint8Array ? 255 : array instanceof Uint16Array ? 65535 : array instanceof Int8Array ? 127 : array instanceof Int16Array ? 32767 : 1;
  return { numbers: array, from: inside?.offset ?? 0, step: inside?.data.stride ?? a.itemSize, one };
}
