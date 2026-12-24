// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { playerFight } from '../../fight/playerFight.ts';
import { turn } from '../../../tests/_support/turn.ts';
import { GuardPad } from './GuardPad.tsx';

let ready = true;
const foe = (there: boolean) => { playerFight.foes.target = there ? ({} as typeof playerFight.foes.target) : null; };
beforeEach(() => { vi.useFakeTimers(); ready = true; vi.spyOn(playerFight, 'ready', 'get').mockImplementation(() => ready); playerFight.guard(false); });
afterEach(() => { cleanup(); foe(false); vi.restoreAllMocks(); vi.useRealTimers(); });
const pass = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
const shield = () => screen.queryByTestId('touch-guard');

describe('the guard under a thumb', () => {
  it('is there while a foe is near, and a little after', () => {
    render(<GuardPad live />);
    pass(200);
    expect(shield()).toBeNull();
    foe(true); pass(200);
    expect(shield()).not.toBeNull();
    foe(false); pass(500);
    expect(shield()).not.toBeNull();
    pass(1000);
    expect(shield()).toBeNull();
  });

  it('is up from the press to the lift of that finger, even past the last foe', () => {
    foe(true);
    render(<GuardPad live />);
    pass(200);
    fireEvent.pointerDown(shield()!, { pointerId: 3 });
    expect(playerFight.guardHeld).toBe(true);
    fireEvent.pointerUp(shield()!, { pointerId: 4 });
    foe(false); pass(3000);
    expect(playerFight.guardHeld).toBe(true);
    fireEvent.pointerUp(shield()!, { pointerId: 3 });
    expect(playerFight.guardHeld).toBe(false);
    expect(shield()).toBeNull();
  });

  it('is up again under the same thumb once a film has let go of the hero', () => {
    foe(true);
    render(<GuardPad live />);
    pass(200);
    fireEvent.pointerDown(shield()!, { pointerId: 5 });
    playerFight.hand.forget(); // what the controller does all through it (player/stride.ts), and then
    expect(playerFight.guardHeld).toBe(false);
    playerFight.resumes();
    expect(playerFight.guardHeld).toBe(true);
    fireEvent.pointerUp(shield()!, { pointerId: 5 });
    playerFight.resumes();
    expect(playerFight.guardHeld).toBe(false);
  });

  it('comes down with a panel, with the page, and with the button itself', () => {
    foe(true);
    const { rerender, unmount } = render(<GuardPad live />);
    pass(200);
    fireEvent.pointerDown(shield()!, { pointerId: 1 });
    rerender(<GuardPad live={false} />);
    expect(playerFight.guardHeld).toBe(false);
    rerender(<GuardPad live />);
    fireEvent.pointerDown(shield()!, { pointerId: 2 });
    fireEvent.blur(window);
    expect(playerFight.guardHeld).toBe(false);
    fireEvent.pointerDown(shield()!, { pointerId: 3 });
    unmount();
    expect(playerFight.guardHeld).toBe(false);
  });

  it('comes down as the phone is turned, which may take the thumb and tell nobody, and hears the next one', () => {
    foe(true);
    render(<GuardPad live />);
    pass(200);
    fireEvent.pointerDown(shield()!, { pointerId: 1 });
    act(turn);
    pass(5000);
    expect(playerFight.guardHeld).toBe(false);
    fireEvent.pointerDown(shield()!, { pointerId: 2 });
    expect(playerFight.guardHeld).toBe(true);
    fireEvent.pointerUp(shield()!, { pointerId: 2 });
    expect(playerFight.guardHeld).toBe(false);
  });
});
