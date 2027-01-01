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
import { STRINGS } from '../../src/i18n/strings.ts';
import { useInputManager } from '../../src/input/InputManager.tsx';
import { getInput, resetInput, setActive } from '../../src/input/inputState.ts';
import { EVENTS, emit } from '../../src/game/eventBus.ts';
import { setFriends } from '../../src/net/players.ts';
import { keepFilm, leaveFilm, useRecorded } from '../../src/night/recorded/recorded.ts';
import { setNetRole } from '../../src/net/role.ts';
import { useGameStore } from '../../src/store/useGameStore.tsx';
import { HUD } from '../../src/ui/HUD.tsx';
import { MenuSystem } from '../../src/ui/MenuSystem.tsx';
import { PANEL_FLAGS } from '../../src/ui/panelState.ts';
import TouchControls from '../../src/ui/TouchControls.tsx';
import { endingChoice } from '../_support/ending.js';
import { whenLoaded } from '../_support/whenLoaded.js';

const S = () => useGameStore.getState();
const BRAM = { id: 'v', npcName: 'Bram', position: [0, 0, 0] };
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
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} }); // jsdom lays nothing out, and has no workers: the shop's book stays unpainted
  vi.stubGlobal('Worker', class { postMessage() {} terminate() {} });
  resetInput();
  asks = vi.fn();
  useGameStore.setState({ ...useGameStore.getInitialState(), gameStarted: true, isAlive: true, isSpawnChunkLoaded: true, worldDrawn: true, requestPointerLock: asks,
    selectedVillager: BRAM, activeChestCoords: '1_2_3' });
});
afterEach(() => { cleanup(); resetInput(); h.touch = false; delete document.exitPointerLock; vi.unstubAllGlobals(); });

describe.each([['a mouse', false], ['a finger', true]])('with %s', (_hand, touch) => {
  beforeEach(() => { h.touch = touch; });
  /** Back in the game: a finger at once, a mouse as soon as the browser gives it, for which it is asked once and only when nothing is up. */
  const back = (what) => expect({ live: getInput().active, asked: asks.mock.calls.length }, what).toEqual({ live: touch, asked: 1 });

  it('every panel is closed by a button of its own, and that press is all it takes', async () => {
    for (const flag of PANEL_FLAGS) {
      act(() => { resetInput(); useGameStore.setState({ ...closed, [flag]: true, selectedVillager: BRAM, activeChestCoords: '1_2_3' }); });
      render(<Game />);
      const [close] = await whenLoaded(() => screen.queryAllByRole('button', { name: /^(close|×)$/i }));
      expect([paused(), S().panelCovering], `${flag}: PAUSED lies over it, or the world behind is drawn at the full rate`).toEqual([null, true]);
      asks.mockClear();
      press(close);
      expect(S()[flag], `${flag} did not close`).toBe(false);
      if (flag === 'showForge' || flag === 'showTradingInterface') expect(S().selectedVillager, flag).toBeNull();
      if (flag === 'showChestInterface') expect(S().activeChestCoords).toBeNull();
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

  it('and when a friend helps them up where they fell, with no press at all', () => {
    act(() => { setFriends([{ id: 7, x: 1, y: 0, z: 0, alive: true, seen: true }], 3); useGameStore.setState({ isAlive: false, playerHealth: 0 }); });
    render(<Game />);
    expect(screen.queryByTestId('death-lie')).not.toBeNull();
    act(() => { emit(EVENTS.lifted, 7, 3); });
    expect(S().isAlive).toBe(false);
    act(() => { emit(EVENTS.lifted, 3, 7); });
    expect(S()).toMatchObject({ isAlive: true, liftedUp: true, playerHealth: Math.round(S().maxHealth * 0.4) });
    back('a friend\'s hand');
    act(() => { setFriends([], 0); });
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

it('Start plays the filmed opening to a new player, within the press and with its sound, and to nobody who has seen it', () => {
  const film = Object.assign(document.createElement('video'), { canPlayType: () => 'probably' });
  keepFilm(film);
  for (const [seen, is] of [[{ hearthLit: true }, 'none'], [{ hearthLit: false, opened: true }, 'none'], [{ hearthLit: false, masterMuted: true }, 'plays'], [{ hearthLit: false, masterMuted: false }, 'plays']]) {
    act(() => { useGameStore.setState({ gameStarted: false, opened: false, ...seen }); });
    render(<Game />);
    press(screen.getByTestId('title-start'));
    expect([useRecorded.getState().is, is === 'none' || film.muted], JSON.stringify(seen)).toEqual([is, is === 'none' || seen.masterMuted]);
    leaveFilm();
    useRecorded.setState({ is: 'none' });
    cleanup();
  }
  keepFilm(null);
});

it('Esc closes any panel and asks for the mouse; refused, as a browser does right after Esc, there is a button that asks again', () => {
  render(<Game />);
  act(() => { setActive(true); }); // the game was played
  for (const flag of PANEL_FLAGS) {
    act(() => { setActive(false); useGameStore.setState({ ...closed, [flag]: true, selectedVillager: BRAM, activeChestCoords: '1_2_3' }); });
    asks.mockClear();
    esc();
    expect([S()[flag], asks.mock.calls.length, S().selectedVillager, S().activeChestCoords], flag).toEqual([false, 1, null, null]);
  }
  for (const line of ['ui.paused', 'ui.resume_hint', 'ui.resume']) expect(paused().textContent).toContain(STRINGS.en[line]);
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
  for (const line of ['ui.awake', 'ui.awake_hint', 'ui.play']) expect(paused().textContent).toContain(STRINGS.en[line]);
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

it('a host who rests at Paused reads at once that the world goes on when a friend comes in, and that it stands again when the last has gone', () => {
  setNetRole('host');
  render(<Game />);
  act(() => { setActive(true); });
  act(() => { setActive(false); });
  const says = (line) => expect(paused().textContent).toContain(STRINGS.en[line]);
  says('ui.paused');
  act(() => { setFriends([{ id: 1, x: 0, y: 0, z: 0, alive: true }]); });
  says('ui.goes_on'); says('ui.goes_on_hint');
  act(() => { setFriends([]); });
  says('ui.paused');
  setNetRole('solo');
});
