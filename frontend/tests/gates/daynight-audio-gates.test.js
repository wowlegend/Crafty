import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';
import { VOICES } from '../../src/audio/synthVoices.js';

// "Signature-fires" insurance for the day/night TRANSITION audio beats. The night siege + dawn had a
// SurvivalWarning banner + a gradual music shift but NO one-shot sting to punctuate the moment -- so the
// siege onset (the beat the onboarding nudge promises) began silently. This gate locks the two voices in,
// their SoundManager verbs, and the DayNightAudio watcher that fires them on the clock's crossings + its HUD mount.
const __dir = dirname(fileURLToPath(import.meta.url));
const read = (p) => readFileSync(resolve(__dir, '../../src', p), 'utf8');
const dna = read('ui/DayNightAudio.jsx');
const sm = read('SoundManager.jsx');
const hud = read('HUD.jsx');

describe('day/night transition audio is wired', () => {
  it('the siegeHorn + dawnChime voices are registered', () => {
    expect(typeof VOICES.siegeHorn).toBe('function');
    expect(typeof VOICES.dawnChime).toBe('function');
  });
  it('SoundManager exposes playSiegeHorn / playDawnChime', () => {
    expect(sm).toMatch(/playSiegeHorn:/);
    expect(sm).toMatch(/playDawnChime:/);
  });
  // The crossing's bus events, never the isDay edge a load also flips (W3-A N5); the horn's count at a crossing and on a
  // load is driven in the game by tests/e2e/first-night.spec.js beat (b).
  it('DayNightAudio sounds the horn on the nightfall event and the chime on the dawn event', () => {
    expect(dna).toMatch(/on\(EVENTS\.nightfall,\s*\(\)\s*=>\s*playSiegeHorn\?\.\(\)\)/);
    expect(dna).toMatch(/on\(EVENTS\.dawn,\s*\(\)\s*=>\s*playDawnChime\?\.\(\)\)/);
    expect(dna).not.toMatch(/s\.isDay/);
  });
  it('DayNightAudio is mounted in the HUD', () => {
    expect(hud).toMatch(/import DayNightAudio from '\.\/ui\/DayNightAudio'/);
    expect(hud).toMatch(/<DayNightAudio \/>/);
  });
});
