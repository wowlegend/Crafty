import { expect, it } from 'vitest';
import { readsOf } from './glow.ts';

/** A blur's reads laid over texels `fine` to one of its own: what each gives. */
const over = (reads: [number, number][], fine: number) => {
  const got = new Map<number, number>();
  const give = (at: number, w: number) => { const x = at * fine + (fine - 1) / 2, i = Math.floor(x), f = x - i; got.set(i, (got.get(i) ?? 0) + w * (1 - f)); if (f > 1e-9) got.set(i + 1, (got.get(i + 1) ?? 0) + w * f); };
  for (const [at, w] of reads) { give(at, w); if (at) give(-at, w); }
  return [...got].sort(([a], [b]) => a - b).map(([, w]) => w);
};

it('spreads a spark evenly: brightest in its middle and never brighter further out', () => {
  for (const wide of [0.87, 1.6, 2.3, 3, 3.67]) for (const fine of [1, 2]) {
    const seen = over(readsOf(wide, fine === 2), fine), top = seen.indexOf(Math.max(...seen));
    expect(seen.reduce((a, b) => a + b)).toBeCloseTo(1, 6);
    for (let i = top + 1; i < seen.length; i++) expect(seen[i], `${wide} over ${fine}, ${i - top} out`).toBeLessThanOrEqual(seen[i - 1]! + 1e-9);
  }
});
