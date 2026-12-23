// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';

/**
 * W3-A B1: a beast form holds the camera 4.5 m behind the body (game/transformCam.js), so the systems that follow the
 * player read the body's eye (game/playerPoint.js), not the camera. This drives PositionTracker, the store's
 * playerPosition mirror, through its real frame callback (R3F stubbed) with the camera held away from the body.
 */
const h = vi.hoisted(() => ({ frame: null, camera: null }));
vi.mock('@react-three/fiber', () => ({
  useFrame: (cb) => { h.frame = cb; },
  useThree: () => ({ camera: h.camera }),
}));

const { PositionTracker } = await import('../../src/systems/PositionTracker.tsx');
const { useGameStore } = await import('../../src/store/useGameStore.jsx');
const { setPlayerPoint, clearPlayerPoint } = await import('../../src/game/playerPoint.ts');
const { EYE_HEIGHT_M } = await import('../../src/combat/swingOrigin.ts');

afterEach(() => { cleanup(); clearPlayerPoint(); vi.restoreAllMocks(); });

function tick() {
  vi.spyOn(performance, 'now').mockReturnValue(1e9 + Math.random());
  h.frame();
}

describe('the systems that follow the player read its point, not the camera', () => {
  it('PositionTracker publishes the body\'s eye while the camera is held behind it', () => {
    h.camera = { position: { x: 40, y: 80, z: 40 } };
    render(<PositionTracker />);
    setPlayerPoint({ x: 10, y: 50, z: -20 });
    tick();
    expect(useGameStore.getState().playerPosition).toEqual({ x: 10, y: Math.round(50 + EYE_HEIGHT_M), z: -20 });
  });

  it('with no point set (capture, a lookbook pose) it publishes the camera, as before', () => {
    h.camera = { position: { x: 40, y: 80, z: 40 } };
    render(<PositionTracker />);
    tick();
    expect(useGameStore.getState().playerPosition).toEqual({ x: 40, y: 80, z: 40 });
  });
});
