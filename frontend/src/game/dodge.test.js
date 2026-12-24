import { describe, it, expect } from 'vitest';
import { planarBasis, dodgeDirection, isDodgeInvincible } from './dodge.js';

const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

describe('planarBasis', () => {
  it('degenerate XZ (camera straight up/down) falls back to forward (0,0,-1)', () => {
    const b = planarBasis(0, 0);
    expect(near(b.fwdX, 0) && near(b.fwdZ, -1)).toBe(true);
  });
});

describe('dodgeDirection', () => {
  it('no directional input dodges FORWARD', () => {
    const d = dodgeDirection(0, -1, {});
    expect(near(d.x, 0) && near(d.z, -1)).toBe(true);
  });
  it('diagonal (moveF + moveR) is the normalized 45° vector', () => {
    const d = dodgeDirection(0, -1, { moveF: true, moveR: true });
    const k = Math.SQRT1_2;
    expect(near(d.x, k) && near(d.z, -k)).toBe(true);
    expect(near(Math.hypot(d.x, d.z), 1)).toBe(true);
  });
  it('opposing inputs cancel to FORWARD (W+S, looking -Z)', () => {
    const d = dodgeDirection(0, -1, { moveF: true, moveB: true });
    expect(near(d.x, 0) && near(d.z, -1)).toBe(true);
  });
});

describe('isDodgeInvincible', () => {
  it('invincible while active AND within the i-frame window (inclusive)', () => {
    expect(isDodgeInvincible(true, 0.1, 0.2)).toBe(true);
    expect(isDodgeInvincible(true, 0.2, 0.2)).toBe(true); // <= boundary
  });
  it('not invincible once past the i-frame window', () => {
    expect(isDodgeInvincible(true, 0.3, 0.2)).toBe(false);
  });
});
