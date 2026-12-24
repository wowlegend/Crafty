// evenWeights.ts: the shares by which a corner of a body follows its joints, made to add up to one. three does it corner by corner through four calls each, as
// a model is unpacked: a fifth of a second for the greatest body on a slow machine, over files whose shares add up already. This looks at the numbers themselves.
import { SkinnedMesh, type BufferAttribute, type InterleavedBufferAttribute } from 'three';

/** What stands for one in numbers of this kind, or 0 where three's own way is left to it. */
const wholeOf = (a: BufferAttribute | InterleavedBufferAttribute) => {
  const { array } = a;
  return array instanceof Float32Array ? 1 : !a.normalized ? 0 : array instanceof Uint8Array ? 255 : array instanceof Uint16Array ? 65535 : 0;
};
const { normalizeSkinWeights: slowly } = SkinnedMesh.prototype;

export function evenWeights(this: SkinnedMesh) {
  const a = this.geometry.getAttribute('skinWeight'), one = wholeOf(a);
  if (!one || a.itemSize !== 4) { slowly.call(this); return; }
  const inside = 'isInterleavedBufferAttribute' in a && a.isInterleavedBufferAttribute, step = inside ? (a as InterleavedBufferAttribute).data.stride : 4, from = inside ? (a as InterleavedBufferAttribute).offset : 0;
  const w = a.array;
  for (let i = 0, o = from; i < a.count; i++, o += step) {
    const p = w[o]!, q = w[o + 1]!, r = w[o + 2]!, s = w[o + 3]!, sum = p + q + r + s;
    if (sum === one) continue;
    if (sum === 0) { w[o] = one; continue; }
    const k = one / sum;
    if (one === 1) { w[o] = p * k; w[o + 1] = q * k; w[o + 2] = r * k; w[o + 3] = s * k; } else { w[o] = Math.round(p * k); w[o + 1] = Math.round(q * k); w[o + 2] = Math.round(r * k); w[o + 3] = Math.round(s * k); }
  }
}
SkinnedMesh.prototype.normalizeSkinWeights = evenWeights;
