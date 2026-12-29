import { describe, it, expect, vi } from 'vitest';
import { makeTouchRouter } from './touchMath.js';
import { handleTouchMove, handleTouchEnd, NUB_MAX } from './touchHandlers.js';

const T = (identifier, clientX, clientY) => ({ identifier, clientX, clientY });
const fakeCamera = () => ({ rotation: { x: 0, y: 0, order: 'YXZ' } });

describe('handleTouchMove (DI glue)', () => {
  it('move-zone drag holds the stick the way the thumb went, at a run when it is far out', () => {
    const router = makeTouchRouter();
    router.onStart(T(1, 100, 400), 1000); // left -> move
    const setStick = vi.fn();
    handleTouchMove(router, [T(1, 100, 340)], { camera: fakeCamera(), setStick, sensitivity: 1 });
    expect(setStick.mock.calls[0][0]).toBeCloseTo(0); expect(setStick.mock.calls[0][1]).toBe(1);
    handleTouchMove(router, [T(1, 112, 388)], { camera: fakeCamera(), setStick }); // a little, up and to the right: a walk that way
    const [x, y] = setStick.mock.calls[1];
    expect(x).toBeCloseTo(y); expect(Math.hypot(x, y)).toBeGreaterThan(0.5); expect(Math.hypot(x, y)).toBeLessThan(0.9);
  });

  it('move-zone inside the deadzone stands still', () => {
    const router = makeTouchRouter();
    router.onStart(T(1, 100, 400), 1000);
    const setStick = vi.fn();
    handleTouchMove(router, [T(1, 102, 401)], { camera: fakeCamera(), setStick, sensitivity: 1 });
    expect(setStick).toHaveBeenCalledWith(0, 0);
  });

  it('look-zone drag writes camera.rotation (yaw/pitch) and never walks', () => {
    const router = makeTouchRouter();
    router.onStart(T(2, 900, 400), 1000); // right -> look
    const setStick = vi.fn();
    const camera = fakeCamera();
    handleTouchMove(router, [T(2, 850, 420)], { camera, setStick, sensitivity: 1 });
    expect(camera.rotation.y).toBeCloseTo(-(-50) * 0.002, 10); // dx = 850-900 = -50 -> yaw -= dx*k
    expect(camera.rotation.x).toBeCloseTo(-(20) * 0.002, 10);  // dy = 420-400 = 20 -> pitch -= dy*k
    expect(setStick).not.toHaveBeenCalled();
  });

  it('a thumb that asked for it looks down as it slides up, and left is still left', () => {
    const router = makeTouchRouter(), camera = fakeCamera();
    router.onStart(T(2, 900, 400), 1000);
    handleTouchMove(router, [T(2, 850, 380)], { camera, setStick: vi.fn(), inverted: true });
    expect(camera.rotation.x).toBeLessThan(0);
    expect(camera.rotation.y).toBeGreaterThan(0);
  });

  it('a null camera is tolerated (look no-ops, no throw)', () => {
    const router = makeTouchRouter();
    router.onStart(T(2, 900, 400), 1000);
    expect(() => handleTouchMove(router, [T(2, 850, 420)], { camera: null, setStick: vi.fn(), sensitivity: 1 })).not.toThrow();
  });
});

describe('handleTouchEnd', () => {
  it('releasing a MOVE-zone touch ends the walk', () => {
    const router = makeTouchRouter();
    router.onStart(T(1, 100, 400), 1000);
    const setStick = vi.fn();
    handleTouchEnd(router, [T(1, 100, 400)], { setStick });
    expect(setStick).toHaveBeenCalledWith(0, 0);
  });

  it('releasing a LOOK-zone touch does NOT touch move intents', () => {
    const router = makeTouchRouter();
    router.onStart(T(2, 900, 400), 1000);
    const setStick = vi.fn();
    handleTouchEnd(router, [T(2, 900, 400)], { setStick });
    expect(setStick).not.toHaveBeenCalled();
  });
});

describe('handleTouchMove nub return', () => {
  it('returns a clamped knob offset for a move-zone drag', () => {
    const router = makeTouchRouter();
    router.onStart(T(1, 100, 400), 1000); // left half -> move zone
    const nub = handleTouchMove(router, [T(1, 160, 400)], { camera: null, setStick: () => {} });
    expect(nub).not.toBeNull();
    expect(Math.hypot(nub.x, nub.y)).toBeLessThanOrEqual(NUB_MAX + 0.001);
    expect(nub.x).toBeGreaterThan(0); // dragged right
  });
  it('clamps a far drag to NUB_MAX', () => {
    const router = makeTouchRouter();
    router.onStart(T(2, 100, 400), 1000);
    const nub = handleTouchMove(router, [T(2, 600, 400)], { camera: null, setStick: () => {} });
    expect(Math.hypot(nub.x, nub.y)).toBeCloseTo(NUB_MAX, 1);
  });
  it('returns null when only a look-zone touch moves', () => {
    const router = makeTouchRouter();
    router.onStart(T(3, 900, 400), 1000); // right half -> look zone
    const camera = { rotation: { x: 0, y: 0 } };
    const nub = handleTouchMove(router, [T(3, 920, 400)], { camera, setStick: () => {} });
    expect(nub).toBeNull();
  });
});

// B7 (18-domain review): a stray tap anywhere in the LEFT half froze a player mid-run. The router made
// EVERY left-half touch a 'move' touch, so a second left-half touch (a stray tap while the joystick is
// held) also owned the move zone -- and handleTouchEnd clears ALL four move intents when ANY move touch
// ends. So the stray tap's release ran the move cleanup and killed the held joystick.
//
// Fix: exactly ONE move touch may be active; a second concurrent left-half touch is routed to an inert
// 'ignore' zone (no move vector, no look, and its release runs no cleanup).
//
// MUTATION-PROOF: revert makeTouchRouter.onStart to `zone = clientX < w/2 ? 'move' : 'look'` (drop the
// single-owner guard) and both assertions below go RED (the stray becomes 'move' and its release clears).
describe('touch router — a stray second left-half touch must not hijack or kill the joystick (B7)', () => {
  const W = 1000;
  it('routes the FIRST left-half touch to move and a concurrent second one to inert ignore', () => {
    const router = makeTouchRouter();
    expect(router.onStart(T(1, 100, 300), W).zone).toBe('move');   // the joystick owner
    expect(router.onStart(T(2, 200, 500), W).zone).toBe('ignore'); // a stray tap while it is held
    expect(router.onStart(T(3, 800, 300), W).zone).toBe('look');   // right half is unaffected
    // the ignore touch never yields a move vector or a look delta
    expect(router.onMove(T(2, 220, 520))).toBeNull();
  });

  it('a thumb with the number of one that was lost unsaid while the page was away takes the stick', () => {
    const router = makeTouchRouter();
    router.onStart(T(0, 100, 300), W); // its lift never came
    router.keep([T(0, 120, 320)]);
    expect(router.onStart(T(0, 120, 320), W).zone).toBe('move');
    expect(router.onMove(T(0, 120, 286))).toEqual({ zone: 'move', vecX: 0, vecY: -34 });
  });

  it("the stray tap's release does NOT end the walk (no freeze); the owner's release does", () => {
    const router = makeTouchRouter();
    router.onStart(T(1, 100, 300), W); // joystick owner
    router.onStart(T(2, 200, 500), W); // stray tap

    const setStick = vi.fn();
    handleTouchEnd(router, [T(2, 200, 500)], { setStick });
    expect(setStick).not.toHaveBeenCalled();
    handleTouchEnd(router, [T(1, 100, 300)], { setStick });
    expect(setStick).toHaveBeenCalledWith(0, 0);
  });
});
