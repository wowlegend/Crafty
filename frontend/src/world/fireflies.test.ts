import { expect, it } from 'vitest';
import { fireflyIn, SQUARE_M, WAVE_M, WAVE_S, WAY, waveAt, type Under } from './fireflies.ts';

const land = (biome: Under['biome'], isWater = false) => (): Under => ({ biome, isWater, groundY: 7 });
const count = (at: ReturnType<typeof land>) => {
  const out = new Float32Array(4); let n = 0;
  for (let x = -12; x < 12; x++) for (let z = -12; z < 12; z++) for (let k = 0; k < 3; k++) if (fireflyIn(x, z, k, 5, at, out, 0)) n++;
  return n;
};

it('a warm wood is full of fireflies, a meadow has a few, and water, sand and snow have none', () => {
  expect(count(land('forest'))).toBeGreaterThan(700);
  expect(count(land('meadow'))).toBeLessThan(count(land('forest')) / 2);
  for (const at of [land('forest', true), land('desert'), land('snow')]) expect(count(at)).toBe(0);
});

it('a firefly is where it was, for everyone in that world, and in its own square', () => {
  const a = new Float32Array(4), b = new Float32Array(4);
  for (let k = 0; k < 3; k++) {
    fireflyIn(9, -4, k, 77, land('forest'), a, 0); fireflyIn(9, -4, k, 77, land('forest'), b, 0);
    expect(a).toEqual(b);
    expect(Math.floor(a[0]! / SQUARE_M)).toBe(9); expect(Math.floor(a[2]! / SQUARE_M)).toBe(-4);
  }
});

it('the light runs through the wood: it passes a place once in its time, and one further on later', () => {
  const peak = (x: number, z: number) => { let best = 0, at = 0; for (let t = 0; t < WAVE_S; t += 0.05) { const v = waveAt(x, z, t); if (v > best + 1e-6) { best = v; at = t; } } return [best, at] as const; };
  const [bright, first] = peak(0, 0), [, later] = peak(WAY[0] * WAVE_M / 4, WAY[1] * WAVE_M / 4);
  expect(bright).toBeCloseTo(1, 2);
  expect(((later - first) + WAVE_S) % WAVE_S).toBeCloseTo(WAVE_S / 4, 0);
  expect(waveAt(0, 0, WAVE_S * 0.7)).toBe(0);
});
