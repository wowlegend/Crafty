import { describe, it, expect } from 'vitest';
import { TIERS } from '../../src/render/quality.js';

describe('character ink outline is tier-independent (locked-look regression guard)', () => {
  // BUG (Kevin caught 2026-06-02): mob/boss/pet/prop inverted-hull <Outlines> appeared at
  // spawn then vanished mid-session. Root cause: every outline site gates on the quality
  // tier's `charOutline`, and the in-game PerformanceMonitor.onDecline ratchets the tier
  // ONE-WAY toward `low` under FPS pressure (more mobs => lower FPS). With low.charOutline
  // false, the signature ink contour unmounted on every entity, permanently for the session.
  //
  // FIX + DECISION: the ink outline is the LOCKED character render language (S1-B-M2b) and is
  // CHEAP (one backface mesh per object). The perf budget at `low` is recovered from the
  // genuinely-expensive toggles (ao/godRays/shadowMapSize/dprCap/renderDistance),
  // NOT from the character outline. So charOutline must be TRUE at every tier — never a
  // perf-downgrade casualty. (The fresnel rim runs at every tier too: render/feedbackGrammar.js.)
  it('charOutline is ON at every quality tier (never dropped by a perf downgrade)', () => {
    for (const tier of ['low', 'med', 'high']) {
      expect(TIERS[tier].charOutline, `${tier}.charOutline must be true (tier-independent signature ink outline)`).toBe(true);
    }
  });
});
