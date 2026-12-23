import { describe, it, expect } from 'vitest';
import { beaconFade, BEACON_GONE_M, BEACON_FULL_M } from './beaconFade.js';

// A guiding beam leads the way and steps aside on arrival: the first real-GPU dragon frames, shot at the lair, showed
// the Blight Heart's beam as a flat violet wall over a third of the screen.
describe('a guiding beam', () => {
  it('stands whole while it still has a way to show, from spawn out to its full distance', () => {
    for (const d of [BEACON_FULL_M, 150, 400, 1025]) expect(beaconFade(d), `${d} m`).toBe(1);
  });

  it('is gone where the player has arrived, as at the dragon arena 16 m from the lair', () => {
    for (const d of [0, 16, BEACON_GONE_M]) expect(beaconFade(d), `${d} m`).toBe(0);
  });

  it('eases out as the player closes, never brightening on the way in', () => {
    let last = 1;
    for (let d = BEACON_FULL_M; d >= BEACON_GONE_M; d -= 2) {
      const f = beaconFade(d);
      expect(f, `${d} m`).toBeLessThanOrEqual(last);
      last = f;
    }
    expect(beaconFade((BEACON_GONE_M + BEACON_FULL_M) / 2)).toBeCloseTo(0.5, 5);
  });
});
