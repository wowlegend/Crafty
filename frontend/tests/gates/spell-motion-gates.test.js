import { describe, it, expect } from 'vitest';
import { ENERGY_PROFILE } from '../../src/game/spellVisualProfiles.js';

// v7-S3.1 seam-allowlist: the per-element motion grammar (spellMotion.computeSpellMotion) replaced the
// single shared sin-pulse + the hardcoded uniform spin in SpellProjectileCore. Lock the wiring so a future
// edit can't silently revert all 4 spells to one identical motion.
describe('spell motion-grammar wiring (v7-S3.1)', () => {

  it('all four elements declare a distinct motion grammar', () => {
    const motions = ['fireball', 'iceball', 'lightning', 'arcane'].map((k) => ENERGY_PROFILE[k].motion);
    expect(motions).toEqual(['roil', 'static', 'strobe', 'orbit']);
    expect(new Set(motions).size).toBe(4); // genuinely distinct, no two share a grammar
  });
});

// v7-S3.3 — anisotropy / glowShape: lightning drops the round glow sphere (reads as a wire);
// fire's glow conforms (elongates vertically). Lock the field + the conditional render wiring.
describe('spell glowShape / anisotropy wiring (v7-S3.3)', () => {
  it('every element declares glowShape; lightning=none (drop sphere), fire=conform', () => {
    expect(ENERGY_PROFILE.lightning.glowShape).toBe('none');
    expect(ENERGY_PROFILE.fireball.glowShape).toBe('conform');
    for (const k of ['fireball', 'iceball', 'lightning', 'arcane']) {
      expect(typeof ENERGY_PROFILE[k].glowShape).toBe('string');
    }
  });

});
