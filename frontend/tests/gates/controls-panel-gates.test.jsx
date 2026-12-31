// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, act } from '@testing-library/react';
import { renderHook } from '@testing-library/react';

// The keys, on the panel H opens, and the card of the first ones a new player sees until they have pressed H, used them, or had it before
// them for half a minute of play.
vi.mock('../../src/input/touchDevice', () => ({ isTouchDevice: vi.fn(() => false) }));
import { KEY_MAP, KEY_GROUPS } from '../../src/game/keyMap.js';
import { STRINGS } from '../../src/i18n/strings.js';
import { COUNTER_STRINGS } from '../../src/i18n/counterStrings.js';
import { mergeStrings } from '../../src/night/nightStrings.js';
import { ControlsCardUntilSeen, CARD_ON_SCREEN_MS } from '../../src/ui/CombatInstructions.jsx';
import { ControlsPanel } from '../../src/ui/ControlsPanel.jsx';
import { PanelTabs } from '../../src/ui/PanelTabs.tsx';
import { useInputManager } from '../../src/input/InputManager.jsx';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { setPadHeld } from '../../src/input/pad.ts';
import { isTouchDevice } from '../../src/input/touchDevice';
import { setActive } from '../../src/input/inputState.js';
import { readControlsSeen, readControlsCardDone } from '../../src/game/controlsSeen.js';

/** What a new session reads on boot (the store seeds both flags from storage when it is created). */
const newSession = () => useGameStore.setState({
  controlsSeen: readControlsSeen(), controlsCardDone: readControlsCardDone(), controlsCardMs: 0, controlsUsed: [], showControls: false,
});
const cardUp = () => !!screen.queryByTestId('controls-card');
const hud = () => render(<ControlsCardUntilSeen />);
const firstRun = () => { hud(); return cardUp(); };
const play = (ms) => act(() => { vi.advanceTimersByTime(ms); });

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  document.exitPointerLock = vi.fn(); document.body.requestPointerLock = vi.fn();
});
afterEach(() => { cleanup(); vi.useRealTimers(); setActive(false); useGameStore.setState({ locale: 'en', showControls: false }); });

mergeStrings(COUNTER_STRINGS); // as the panels' chunk does

describe('the controls panel', () => {
  it('lists every key a player is taught, in every group, each with its label through t()', () => {
    render(<ControlsPanel onClose={() => {}} />);
    const taught = KEY_MAP.filter((r) => !r.panelHide && !r.power);
    expect(taught.length, 'SETUP: KEY_MAP teaches nothing').toBeGreaterThan(15);
    expect(document.querySelectorAll('[data-controls-group]').length).toBe(KEY_GROUPS.length);
    for (const r of taught) {
      const row = [...document.querySelectorAll('[data-controls-key]')].find((el) => el.getAttribute('data-controls-key') === r.key);
      expect(row, `${r.key} is missing from the controls panel`).toBeTruthy();
      expect(row.textContent).toContain(STRINGS.en[r.labelKey].split('{')[0]); // what follows is a key by its own name
      if (r.code === 'KeyF' || r.code === 'KeyT') expect(row.textContent, 'what the key does, in words').toMatch(r.code === 'KeyF' ? /throw/i : /melee/i);
    }
    expect(document.querySelectorAll('[data-controls-key]').length).toBe(taught.length);
  });

  const labels = () => [...document.querySelectorAll('.control')].map((el) => el.lastElementChild.textContent);
  it('on a controller, and under a finger, it has the guard, the elements, the full fire and the binding, each by its own button', () => {
    const { en } = STRINGS;
    act(() => setPadHeld('xbox'));
    render(<ControlsPanel onClose={() => {}} />);
    expect(labels()).toEqual(expect.arrayContaining([en['controls.guard'], en['controls.elements'], en['controls.awaken'], en['controls.bind']]));
    expect(document.querySelectorAll('.keycap').length, 'a keyboard\'s key among them').toBe(0);
    act(() => setPadHeld(null));
    cleanup();
    vi.mocked(isTouchDevice).mockReturnValue(true);
    render(<ControlsPanel onClose={() => {}} />);
    vi.mocked(isTouchDevice).mockReturnValue(false);
    expect(labels()).toEqual(expect.arrayContaining([en['touch.guard'], en['touch.elements'], en['controls.awaken'], en['touch.bind'], en['a11y.place']]));
  });

  it('the menu shows how its pages are turned: by keys, by nothing under a finger, and by a controller held with a tablet', () => {
    const turns = () => [...document.querySelectorAll('.menu-head > :is(.pad, .keycap)')].map((el) => el.dataset.pad ?? el.textContent);
    act(() => useGameStore.setState({ gameStarted: true, showInventory: true }));
    const menu = () => render(<PanelTabs onClose={() => {}} />);
    menu();
    expect(turns()).toEqual(['Q', 'E']);
    cleanup();
    vi.mocked(isTouchDevice).mockReturnValue(true);
    menu();
    expect(turns()).toEqual([]);
    act(() => setPadHeld('xbox'));
    expect(turns()).toEqual(['l1', 'r1']);
    act(() => { setPadHeld(null); useGameStore.setState({ gameStarted: false, showInventory: false }); });
    vi.mocked(isTouchDevice).mockReturnValue(false);
  });
});

describe('a first-time player finds the controls', () => {
  it('a fresh profile sees the card; after one H press a new session does not', () => {
    newSession();
    expect(firstRun(), 'a fresh profile is not shown the controls card').toBe(true);
    cleanup();
    setActive(true);
    renderHook(() => useInputManager(true));
    act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyH', bubbles: true })); });
    expect(useGameStore.getState().showControls, 'H did not open the controls panel').toBe(true);
    cleanup();
    newSession();
    expect(firstRun(), 'the card came back after the panel was opened').toBe(false);
  });

  it('after its time in play with the card on screen it goes for good', () => {
    newSession();
    hud();
    play(CARD_ON_SCREEN_MS - 1000);
    expect(cardUp(), 'the card folded early').toBe(true);
    play(1000);
    expect(cardUp(), 'the card outstayed its time').toBe(false);
    cleanup();
    newSession();
    expect(firstRun(), 'a new session showed the card again').toBe(false);
  });

  it('a key leaves the card once it is used, and the card goes when moving, striking and casting are known', () => {
    newSession();
    hud();
    const lit = () => [...document.querySelectorAll('[data-controls-key]:not([data-used])')].map((el) => el.getAttribute('data-controls-key'));
    act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyA' })); });
    expect(lit()).toEqual(['LMB', 'RMB', 'Tab', 'J', 'H']);
    act(() => { window.dispatchEvent(new MouseEvent('mousedown', { button: 0 })); window.dispatchEvent(new MouseEvent('mousedown', { button: 2 })); });
    play(1000);
    expect(cardUp()).toBe(false);
  });

  it('only time with the card on screen counts: a pause does not run its clock', () => {
    newSession();
    const first = hud();
    play(CARD_ON_SCREEN_MS - 10000);
    first.unmount(); // the HUD (and the card with it) is hidden: paused, in a panel
    play(60000);
    expect(useGameStore.getState().controlsCardDone, 'the card\'s time ran while it was off screen').toBe(false);
    hud();
    play(9000);
    expect(cardUp(), 'the card folded before its time').toBe(true);
    play(1000);
    expect(cardUp(), 'the card did not fold at its time on screen in total').toBe(false);
  });
});
