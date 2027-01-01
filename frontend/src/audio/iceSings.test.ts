import { expect, it } from 'vitest';
import { iceCall } from './iceSings.ts';

it('a call of the ice falls from high to low, is never louder than full, and ends in silence', () => {
  const rate = 8000, crossings = (s: Float32Array, from: number, to: number) => { let n = 0; for (let i = from + 1; i < to; i++) if ((s[i]! > 0) !== (s[i - 1]! > 0)) n++; return n; };
  for (const k of [0, 1, 2, 3]) {
    const call = iceCall(rate, k);
    let most = 0; for (const v of call) { expect(Number.isFinite(v)).toBe(true); most = Math.max(most, Math.abs(v)); }
    expect(most).toBeGreaterThan(0.5); expect(most).toBeLessThanOrEqual(1);
    expect(Math.abs(call.at(-1)!)).toBeLessThan(0.01);
    if (k < 3) expect(crossings(call, 0, 800)).toBeGreaterThan(2 * crossings(call, 6400, 7200));
  }
});
