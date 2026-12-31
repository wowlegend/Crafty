import { it } from 'vitest';
import { growTree, VARIANTS } from '../../src/render/trees/growTree.ts';
it('x', () => {
  for (const kind of Object.keys(VARIANTS)) for (const level of [0, 1]) {
    let out = ''; 
    for (const v of [0]) { const { place, look, index } = growTree(kind as never, v, level, true) as unknown as { place: Float32Array; look: Uint8Array; index: ArrayLike<number> };
      const by: Record<string, [number, number]> = {}; let leaf = 0;
      for (let i = 0; i < index.length; i += 3) { const t = [index[i]!, index[i + 1]!, index[i + 2]!], P = t.map((k) => [place[k * 5]!, place[k * 5 + 1]!, place[k * 5 + 2]!]), [A, B, C] = P as [number[], number[], number[]];
        const u = [0, 1, 2].map((k) => B[k]! - A[k]!), w = [0, 1, 2].map((k) => C[k]! - A[k]!), n = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!], ar = Math.hypot(...n); if (ar < 1e-7) continue;
        const N = [0, 1, 2].map((c) => t.reduce((s, k) => s + look[k * 16 + c]! / 127.5 - 1, 0)), d = n[0]! * N[0]! + n[1]! * N[1]! + n[2]! * N[2]!;
        const skin = look[t[0]! * 16 + 13]!, name = skin > 127 ? 'leaf' : skin > 40 ? 'snow' : `bark${look[t[0]! * 16 + 12]}`; const q = (by[name] ??= [0, 0]); q[d > 0 ? 0 : 1] += ar / 2; if (name === 'leaf') leaf++; }
      out += Object.entries(by).map(([k, [a, b]]) => `${k} out ${a.toFixed(1)} in ${b.toFixed(1)}`).join(' | '); }
    console.log(`${kind} ${level}: ${out}`);
  }
});
