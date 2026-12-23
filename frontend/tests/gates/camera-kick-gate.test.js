import { describe, it, expect } from 'vitest';
import { KICK_PROFILES } from '../../src/game/cameraKick.js';

describe('camera-kick profiles are all dispatched (game-feel)', () => {
  it('KICK_PROFILES defines melee/cast/slam/land', () => {
    for (const k of ['melee', 'cast', 'slam', 'land']) {
      expect(KICK_PROFILES[k], `${k} profile missing`).toBeTruthy();
    }
  });
});
