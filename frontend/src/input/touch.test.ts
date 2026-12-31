// What fingers mean: the stick, the look, and which finger owns what.
import { expect, it, vi } from 'vitest';
import { handleTouchEnd, handleTouchMove, NUB_MAX } from './touchHandlers.ts';
import { chargeRingDeg, cooldownFraction, makePointerClaim } from './touchHold.ts';
import { applyLook, joystickToMove, makeTouchRouter, MAX_PITCH } from './touchMath.ts';

const at = (identifier: number, clientX: number, clientY: number) => ({ identifier, clientX, clientY }) as Touch;
const WIDE = 1000;
function hands(...down: Touch[]) {
  const router = makeTouchRouter(), setStick = vi.fn(), camera = { rotation: { x: 0, y: 0 } };
  for (const finger of down) router.onStart(finger, WIDE);
  return { router, setStick, camera, move: (...to: Touch[]) => handleTouchMove(router, to, { camera, setStick }), lift: (...up: Touch[]) => handleTouchEnd(router, up, { setStick }) };
}

it('a thumb on the left half walks the way it went, a little for a stroll and far for a run, and stands still where it came down', () => {
  const { move, setStick } = hands(at(1, 100, 400));
  expect(move(at(1, 100, 340))).toEqual({ x: 0, y: -NUB_MAX }); // the knob stays in its ring
  expect(setStick).toHaveBeenLastCalledWith(0, 1);
  move(at(1, 112, 388));
  const [x, y] = setStick.mock.lastCall!;
  expect(x).toBeCloseTo(y);
  expect(Math.hypot(x, y)).toBeGreaterThan(0.5);
  expect(Math.hypot(x, y)).toBeLessThan(0.9);
  move(at(1, 102, 401));
  expect(setStick).toHaveBeenLastCalledWith(0, 0);
});

it('a finger on the right turns the view by how far it went since last time, though it crosses to the left, and never walks', () => {
  const { move, lift, setStick, camera } = hands(at(1, 100, 400), at(2, 900, 400));
  expect(move(at(2, 850, 420))).toBeNull();
  const once = { ...camera.rotation };
  expect(once.y).toBeGreaterThan(0);
  expect(once.x).toBeLessThan(0);
  move(at(2, 800, 440));
  expect(camera.rotation.y).toBeCloseTo(2 * once.y);
  expect(camera.rotation.x).toBeCloseTo(2 * once.x);
  move(at(2, 80, 440));
  lift(at(2, 80, 440));
  expect(setStick).not.toHaveBeenCalled();
});

it('a thumb that asked for it looks down as it slides up, and left is still left', () => {
  const { router, camera, setStick } = hands(at(2, 900, 400));
  handleTouchMove(router, [at(2, 850, 380)], { camera, setStick, inverted: true });
  expect(camera.rotation.x).toBeLessThan(0);
  expect(camera.rotation.y).toBeGreaterThan(0);
});

it('a thumb with the number of one that was lost unsaid while the page was away takes the stick', () => {
  const { router, move, setStick } = hands(at(0, 100, 300)); // its lift never came
  router.keep([at(0, 120, 320)]);
  expect(router.onStart(at(0, 120, 320), WIDE).zone).toBe('move');
  move(at(0, 120, 200));
  expect(setStick).toHaveBeenLastCalledWith(0, 1);
});

it('the view stops short of straight up and straight down', () => {
  expect([applyLook(0, 0, 0, -1e5).pitch, applyLook(0, 0, 0, 1e5).pitch]).toEqual([MAX_PITCH, -MAX_PITCH]);
});

it('a stray tap beside the walking thumb neither takes the walk nor ends it; the thumb\'s own lift does, and so does a thumb the browser forgot', () => {
  const { router, move, lift, setStick } = hands(at(1, 100, 300), at(2, 200, 500));
  move(at(2, 220, 520));
  lift(at(2, 220, 520));
  expect(setStick).not.toHaveBeenCalled();
  expect(lift(at(1, 100, 300))).toBe(true);
  expect(setStick).toHaveBeenCalledWith(0, 0);
  router.onStart(at(3, 100, 300), WIDE);
  expect([router.keep([at(3, 0, 0)]), router.keep([]), router.onStart(at(4, 100, 300), WIDE).zone]).toEqual([false, true, 'move']);
});

it('a stick points one way or two that meet, all the way round', () => {
  const said = Array.from({ length: 8 }, (_, i) => joystickToMove(50 * Math.cos(i * Math.PI / 4), -50 * Math.sin(i * Math.PI / 4))).map((m) => Object.entries(m).filter(([, on]) => on).map(([way]) => way.slice(4)).join(''));
  expect(said).toEqual(['R', 'FR', 'F', 'FL', 'L', 'BL', 'B', 'BR']);
  expect([0, -0, 1].map((down) => joystickToMove(-50, down).moveL), 'west is where the circle closes').toEqual([true, true, true]);
});

it('a held button is its first finger\'s until that one lifts', () => {
  const held = makePointerClaim();
  expect([held.free(3), held.claim(3), held.claim(4), held.free(4), held.free(3), held.claim(4), held.clear(), held.clear(), held.free(4)]).toEqual([false, true, false, false, true, true, true, false, false]);
});

it('its rings show what is left of a wait and how far a charge has come, and nothing for what is ready or not known', () => {
  expect([cooldownFraction({ duration: 8, remaining: 2 }), cooldownFraction({ duration: 8, remaining: 20 })]).toEqual([0.25, 1]);
  for (const cd of [undefined, { ready: true, duration: 8, remaining: 2 }, { duration: 0, remaining: 2 }, { duration: 8, remaining: 0 }, { duration: 8, remaining: NaN }]) expect(cooldownFraction(cd)).toBeNull();
  expect([null, NaN, 0, 0.25, 1.7].map(chargeRingDeg)).toEqual([-1, -1, 0, 90, 360]);
});
