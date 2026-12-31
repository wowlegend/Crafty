import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { cloudTint } from '../../src/render/cloudField.js';
import { sampleMood } from '../../src/render/mood.js';

const STORM_MOOD_BOOST = 0.85; // a storm at its height

const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

describe('the clouds\' colour', () => {
  const at = (mood, cycle = 0.25) => { const m = sampleMood(mood, cycle); return { sky: lum(m.skyMid), t: cloudTint(m, new THREE.Color()) }; };

  it('is near white by day, a shape and no lamp by night, and dark under the boss', () => {
    const day = at(0).t, night = at(0, 0.75);
    expect(lum(day)).toBeGreaterThan(0.7);
    expect(day.r / day.b, 'not the sky\'s blue, lifted').toBeGreaterThan(0.6);
    expect(lum(night.t)).toBeLessThan(0.3);
    expect(lum(night.t)).toBeGreaterThan(2 * night.sky);
    expect(lum(at(2).t)).toBeLessThan(0.1);
  });

  it('a storm darkens it by day, the more the fuller it is, and leaves the night\'s alone', () => {
    const noon = [0, 0.5, STORM_MOOD_BOOST, 1].map((mood) => lum(at(mood).t));
    for (let i = 1; i < noon.length; i++) expect(noon[i]).toBeLessThan(noon[i - 1]);
    expect(noon[2]).toBeLessThan(0.5 * noon[0]);
    expect(noon[3], 'still there').toBeGreaterThan(0.1);
    const night = at(STORM_MOOD_BOOST, 0.75);
    expect(lum(night.t)).toBeGreaterThan(0.85 * lum(at(0, 0.75).t));
    expect(lum(night.t)).toBeGreaterThan(2 * night.sky);
  });
});
