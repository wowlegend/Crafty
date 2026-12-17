// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createElement } from 'react';
import { render, screen, cleanup } from '@testing-library/react';
import { MenuSystem } from '../../src/MenuSystem.jsx';
import { isTouchDevice } from '../../src/input/touchDevice';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { STRINGS } from '../../src/i18n/strings.js';

/**
 * The title carries no keyboard hint strip, on any input (the reset plan's row 47, W3-C). The title is the game's pitch,
 * and a row of keys under it is a manual nobody reads before they have a reason to; the HUD's controls card teaches the
 * keys at the moment of play, on a keyboard only. A touch device never had the strip; now a desktop does not either.
 *
 * The device is set the way a browser reports it (navigator.maxTouchPoints with PointerEvent present), and the real
 * isTouchDevice() reads it: the predicate is not mocked. Each render first shows the title itself is up (Start
 * Adventure), so an absence is never read off an empty screen.
 *
 * BLIND SPOT: jsdom, not WebKit. The live check is the deployed title.
 */
const NOOP = () => {};
const QUEST_STUB = { achievements: [], unlockedAchievements: [], stats: {}, quests: [] };
const PANELS_CLOSED = {
  showInventory: false, showForge: false, showMagic: false, showBuildingTools: false,
  showSettings: false, showChestInterface: false, showTradingInterface: false,
  showWorldManager: false, showCredits: false, showQuestLog: false,
};
/** The five hints the strip printed, as the English table had them: none of them, nor the keys they named, is on the
 *  title. */
const HINTS = ['WASD Move', 'Space Jump', 'F Cast', '1-4 Spells', 'T Melee'];

function titleProps() {
  return {
    showAchievements: false, setShowAchievements: NOOP,
    showSpellUpgrades: false, setShowSpellUpgrades: NOOP,
    showStats: false, setShowStats: NOOP,
    isPointerLocked: false, setIsPointerLocked: NOOP,
    questSystem: QUEST_STUB,
    gameState: { ...PANELS_CLOSED, gameStarted: false, isAlive: true, requestPointerLock: NOOP },
  };
}

/** The device as a browser reports it: touch points, with PointerEvent present so isTouchDevice reads them. */
function deviceWithTouchPoints(n) {
  if (!window.PointerEvent) window.PointerEvent = class PointerEvent extends MouseEvent {};
  Object.defineProperty(navigator, 'maxTouchPoints', { value: n, configurable: true });
}

function renderTitle() {
  render(createElement(MenuSystem, titleProps()));
  expect(screen.getByRole('button', { name: /start adventure/i }), 'the title is not up: every absence below would be vacuous')
    .toBeTruthy();
}

beforeEach(() => {
  useGameStore.setState({ ...PANELS_CLOSED, gameStarted: false, isAlive: true });
});
afterEach(() => { cleanup(); });

describe('the title names no key, on desktop or touch', () => {
  for (const [name, points, touch] of [['desktop', 0, false], ['touch', 5, true]]) {
    it(`${name}: no strip, and no WASD, Space or T Melee anywhere on the title`, () => {
      deviceWithTouchPoints(points);
      expect(isTouchDevice(), `SETUP: a ${points}-touch-point device reads wrong`).toBe(touch);
      renderTitle();
      expect(screen.queryByTestId('title-hint-strip'), 'the keyboard hint strip renders').toBeNull();
      const text = document.body.textContent;
      const leaked = HINTS.filter((h) => text.includes(h));
      expect(leaked, `keyboard hints on the title: ${leaked.join(', ')}`).toEqual([]);
    });
  }
  it('no string table keeps a hint key', () => {
    for (const loc of Object.keys(STRINGS)) {
      expect(Object.keys(STRINGS[loc]).filter((k) => k.startsWith('hint.')), `${loc} keeps hint keys`).toEqual([]);
    }
  });
});

describe('the title tagline names what the game has', () => {
  // Mara's Forge is where things are made (DECISIONS 2026-10-29 item 60), so the tagline says Forge, in the player's
  // locale.
  afterEach(() => { useGameStore.setState({ locale: 'en' }); });

  it('reads Forge, not Craft, in en and zh-CN', () => {
    deviceWithTouchPoints(0);
    renderTitle();
    expect(screen.getByTestId('title-tagline').textContent).toBe('Build • Forge • Cast Spells • Explore');
    cleanup();
    useGameStore.setState({ locale: 'zh-CN' });
    render(createElement(MenuSystem, titleProps()));
    expect(screen.getByTestId('title-tagline').textContent).toBe('建造 • 锻造 • 施法 • 探索');
  });
});
