import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { airOf, makeAir } from './air.ts';
import { sampleMood } from './mood.ts';
import { breathe, COUNTRY_AIR, countryAt, hazed, shownAt } from './countryAir.ts';

const fresh = () => ({ light: [1, 1, 1], fill: [1, 1, 1], haze: [1, 1, 1], much: 0, sky: 0, thick: 0, mist: 0, deck: 0, wet: 0, colour: 0, wings: 0, wisps: 0, glint: 0, skim: 0, floor: 0, valley: 0 });

describe('the air of each land', () => {
  it('comes in as one walks, is whole after a jump, and at a border is half of each', () => {
    const walked = fresh(), jumped = fresh(), border = fresh();
    breathe(['swamp'], 70, 40, 1 / 60, walked);
    breathe(['swamp'], 70, 40, Infinity, jumped);
    breathe(['swamp', 'plains'], 70, 40, Infinity, border);
    expect(walked.mist).toBeLessThan(COUNTRY_AIR.swamp.mist * 0.01);
    expect(jumped.mist).toBe(COUNTRY_AIR.swamp.mist);
    expect([jumped.floor, jumped.valley]).toEqual([70, 40]);
    expect(border.mist).toBeCloseTo(COUNTRY_AIR.swamp.mist / 2);
  });
  it('lays the morning mist in the valley under a village on a hill, and hangs a swamp\'s own where one stands', () => {
    const over = (land, cycle) => { const a = fresh(); breathe([land], 90, 55, Infinity, a); return airOf(sampleMood(0, cycle), 0, makeAir(), undefined, a); };
    expect(over('plains', 0.02).floor).toBeCloseTo(55, 1);
    expect(over('swamp', 0.25).floor).toBeGreaterThan(85);
    expect(over('swamp', 0.25).mist).toBeGreaterThan(over('plains', 0.25).mist * 10);
  });
  it('keeps a lake clear among jungles, and a swamp\'s own pools its own', () => {
    expect(['jungle', 'swamp'].map((biome) => countryAt({ biome, groundY: 14 }))).toEqual(['sea', 'sea']);
    expect([['jungle', 40], ['swamp', 26]].map(([biome, groundY]) => countryAt({ biome, groundY }))).toEqual(['jungle', 'swamp']);
    expect(COUNTRY_AIR.sea.thick).toBe(0);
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
