// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { setActive, getInput } from '../../src/input/inputState.ts';
import TouchControls from '../../src/ui/TouchControls.jsx';

// Pause under the thumb that is not on the stick. A browser makes no click of a tap while another finger is down, so the
// lift pauses (input/touchTap.ts); and it calls off the click that would otherwise follow, which is hit-tested after the
// lift, on the resume overlay that just went up under the finger, and would resume play at once. jsdom has no hit-testing
// and makes no click, so what is read is the lift's own effect and whether it called the click off.
// The lived check is tests/e2e/pause-freezes-world.spec.js (the touch case), which CI runs.

vi.mock('../../src/input/touchDevice.ts', async (orig) => ({
  ...(await orig()),
  isTouchDevice: () => true,
  isTouchUIMode: () => true,
}));

afterEach(() => {
  cleanup();
  setActive(false);
});

// jsdom lays nothing out: every box is the point 0,0.
const lift = (el, x = 0, y = 0) => !fireEvent.touchEnd(el, { changedTouches: [{ identifier: 2, target: el, clientX: x, clientY: y }] });

describe('the touch Pause', () => {
  it('pauses on the lift, with no click to come', () => {
    setActive(true);
    render(<TouchControls isWorldBuilt />);
    const calledOff = lift(screen.getByTestId('touch-pause'));
    expect(getInput().active, 'the lift did not pause: with the other thumb on the stick nothing else will').toBe(false);
    expect(calledOff, 'a click follows the lift, onto the resume overlay').toBe(true);
    expect(screen.queryByTestId('touch-pause'), 'the Pause control is still offered while paused').toBeNull();
  });

  it('does nothing when the finger slid off before it lifted, and pauses for a click with no touch', () => {
    setActive(true);
    render(<TouchControls isWorldBuilt />);
    lift(screen.getByTestId('touch-pause'), 90, 0);
    expect(getInput().active, 'a finger that slid away paused').toBe(true);
    fireEvent.click(screen.getByTestId('touch-pause'));
    expect(getInput().active).toBe(false);
  });
});
