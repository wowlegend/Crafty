// @vitest-environment jsdom
// A key does one thing at a time: it opens a page or plays, and whatever covers the game, however it was opened, takes the input from the game under
// it. A press that reached both mined, cast or walked behind a menu, or killed the player in one. The real keys and touch layer over the live store.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

const h = vi.hoisted(() => ({ touch: false }));
vi.mock('../../src/input/touchDevice', () => ({ isTouchDevice: () => h.touch }));

import '../../src/ui/panels/panelBundle.ts'; // the panels' own download, here already
import { SoundProvider } from '../../src/audio/SoundManager.tsx';
import { ecs } from '../../src/ecs/world.ts';
import { isWorldFrozen, tickWorldClock } from '../../src/game/worldClock.ts';
import { useInputManager } from '../../src/input/InputManager.tsx';
import { routeExpressVerb } from '../../src/input/expressVerbs.ts';
import { getInput, resetInput, setActive } from '../../src/input/inputState.ts';
import { useGameStore } from '../../src/store/useGameStore.tsx';
import { ActPrompt } from '../../src/ui/hud/ActPrompt.tsx';
import { MenuSystem } from '../../src/ui/MenuSystem.tsx';
import { PANEL_FLAGS, shouldOpenPauseOnUnlock } from '../../src/ui/panelState.ts';
import TouchControls from '../../src/ui/TouchControls.tsx';
import { whenLoaded } from '../_support/whenLoaded.js';

const S = () => useGameStore.getState();
const set = (s) => act(() => { useGameStore.setState(s); });
const open = () => PANEL_FLAGS.filter((flag) => S()[flag]);
const closed = Object.fromEntries(PANEL_FLAGS.map((flag) => [flag, false]));
let readout;
const Keys = () => { readout = useInputManager().showStats; return null; };
const Menus = () => <SoundProvider><MenuSystem {...useInputManager()} /></SoundProvider>;
const codeOf = (key) => (/^[a-z]$/.test(key) ? `Key${key.toUpperCase()}` : /^\d$/.test(key) ? `Digit${key}` : key === ' ' ? 'Space' : key);
/** Whether the game took the key for itself. */
function press(key, { on = window, ...init } = {}) {
  const event = new KeyboardEvent('keydown', { key, code: codeOf(key), bubbles: true, cancelable: true, ...init });
  act(() => { on.dispatchEvent(event); });
  return event.defaultPrevented;
}
const mouse = { held: false, takenUnderPage: false };
const lockChanged = () => { setActive(mouse.held); document.dispatchEvent(new Event('pointerlockchange')); };

beforeEach(() => {
  Object.assign(mouse, { held: false, takenUnderPage: false });
  Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => (mouse.held ? document.body : null) });
  document.exitPointerLock = () => { if (mouse.held) { mouse.held = false; lockChanged(); } };
  useGameStore.setState({ ...useGameStore.getInitialState(), gameStarted: true, isAlive: true, building: 1, runeBook: { ...S().runeBook, open: ['fire', 'frost'] },
    requestPointerLock: () => { mouse.held = true; mouse.takenUnderPage ||= open().length > 0; lockChanged(); } });
  resetInput();
});
afterEach(() => { cleanup(); resetInput(); h.touch = false; for (const e of [...ecs.with('isMob')]) ecs.remove(e); delete document.exitPointerLock; delete document.pointerLockElement; });
const play = () => act(() => { if (h.touch) setActive(true); else S().requestPointerLock(); });

it('the Esc that ends a word half written in Chinese ends that, and leaves the page open', () => {
  render(<Keys />);
  set({ showPupName: true });
  press('Escape', { isComposing: true });
  expect(open()).toEqual(['showPupName']);
  press('Escape');
  expect(open()).toEqual([]);
});

it('I puts the picture just taken away', () => {
  render(<Keys />);
  set({ showPicture: true });
  press('i');
  expect(S().showPicture).toBe(false);
});

const PAGES = [['Tab', 'showInventory'], ['j', 'showQuestLog'], ['k', 'showPowers'], ['h', 'showControls'], ['b', 'showBuildingTools']];
describe('a page\'s key', () => {
  it.each(PAGES)('%s opens it once however long it is held, closes it, and takes the player from another page', (key, flag) => {
    render(<Keys />);
    play();
    press(key);
    for (let i = 0; i < 3; i++) { press(key, { repeat: true }); expect([open(), mouse.held]).toEqual([[flag], false]); }
    press(key);
    expect([open(), mouse.held]).toEqual([[], true]);
    set({ showChestInterface: true });
    press(key);
    expect([open(), mouse.held], 'Tab in a dialog moves its focus').toEqual([[key === 'Tab' ? 'showChestInterface' : flag], false]);
    expect(mouse.takenUnderPage).toBe(false);
  });

  it('Tab closes the whole book, whichever of its pages is up; H teaches its page once; M is nothing without a map', () => {
    render(<Keys />);
    play();
    press('k');
    press('Tab');
    expect(open()).toEqual([]);
    expect(S().controlsSeen).toBe(false);
    press('h');
    expect(S().controlsSeen).toBe(true);
    press('h');
    press('m');
    expect(open()).toEqual(['showLandMap']);
    press('m');
    set((s) => ({ missions: { ...s.missions, maps: { seen: true } }, missionHere: 'maps' }));
    press('m');
    expect(open(), 'on the pirate\'s sea it is his').toEqual(['showSeaMap']);
  });

  it('Q and E turn the book\'s pages, on and back and round its end, and turn none that are not open', () => {
    render(<Keys />);
    play();
    press('e');
    expect(open()).toEqual([]);
    press('Tab');
    const round = ['showInventory', 'showPowers', 'showLandMap', 'showQuestLog', 'showAchievements', 'showFieldGuide', 'showBuildingTools', 'showSettings', 'showInventory'];
    for (const page of round.slice(1)) { press('e'); expect(open()).toEqual([page]); }
    for (const page of round.toReversed().slice(1)) { press('q'); expect(open()).toEqual([page]); }
  });

  it('F3\'s readout is no page: the game plays on under it', () => {
    render(<Keys />);
    play();
    press('F3');
    expect(readout).toBe(true);
    press('2');
    expect([S().activeSpell, mouse.held]).toEqual(['iceball', true]);
  });
});

it.each([['Escape', [], 1], ['j', ['showQuestLog'], 0]])('%s puts a chest away, and the chest closes nothing more as it goes', async (key, left, asks) => {
  set({ chests: new Map([['1_2_3', { position: [1, 2, 3], inventory: { stone: 4 } }]]), activeChestCoords: '1_2_3', showChestInterface: true });
  render(<Menus />);
  await whenLoaded(() => screen.queryByTestId('chest-inside')?.querySelector('[data-item="stone"]'));
  const asked = vi.fn(), backToPlay = vi.fn();
  set({ requestPointerLock: asked, markGameStarted: backToPlay });
  press(key);
  expect([open(), asked.mock.calls.length, backToPlay.mock.calls.length, screen.queryByTestId('chest-inside')]).toEqual([left, asks, 0, null]);
});

describe('a key that is not the game\'s', () => {
  it('typed into a field is text, and Esc there closes the page', async () => {
    set({ showWorldManager: true });
    render(<Menus />);
    fireEvent.click(await whenLoaded(() => screen.queryByTestId('world-create-new')));
    const on = await whenLoaded(() => screen.queryByTestId('world-name-field'));
    act(() => { on.focus(); });
    for (const key of [...'abcdefghijklmnopqrstuvwxyz0123456789 ', 'Tab']) expect([press(key, { on }), open()], key).toEqual([false, ['showWorldManager']]);
    press('Escape', { on });
    expect(open()).toEqual([]);
  });

  it('in the middle of a composition is the input method\'s', () => {
    render(<Keys />);
    play();
    press('b', { isComposing: true });
    press('b', { keyCode: 229 });
    expect(open()).toEqual([]);
  });

  it('Tab in a dialog goes round its own controls', async () => {
    set({ showSettings: true });
    render(<Menus />);
    const controls = [...(await whenLoaded(() => screen.queryByRole('dialog', { name: 'Settings' }))).querySelectorAll('button:not([disabled]),input:not([disabled])')];
    act(() => { controls.at(-1).focus(); });
    press('Tab', { on: controls.at(-1) });
    expect([open(), document.activeElement]).toEqual([['showSettings'], controls[0]]);
  });
});

describe.each([['a mouse', false], ['a finger', true]])('with %s, what covers the game', (_hand, touch) => {
  let now = 7e9;
  /** What still reaches the game. */
  function reaches() {
    const before = S();
    act(() => { window.dispatchEvent(new WheelEvent('wheel', { deltaY: 100 })); });
    press(before.activeSpell === 'iceball' ? '1' : '2');
    tickWorldClock(now += 16);
    tickWorldClock(now += 16);
    const start = new Event('touchstart', { bubbles: true, cancelable: true });
    Object.assign(start, { touches: [], changedTouches: [{ identifier: 1, target: document.body, clientX: 9, clientY: 9 }] });
    act(() => { document.body.dispatchEvent(start); });
    return { wheel: S().selectedBlock !== before.selectedBlock, spell: S().activeSpell !== before.activeSpell, blow: !!routeExpressVerb('KeyF', S(), getInput().active),
      time: !isWorldFrozen(), hand: touch ? start.defaultPrevented : mouse.held };
  }
  const everything = { wheel: true, spell: true, blow: true, time: true, hand: true }, nothing = { wheel: false, spell: false, blow: false, time: false, hand: false };
  const Game = () => <><Keys />{touch && <><TouchControls /><ActPrompt /></>}</>;
  beforeEach(() => { h.touch = touch; if (touch) { delete document.exitPointerLock; delete document.pointerLockElement; } }); // an iPhone has no such thing
  const begin = () => { render(<Game />); play(); expect(reaches()).toEqual(everything); };

  it('takes all of it, even when it is only written into the store', () => {
    begin();
    for (const up of [...PANEL_FLAGS, 'endingPending', 'graphicsLost', 'slotConflict', 'visitOver']) {
      set({ [up]: true });
      expect(reaches(), up).toEqual(nothing);
      expect(shouldOpenPauseOnUnlock(S()), `the pause opens over ${up}`).toBe(false);
      set({ [up]: false });
      play();
    }
    set({ isAlive: false });
    expect(reaches()).toEqual({ ...nothing, time: true, hand: touch }); // a death is no pause, and a finger's input is dropped by the player's own frame
  });

  it('so does whoever G speaks to', () => {
    ecs.add({ isMob: true, type: 'villager', health: 20, role: 'smith', npcName: 'Bram', id: 'v', position: { x: 1, y: 0, z: 1 } });
    set({ gameCamera: { position: { x: 0, y: 0, z: 0 } } });
    begin();
    press('g');
    expect([open(), reaches()]).toEqual([['showForge'], nothing]);
  });

  it.runIf(touch)('and the bag, and the prompt beside a merchant', () => {
    ecs.add({ isMob: true, type: 'villager', health: 20, role: 'merchant', npcName: 'Mara', id: 'v', position: { x: 1, y: 0, z: 1 } });
    set({ gameCamera: { position: { x: 0, y: 0, z: 0 } } });
    begin();
    for (const [button, flag] of [['act-prompt', 'showTradingInterface'], ['touch-bag', 'showInventory']]) {
      act(() => { fireEvent.click(screen.getByTestId(button)); });
      expect([open(), reaches()]).toEqual([[flag], nothing]);
      set(closed);
      play();
    }
  });
});
