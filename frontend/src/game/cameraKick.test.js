import { describe, it, expect } from 'vitest';
import { makeKick, addKick, stepKick, KICK_PROFILES, localToWorldKick, hurtKick } from './cameraKick.js';
import { hitDirection } from './damageDirection.js';

describe('cameraKick', () => {
  it('addKick injects an impulse the next step returns (decayed by < one full frame)', () => {
    const k = makeKick();
    addKick(k, [0, -0.2, 0]);
    const o = stepKick(k, 0.016);
    expect(o.y).toBeLessThan(0);           // kicked down
    expect(o.y).toBeGreaterThan(-0.2);     // already decaying
  });

  it('accumulates concurrent kicks (no overwrite) + never NaNs', () => {
    const k = makeKick();
    addKick(k, [0.1, 0, 0]); addKick(k, [0.1, 0, 0]);
    const o = stepKick(k, 0.016);
    expect(o.x).toBeGreaterThan(0.1);
    expect(Number.isNaN(o.x)).toBe(false);
  });

  it('localToWorldKick maps a camera-local profile to a world impulse along the flat look-dir', () => {
    // looking down +z (fwdX=0,fwdZ=1): forward-local maps onto +z, up stays world-up
    const back = localToWorldKick(0, 1, [0, -0.07, -0.09]); // back = -z (component-wise: ±0 is meaningless here)
    expect(back[0]).toBeCloseTo(0, 6);
    expect(back[1]).toBeCloseTo(-0.07, 6);
    expect(back[2]).toBeCloseTo(-0.09, 6);
    // looking down +x: forward-local maps onto +x
    const w = localToWorldKick(1, 0, [0, 0, 0.1]);
    expect(w[0]).toBeCloseTo(0.1, 6);
    expect(w[1]).toBeCloseTo(0, 6);
    expect(w[2]).toBeCloseTo(0, 6);
  });

  it('a RIGHT-local kick maps onto screen-right = flatForward x worldUp (not its negation)', () => {
    const w = localToWorldKick(0.6, 0.8, [1, 0, 0]);
    expect(w[0]).toBeCloseTo(-0.8, 6);
    expect(w[1]).toBeCloseTo(0, 6);
    expect(w[2]).toBeCloseTo(0.6, 6);
    // and right stays perpendicular to forward (dot == 0)
    expect(w[0] * 0.6 + w[2] * 0.8).toBeCloseTo(0, 6);
  });

  it('hurtKick: a hit from the left and one from the right kick the camera to opposite sides, each away from its blow', () => {
    const player = { x: 3, z: -2 };
    let n = 0;
    for (const yaw of [0, 0.7, 2.5, -1.9]) {
      const fwd = [-Math.sin(yaw), -Math.cos(yaw)], right = [Math.cos(yaw), -Math.sin(yaw)];
      const sideways = {};
      for (const [name, local] of [['left', [-1, 0]], ['right', [1, 0]], ['ahead', [0, 1]], ['behind', [0, -1]]]) {
        const src = { x: player.x + 2 * (local[0] * right[0] + local[1] * fwd[0]), z: player.z + 2 * (local[0] * right[1] + local[1] * fwd[1]) };
        const angle = hitDirection(player, src, yaw);
        const [kx, ky, kz] = localToWorldKick(fwd[0], fwd[1], hurtKick(angle));
        const away = [(player.x - src.x) / 2, (player.z - src.z) / 2];
        expect(kx * away[0] + kz * away[1], `yaw ${yaw}: a hit from the ${name} did not push the camera away from it`).toBeCloseTo(-KICK_PROFILES.hurt[2], 6);
        expect(ky, `yaw ${yaw}: the hurt kick lost its down`).toBeCloseTo(KICK_PROFILES.hurt[1], 6);
        sideways[name] = kx * right[0] + kz * right[1];
        n++;
      }
      expect(sideways.left, `yaw ${yaw}: a hit from the left did not kick the camera right`).toBeGreaterThan(0.1);
      expect(sideways.right, `yaw ${yaw}: a hit from the right did not kick the camera left`).toBeLessThan(-0.1);
    }
    expect(n).toBe(16);
    // A hit with no source position (lastHitDir.angle null) keeps the profile: down and straight back.
    expect(hurtKick(null)).toEqual(KICK_PROFILES.hurt);
  });
});
