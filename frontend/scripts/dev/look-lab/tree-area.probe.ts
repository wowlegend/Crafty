import { it } from 'vitest';
import { growTree } from '../../src/render/trees/growTree.ts';
it('x', () => {
  for (const level of [0, 1]) for (const v of [0, 1, 2, 3]) {
    const g = growTree('snowpine' as never, v, level, true) as unknown as { place: Float32Array; look: Uint8Array; index: ArrayLike<number>; parts?: unknown };
    const all = (g as any).place ? g : (g as any).m?.arrays?.() ?? g; const { place, look, index } = all as typeof g;
    if (!place) { console.log(Object.keys(g)); return; }
    let snow = 0, sa = 0, leaf = 0, la = 0, bark = 0, ba = 0, up = 0;
    for (let i = 0; i < index.length; i += 3) { const [a, b, c] = [index[i]!, index[i + 1]!, index[i + 2]!], P = (k: number) => [place[k * 5]!, place[k * 5 + 1]!, place[k * 5 + 2]!] as const, [A, B, C] = [P(a), P(b), P(c)];
      const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], w = [C[0] - A[0], C[1] - A[1], C[2] - A[2]], n = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!], ar = Math.hypot(...n) / 2;
      const isLeaf = look[a * 16 + 13]! > 127, white = look[a * 16 + 4]! > 200;
      if (isLeaf) { leaf++; la += ar; } else if (white) { snow++; sa += ar; up += Math.hypot(n[0]!, n[2]!) / 2; } else { bark++; ba += ar; } }
    console.log(`level ${level} v${v}: tris ${index.length / 3} | snow ${snow} ${sa.toFixed(0)} m2 (seen from the side ${(up / Math.PI).toFixed(0)}) | leaf ${leaf} ${la.toFixed(0)} m2 | bark ${bark} ${ba.toFixed(0)} m2`);
  }
});
