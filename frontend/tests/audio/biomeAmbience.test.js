import { describe, it, expect } from 'vitest';
import { ambienceAt } from '../../src/audio/biomeAmbience.js';
import { easeShelter, feelShelter, weatherThrough } from '../../src/audio/shelter.ts';

const SNOW = [200, 232], GRASS = [60, 60], SEA = [-400, -400], OPEN = { roof: 0, deep: 0 };
const at = ([x, z], submerged, shelter) => ambienceAt(x, z, submerged, shelter);

describe('the air about the player', () => {
  it('is another on snow, on grass, at sea and with the head under', () => {
    const all = [at(SNOW), at(GRASS), at(SEA), at(SEA, true)].map((a) => a.cutoff);
    expect(all[0]).toBeGreaterThan(all[1]);
    expect(new Set(all).size).toBe(4);
    expect(at(GRASS, true), 'under water the land is not asked').toEqual(at(SEA, true));
  });

  // The storm was as loud in the deepest cave and the bell's hall as on the meadow.
  it('and the storm outside are dulled and far in a house, and all but gone deep in the rock', () => {
    const roofed = (m) => () => m, hall = feelShelter(roofed(9), 20), house = feelShelter(roofed(1.6), -1), cliff = feelShelter((way) => (way.x > 0 ? 3 : null), -1);
    expect(feelShelter(() => null, 20), 'in a pit under the open sky').toEqual({ roof: 0, deep: 0, rings: 0 });
    const heard = [cliff, house, hall].map((s) => ({ ...weatherThrough(s), wind: at(GRASS, false, s).gain }));
    expect(heard[0].loud).toBeGreaterThan(0.9);
    expect(heard[1].loud).toBeLessThan(0.8); expect(heard[1].loud, 'rain on the roof').toBeGreaterThan(0.5); expect(heard[1].cut).toBeLessThan(2500);
    expect(heard[2].loud).toBeLessThan(0.2); expect(heard[2].cut).toBeLessThan(600);
    expect(heard[1].wind).toBeLessThan(at(GRASS, false, OPEN).gain * 0.5);
    expect([house.rings, hall.rings], 'a hut does not echo, a hall does').toEqual([0, 1]);
    const now = { roof: 0, deep: 0, rings: 0 };
    for (let i = 0; i < 60; i++) easeShelter(now, hall, 1 / 60);
    expect(now.deep, 'a second past the door').toBeGreaterThan(0.9);
  });
});
