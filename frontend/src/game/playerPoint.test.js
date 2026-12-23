import { describe, it, expect, afterEach } from 'vitest';
import { setPlayerPoint, clearPlayerPoint, playerPoint } from './playerPoint.ts';
import { EYE_HEIGHT_M } from '../combat/swingOrigin.ts';

describe('playerPoint (W3-A B1): the body\'s eye for the systems that follow the player', () => {
  afterEach(() => clearPlayerPoint());
  const camera = { x: 9, y: 9, z: 9 };

  it('reads the camera while unset (capture, a lookbook pose, no player)', () => {
    expect(playerPoint(camera)).toBe(camera);
  });

  it('once written, is the body\'s steady eye, wherever the camera is', () => {
    setPlayerPoint({ x: 1, y: 50, z: -2 });
    expect(playerPoint(camera)).toEqual({ x: 1, y: 50 + EYE_HEIGHT_M, z: -2 });
  });

  it('a clear hands it back to the camera', () => {
    setPlayerPoint({ x: 1, y: 50, z: -2 });
    clearPlayerPoint();
    expect(playerPoint(camera)).toBe(camera);
  });
});
