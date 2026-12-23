// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { getInput, setActive } from '../../src/input/inputState.js';
import TouchControls from '../../src/ui/TouchControls.jsx';

vi.mock('../../src/input/touchDevice.js', () => ({ isTouchDevice: () => true, isTouchUIMode: () => true }));
vi.mock('@react-three/fiber', () => ({ useFrame: () => {}, useThree: () => ({ camera: null }) }));

// A THUMB WHOSE LIFT NEVER COMES. A phone turned in the hand, or a system gesture, can take a finger away without a touchend: the
// hero ran on by himself, and the next thumb on the left was taken for a second one and moved nothing. A phone really turned in the
// middle of play is the robot's (tests/robot, `turn`).
const down = new Map();
function touch(type, id, x, y) {
  if (type === 'touchend') down.delete(id); else down.set(id, { identifier: id, target: document.body, clientX: x, clientY: y });
  const e = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(e, 'changedTouches', { value: [down.get(id) ?? { identifier: id, target: document.body, clientX: x, clientY: y }] });
  Object.defineProperty(e, 'touches', { value: [...down.values()] });
  document.body.dispatchEvent(e);
}
const size = (w, h) => { window.innerWidth = w; window.innerHeight = h; window.dispatchEvent(new Event('resize')); };
const run = (id) => { touch('touchstart', id, 150, 300); touch('touchmove', id, 150, 260); };

describe('a thumb on the stick whose lift is never told', () => {
  beforeEach(() => { down.clear(); size(956, 440); useGameStore.setState({ isAlive: true, gameStarted: true }); setActive(true); render(<TouchControls />); });
  afterEach(() => { cleanup(); setActive(false); });

  it('does not run on once the phone is turned, and the next thumb steers', () => {
    run(1);
    expect(getInput().moveF, 'SETUP: the stick runs').toBe(true);
    size(440, 956);
    expect(getInput().moveF).toBe(false);
    touch('touchmove', 1, 40, 500); // the same thumb, still down, now somewhere else
    expect(getInput().moveF || getInput().moveB || getInput().moveL).toBe(false);
    down.clear();
    run(7);
    expect(getInput().moveF, 'the new thumb').toBe(true);
  });

  it('is let go by the next touch anywhere, and a browser bar that slides away lets go of nothing', () => {
    run(1);
    size(956, 390);
    expect(getInput().moveF, 'still sideways').toBe(true);
    down.clear();
    touch('touchstart', 2, 800, 200); // a look
    expect(getInput().moveF).toBe(false);
    run(3);
    expect(getInput().moveF).toBe(true);
  });
});
