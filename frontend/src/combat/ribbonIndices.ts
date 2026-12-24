/** The sword ribbon's triangles, two between each of the `N` pairs of points and the next, into `out`, which is made once for as many as the ring holds. How
 *  many indices are live. */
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
