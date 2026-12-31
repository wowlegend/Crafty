// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { useGameStore } from '../store/useGameStore';
import { HOLD_MS, READ_MS } from './shot.ts';

vi.mock('@react-three/fiber', () => ({ useFrame: () => {} }));
const { Shot } = await import('./ShotView.tsx');

// The game's own listeners stand on the window too, and a film ends inside the press: what the sword or the legs hear of
// that press they act on. A finger's is let through, since it may have come down on the stick. A click or a tap ends one at the second, once
// the words can have been read.
const heard: string[] = [];
const hear = (e: Event) => { heard.push(e.type); };
const PRESSES = { mousedown: () => new MouseEvent('mousedown', { bubbles: true }), keydown: () => new KeyboardEvent('keydown', { code: 'Space', bubbles: true }), touchstart: () => new Event('touchstart', { bubbles: true }) };
beforeEach(() => { vi.useFakeTimers({ toFake: ['performance'] }); heard.length = 0; for (const type of Object.keys(PRESSES)) window.addEventListener(type, hear); });
afterEach(() => { cleanup(); for (const type of Object.keys(PRESSES)) window.removeEventListener(type, hear); useGameStore.setState({ missionShot: null }); vi.useRealTimers(); });

it.each([['mousedown', []], ['keydown', []], ['touchstart', ['touchstart']]] as const)('what the game hears of a %s that ends a film is %j, and the next one is its own', (type, once) => {
  const press = PRESSES[type];
  const at = { x: 0, y: 0, z: 0 };
  render(<Shot />);
  act(() => { useGameStore.setState({ missionShot: { at: 0, cuts: [{ from: at, look: at, ms: 9000 }] } }); });
  vi.advanceTimersByTime(HOLD_MS + 1);
  if (type !== 'keydown') {
    // A sword that was still swinging as the film came: it is told how to end it, and no more.
    act(() => { document.body.dispatchEvent(press()); });
    expect(useGameStore.getState().missionShot).not.toBeNull();
    expect(document.body.dataset.shotSkip).toBeTruthy();
    // And a hand that goes on striking ends nothing: it cannot have read that yet.
    for (let i = 0; i < 8; i++) { vi.advanceTimersByTime(330); act(() => { document.body.dispatchEvent(press()); }); }
    expect(useGameStore.getState().missionShot).not.toBeNull();
    vi.advanceTimersByTime(READ_MS);
    heard.length = 0;
  }
  act(() => { document.body.dispatchEvent(press()); });
  expect({ film: useGameStore.getState().missionShot, heard }).toEqual({ film: null, heard: once });
  act(() => { document.body.dispatchEvent(press()); });
  expect(heard).toEqual([...once, type]);
});
