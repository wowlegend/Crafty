import { describe, it, expect } from 'vitest';
import { paradeOf, paradePose, PARADE_MAX, PARADE_R } from './creatureParade.js';

const LEGENDS = new Set(['ashwhale', 'orrery']);
const isLegend = (id) => LEGENDS.has(id);

describe('the title screen\'s creature parade', () => {
  it('walks the legendaries first, then the rest in their order, and no more than fit', () => {
    expect(paradeOf(['coilet', 'orrery', 'rimelet'], isLegend)).toEqual(['orrery', 'coilet', 'rimelet']);
    expect(paradeOf(undefined, isLegend)).toEqual([]);
    const many = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'ashwhale'];
    expect(paradeOf(many, isLegend)).toEqual(['ashwhale', 'a', 'b', 'c', 'd', 'e']);
    expect(PARADE_MAX).toBe(6);
  });

  it('keeps every creature on the plinth behind the hero, out of the lower frame the menu covers', () => {
    for (let n = 1; n <= PARADE_MAX; n++) {
      for (let i = 0; i < n; i++) {
        for (let t = 0; t < 120; t += 0.7) {
          const { x, z } = paradePose(i, n, t);
          expect(Math.hypot(x, z)).toBeCloseTo(PARADE_R, 9);
          expect(z, `creature ${i} of ${n} at ${t}s walked in front of the hero`).toBeLessThan(0.2);
        }
      }
    }
  });

  it('faces the way it walks', () => {
    const dt = 0.01;
    for (const t of [1, 7, 13.5, 20]) {
      const a = paradePose(1, 3, t), b = paradePose(1, 3, t + dt);
      const heading = Math.atan2(b.x - a.x, b.z - a.z);
      expect(Math.abs(Math.atan2(Math.sin(heading - a.yaw), Math.cos(heading - a.yaw))), `at ${t}s`).toBeLessThan(0.05);
    }
  });

  it('spreads its walkers apart rather than stacking them', () => {
    const xs = [0, 1, 2, 3].map((i) => paradePose(i, 4, 0).x);
    for (let i = 1; i < xs.length; i++) expect(Math.abs(xs[i] - xs[i - 1])).toBeGreaterThan(0.4);
  });
});
