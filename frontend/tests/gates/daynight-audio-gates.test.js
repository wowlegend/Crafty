import { describe, it, expect } from 'vitest';
import { VOICES } from '../../src/audio/synthVoices.ts';

describe('day/night transition audio is wired', () => {
  it('the siegeHorn + dawnChime voices are registered', () => {
    expect(typeof VOICES.siegeHorn).toBe('function');
    expect(typeof VOICES.dawnChime).toBe('function');
  });
});
