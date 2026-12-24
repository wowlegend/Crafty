/**
 * The sword ribbon's triangles: two between each captured pair of points and the next. Fills `out` and reports how many indices are live.
 *
 * The ribbon rebuilt its index buffer, both vertex buffers and three BufferAttributes EVERY FRAME of
 * every swing. Swapping a BufferAttribute also forces a full GPU re-upload, where updating in place with
 * `needsUpdate` re-uploads the same bytes without the churn -- so the allocation was buying nothing.
 *
 * The caller sizes `out` once at the ring's capacity and calls setDrawRange with the returned count,
 * which is what lets a fixed buffer draw a variable-length ribbon.
 *
 * `N` is the point-pairs currently live; returns the live index count (6 * (N-1)), clamped to `out`.
 */
export function fillRibbonIndices(out: Uint16Array, N: number): number {
  const quads = Math.max(0, Math.min(N - 1, Math.floor(out.length / 6)));
  for (let i = 0; i < quads; i++) {
    out[i * 6 + 0] = 2 * i;
    out[i * 6 + 1] = 2 * i + 1;
    out[i * 6 + 2] = 2 * i + 2;
    out[i * 6 + 3] = 2 * i + 1;
    out[i * 6 + 4] = 2 * i + 3;
    out[i * 6 + 5] = 2 * i + 2;
  }
  return quads * 6;
}
