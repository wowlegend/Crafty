// @vitest-environment jsdom
// However the game stops, one press goes back to where the player was: with no input and nothing to press they are killed where they stand. The real
// menus, keys, HUD and touch layer over the live store, as App mounts them. Whether a browser grants the mouse it is asked for is for the play specs.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

const h = vi.hoisted(() => ({ touch: false }));
vi.mock('../../src/input/touchDevice', () => ({ isTouchDevice: () => h.touch }));

import '../../src/ui/panels/panelBundle.ts'; // the panels' own downloads, here already
import '../../src/net/ui/CoopPanel.tsx';
import { SoundProvider } from '../../src/audio/SoundManager.tsx';
import { useInputManager } from '../../src/input/InputManager.tsx';
import { getInput, resetInput, setActive } from '../../src/input/inputState.ts';
import { useGameStore } from '../../src/store/useGameStore.tsx';
import { HUD } from '../../src/ui/HUD.tsx';
import { MenuSystem } from '../../src/ui/MenuSystem.tsx';
import { PANEL_FLAGS } from '../../src/ui/panelState.ts';
import TouchControls from '../../src/ui/TouchControls.tsx';
import { endingChoice } from '../_support/ending.js';
import { whenLoaded } from '../_support/whenLoaded.js';

const S = () => useGameStore.getState();
let asks;
function Game() {
  const alive = useGameStore((s) => s.isAlive), ending = useGameStore((s) => s.endingPending);
  return (
    <SoundProvider>
      {(!alive || ending) && <HUD isPointerLocked={false} isWorldBuilt treasureChests={{ chests: [], openedChestIds: new Set() }} bossSystem={{}} />}
      {h.touch && <TouchControls />}
      <MenuSystem {...useInputManager()} />
    </SoundProvider>
  );
}
const closed = Object.fromEntries(PANEL_FLAGS.map((flag) => [flag, false]));
const press = (el) => act(() => { fireEvent.click(el); });
const esc = () => act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape', bubbles: true, cancelable: true })); });
const paused = () => screen.queryByTestId('resume-overlay');
const where = () => ({ live: getInput().active, paused: !!paused(), title: !!screen.queryByTestId('title-screen') });

beforeEach(() => {
  window.HTMLMediaElement.prototype.play = () => Promise.resolve();
  window.HTMLMediaElement.prototype.pause = () => {};
  document.exitPointerLock = vi.fn();
  resetInput();
  asks = vi.fn();
  useGameStore.setState({ ...useGameStore.getInitialState(), gameStarted: true, isAlive: true, isSpawnChunkLoaded: true, worldDrawn: true, requestPointerLock: asks,
    selectedVillager: { id: 'v', npcName: 'Bram', position: [0, 0, 0] }, activeChestCoords: '1_2_3' });
});
afterEach(() => { cleanup(); resetInput(); h.touch = false; delete document.exitPointerLock; });

describe.each([['a mouse', false], ['a finger', true]])('with %s', (_hand, touch) => {
  beforeEach(() => { h.touch = touch; });
  /** Back in the game: a finger at once, a mouse as soon as the browser gives it, for which it is asked once and only when nothing is up. */
  const back = (what) => expect({ live: getInput().active, asked: asks.mock.calls.length }, what).toEqual({ live: touch, asked: 1 });

  it('every panel is closed by a button of its own, and that press is all it takes', async () => {
    for (const flag of PANEL_FLAGS) {
      act(() => { resetInput(); useGameStore.setState({ ...closed, [flag]: true }); });
      render(<Game />);
      const [close] = await whenLoaded(() => screen.queryAllByRole('button', { name: /^(close|×)$/i }));
      expect([paused(), S().panelCovering], `${flag}: PAUSED lies over it, or the world behind is drawn at the full rate`).toEqual([null, true]);
      asks.mockClear();
      press(close);
      expect(S()[flag], `${flag} did not close`).toBe(false);
      back(flag);
      cleanup();
    }
  });

  it('so it is after a death, and after the ending', async () => {
    act(() => { useGameStore.setState({ isAlive: false }); });
    render(<Game />);
    press(screen.getByTestId('death-respawn'));
    expect(S().isAlive).toBe(true);
    back('Respawn');
    act(() => { setActive(touch); }); // the ending takes a mouse's lock away; a finger has none to lose
    asks.mockClear();
    press(await endingChoice('stay', () => act(() => { useGameStore.setState({ endingPending: true }); })));
    expect(S().endingPending).toBe(false);
    back('Keep exploring');
  });

  it('Start begins the game, and what is opened from the title goes back to it', async () => {
    act(() => { useGameStore.setState({ gameStarted: false }); });
    render(<Game />);
    press(screen.getByTestId('title-worlds'));
    for (const el of document.querySelectorAll('[data-touch-layer] button')) act(() => { fireEvent.pointerUp(el); }); // whatever lies over the page hears the tap first
    press(await whenLoaded(() => screen.queryByRole('button', { name: /^close$/i })));
    expect({ ...where(), started: S().gameStarted, asked: asks.mock.calls.length }).toEqual({ live: false, paused: false, title: true, started: false, asked: 0 });
    press(screen.getByTestId('title-start'));
    expect(S().gameStarted).toBe(true);
    back('Start');
  });
});

it('Esc closes any panel and asks for the mouse; refused, as a browser does right after Esc, there is a button that asks again', () => {
  render(<Game />);
  act(() => { setActive(true); }); // the game was played
  for (const flag of PANEL_FLAGS) {
    act(() => { setActive(false); useGameStore.setState({ ...closed, [flag]: true }); });
    asks.mockClear();
    esc();
    expect([S()[flag], asks.mock.calls.length], flag).toEqual([false, 1]);
  }
  expect(paused().textContent).toContain('Paused');
  asks.mockClear();
  press(screen.getByTestId('resume-button'));
  expect(asks).toHaveBeenCalledTimes(1);
  act(() => { setActive(true); });
  expect(paused(), 'it stays over the game').toBeNull();
});

it('a Start pressed before the land was there: nothing over the waking world, then a word that it is awake', () => {
  useGameStore.setState({ isSpawnChunkLoaded: false });
  render(<Game />);
  expect(paused()).toBeNull();
  act(() => { useGameStore.setState({ isSpawnChunkLoaded: true }); });
  expect(paused().textContent).toContain('The world is awake');
});

it('Respawn and Resume answer a finger while the other thumb holds the stick, when a browser makes no click', () => {
  h.touch = true;
  const lift = (id) => act(() => { fireEvent.touchEnd(screen.getByTestId(id), { changedTouches: [{ clientX: 0, clientY: 0 }] }); });
  act(() => { useGameStore.setState({ isAlive: false }); });
  render(<Game />);
  lift('death-respawn');
  expect(where()).toEqual({ live: true, paused: false, title: false });
  act(() => { setActive(false); });
  lift('resume-button');
  expect(where()).toEqual({ live: true, paused: false, title: false });
});
