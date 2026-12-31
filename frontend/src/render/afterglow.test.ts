import { expect, test } from 'vitest';
import { afterglowAt } from './afterglow.ts';

test('the sun leaves the peaks last and comes to them first, from a line that climbs as it sinks, and a closed sky has none of it', () => {
  const at = (s: number, clear = 1) => { const { peak, line, high, red } = afterglowAt(s, clear); return { sun: peak.r, line, high, red }; };
  for (const s of [0.5, 0.2, -0.3, -1]) expect(at(s)).toMatchObject({ sun: 0, red: 0 });
  expect(at(0).sun).toBeGreaterThan(4);
  expect(at(-0.05).line).toBeGreaterThan(at(0).line + 20);
  expect(at(-0.05).high).toBeGreaterThan(at(0).high + 0.05);
  expect(at(0.05).line).toBeGreaterThan(70); // never on the hills round home, which have the sun itself or none
  expect(at(-0.02, 0)).toMatchObject({ sun: 0, red: 0 });
  // It takes the sun's place without a jump, and leaves it so.
  for (let s = -0.2; s < 0.12; s += 0.002) { const a = at(s), b = at(s + 0.002); expect(Math.abs(a.sun - b.sun)).toBeLessThan(0.35); expect(Math.abs(a.red - b.red)).toBeLessThan(0.05); }
});
