import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { breathe, COUNTRY_AIR, hazed, shownAt } from './countryAir.ts';

const fresh = () => ({ light: [1, 1, 1], fill: [1, 1, 1], haze: [1, 1, 1], much: 0, sky: 0, thick: 0, mist: 0, deck: 0, wet: 0, colour: 0, wings: 0, wisps: 0, glint: 0, skim: 0, floor: 0 });

describe('the air of each land', () => {
  it('comes in as one walks, is whole after a jump, and at a border is half of each', () => {
    const walked = fresh(), jumped = fresh(), border = fresh();
    breathe(['swamp'], 40, 1 / 60, walked);
    breathe(['swamp'], 40, Infinity, jumped);
    breathe(['swamp', 'plains'], 40, Infinity, border);
    expect(walked.mist).toBeLessThan(COUNTRY_AIR.swamp.mist * 0.01);
    expect(jumped.mist).toBe(COUNTRY_AIR.swamp.mist);
    expect(jumped.floor).toBe(40);
    expect(border.mist).toBeCloseTo(COUNTRY_AIR.swamp.mist / 2);
  });
  it('colours the distance without lighting or darkening it much, and leaves a blood moon red', () => {
    const y = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
    for (const [land, a] of Object.entries(COUNTRY_AIR)) {
      const c = new THREE.Color(0.55, 0.68, 0.85);
      expect(Math.abs(y(hazed(c.clone(), 1, a)) / y(c) - 1), land).toBeLessThan(0.15);
    }
    expect(shownAt(0, 1)).toBe(0);
  });
});
