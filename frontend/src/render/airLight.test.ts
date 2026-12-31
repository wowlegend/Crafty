import { describe, expect, it } from 'vitest';
import { airThick, roofed } from './airLight.ts';

const noon = { keyDir: [0.2, 0.9, 0.1] as [number, number, number], storm: 0, daylight: 1 }, dawn = { ...noon, keyDir: [-0.9, 0.08, 0.4] as [number, number, number] };

describe('the light on the air', () => {
  it('costs nothing in a meadow at noon, in a storm or under the ground', () => {
    expect(airThick(noon, 2, 0)).toBe(0);
    expect(airThick({ ...dawn, storm: 1 }, 30, 0)).toBe(0);
    expect(airThick(dawn, 30, 1)).toBe(0);
  });
  it('shows in a wood at any hour, and in the open while the light is low', () => {
    expect(airThick(noon, 20, 0)).toBeGreaterThan(0.2);
    expect(airThick(dawn, 0, 0), 'no tree cuts it into beams').toBe(0);
    expect(airThick(dawn, 4, 0)).toBeGreaterThan(0.05);
    expect(airThick(dawn, 4, 0)).toBeLessThan(airThick(dawn, 20, 0));
  });
  it('falls in shafts only through a thick roof, from a light high enough to come through it', () => {
    expect(roofed(noon, 30, 0)).toBeGreaterThan(0.9);
    expect(roofed(noon, 6, 0)).toBe(0);
    expect(roofed(dawn, 30, 0)).toBe(0);
    expect(roofed({ ...noon, storm: 1 }, 30, 0)).toBe(0);
  });
});
