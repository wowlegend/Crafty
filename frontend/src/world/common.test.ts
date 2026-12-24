import { expect, it } from 'vitest';
import { isCommon, toFree } from './common.ts';

it('who is refused in the village is sent to ground that is free', () => {
  for (let a = 0; a < 6.3; a += 0.05) for (const r of [3, 20, 40, 43]) {
    const x = Math.cos(a) * r, z = Math.sin(a) * r, { go, m } = toFree(x, z, false), k = (r + m) / r;
    if (go === 'out') expect(isCommon(x * k, z * k), `${x} ${z}`).toBe(Math.min(Math.abs(x * k + 0.5), Math.abs(z * k + 0.5)) < 6);
    else expect(go).toBe('both');
  }
  expect(toFree(2, -100, false)).toEqual({ go: 'aside', m: 5 });
  expect(isCommon(2 + 5, -100)).toBe(false);
});
