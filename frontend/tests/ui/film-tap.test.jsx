// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

vi.mock('@react-three/fiber', async (real) => ({ ...await real(), useFrame: () => {} }));
vi.mock('../../src/input/touchDevice', async (real) => ({ ...await real(), isTouchDevice: () => true, isTouchUIMode: () => true }));
import TouchControls from '../../src/ui/TouchControls.jsx';
import { Shot } from '../../src/missions/ShotView.tsx';
import { HOLD_MS } from '../../src/missions/shot.ts';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { getInput, resetInput, setActive } from '../../src/input/inputState.js';

// A film hides the thumb's buttons, and each of them asks for the finger itself (pointer-events: auto): the page's own rule has to reach them,
// or the tap that ends the film opens a bag nobody saw.
const rule = [...readFileSync('src/index.css', 'utf8').matchAll(/html\[data-shot\] \[data-app\][^}]*\}/g)].join('\n');
let style;
beforeEach(() => {
  style = document.head.appendChild(Object.assign(document.createElement('style'), { textContent: rule }));
  vi.useFakeTimers({ toFake: ['performance'] });
  resetInput(); setActive(true);
  useGameStore.setState({ gameStarted: true, isAlive: true, isSpawnChunkLoaded: true, worldDrawn: true, showInventory: false });
});
afterEach(() => { cleanup(); style.remove(); vi.useRealTimers(); resetInput(); useGameStore.setState({ missionShot: null, showInventory: false }); });

/** The browser gives a finger to `el` only where one can press it; else to the world behind. */
function tap(el) {
  const on = getComputedStyle(el).pointerEvents === 'none' ? document.querySelector('canvas') : el, finger = { identifier: 1, target: on, clientX: 0, clientY: 0 };
  act(() => { fireEvent.pointerDown(on, { pointerId: 1 }); fireEvent.touchStart(on, { changedTouches: [finger], touches: [finger] }); });
  act(() => { fireEvent.pointerUp(on, { pointerId: 1 }); fireEvent.touchEnd(on, { changedTouches: [finger], touches: [] }); });
}

it.each([
  ['touch-bag', () => useGameStore.getState().showInventory],
  ['touch-pause', () => !getInput().active],
  ['touch-dodge', () => !!getInput().dodge],
])('the tap that ends a film where %s stands unseen presses nothing', (id, pressed) => {
  const at = { x: 0, y: 0, z: 0 };
  render(<div data-app><canvas /><TouchControls /><Shot /></div>);
  act(() => { useGameStore.setState({ missionShot: { at: 0, cuts: [{ from: at, look: at, ms: 9000 }] } }); });
  vi.advanceTimersByTime(HOLD_MS + 1);
  tap(screen.getByTestId(id));
  expect([useGameStore.getState().missionShot, pressed()]).toEqual([null, false]);
  tap(screen.getByTestId(id));
  expect(pressed(), 'SETUP: the button does nothing when it is there').toBe(true);
});
