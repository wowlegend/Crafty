// standIn.ts: what stands in for a picture that is not there yet. three writes a surface's program by the picture it holds at that moment, and keeps it: a DataTexture as it comes is
// read point by point and held at its edges, so whatever took its place was read that way too, and of two that hold the same one it makes one. Every cloud in the sky had steps for it,
// and jumped to its next shape where it should have faded into it.
import { ClampToEdgeWrapping, DataTexture, LinearFilter, type Wrapping } from 'three';

/** One texel, read as smoothly as what will take its place. Each picture needs its own; `wrapS` and `wrapT` say how that one goes on past its edges. */
export function standIn([r, g, b, a] = [0, 0, 0, 0], wrapS: Wrapping = ClampToEdgeWrapping, wrapT: Wrapping = ClampToEdgeWrapping) {
  // oxlint-disable-next-line crafty/never -- this is the one that reads smoothly
  const t = new DataTexture(new Uint8Array([r!, g!, b!, a!]), 1, 1);
  t.magFilter = t.minFilter = LinearFilter;
  t.wrapS = wrapS; t.wrapT = wrapT;
  t.needsUpdate = true;
  return t;
}
