import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { getToonGradient, TOON, OUTLINE, RIM } from '../../src/render/characterStyle.js';

describe('characterStyle', () => {
  it('the toon ramp has a shade side, a lit side and one short soft turn between them', () => {
    const g = getToonGradient();
    expect(getToonGradient()).toBe(g); // memoized: every toon material shares it
    expect(g.magFilter).toBe(THREE.LinearFilter);
    const row = Array.from({ length: g.image.width }, (_, i) => g.image.data[i * 4] / 255);
    expect(row[0]).toBeCloseTo(TOON.shadow, 2);
    expect(row.at(-1)).toBeCloseTo(TOON.lit, 2);
    for (let i = 1; i < row.length; i++) expect(row[i]).toBeGreaterThanOrEqual(row[i - 1]);
    const turning = row.filter((v) => v > TOON.shadow + 0.01 && v < TOON.lit - 0.01).length / row.length;
    expect(turning, 'the turn is a gradient, not a band').toBeLessThan(0.25);
    expect(turning, 'the turn is a hard step again: it cuts sculpted faces into islands').toBeGreaterThan(0.08);
  });

  it('config constants are in sane stylized ranges', () => {
    expect(TOON.shadow).toBeGreaterThan(0.3);
    expect(TOON.shadow).toBeLessThan(TOON.lit);
    expect(OUTLINE.mob.thickness).toBeGreaterThan(0);
    expect(RIM.strength).toBeGreaterThan(0);
  });
});
