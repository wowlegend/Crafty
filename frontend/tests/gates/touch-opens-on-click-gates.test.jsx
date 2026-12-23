// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
vi.mock('../../src/input/touchDevice.ts', async (orig) => ({ ...(await orig()), isTouchDevice: () => true, isTouchUIMode: () => true }));
import { render, screen, cleanup, fireEvent, act } from '@testing-library/react';
import TouchControls from '../../src/ui/TouchControls.jsx';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { setActive } from '../../src/input/inputState.js';

/**
 * A TOUCH CONTROL THAT OPENS A PANEL OPENS IT ON THE TAP'S CLICK, NOT ITS LIFT.
 *
 * The browser hit-tests a tap's click after the lift's handlers have run and the page has re-rendered. A tray row that
 * opened its panel on the lift put that panel under the finger, and the click then pressed whatever control of it lay
 * there: on a 390 px portrait phone the Build row's click landed on Floor Builder and the next placement laid a 3x3 floor
 * (AUDIT:replica-1101:4-ui-18). A locked Aspect sector opens the Talents panel the same way. jsdom does not hit-test, so
 * the gate reads the order instead: after a row's press and lift nothing has opened, and the row's own click opens it.
 *
 * Mutation-Proof: via scripts/dev/mutate.sh against src/ui/TouchControls.jsx, observed RED:
 *   TC1 the tray rows open on the lift ('onClick={() => { const yielded' to 'onPointerUp={() => { const yielded')
 *   TC2 a locked sector opens on the lift (its 'onClick={() => {' line to 'onPointerUp={() => {')
 */
const ROWS = [
  { row: 'build', flag: 'showBuildingTools' },
  { row: 'journal', flag: 'showQuestLog' },
  { row: 'character', flag: 'showInventory' },
];

beforeEach(() => {
  useGameStore.setState({
    showInventory: false, showForge: false, showMagic: false, showBuildingTools: false, showSettings: false,
    showChestInterface: false, showTradingInterface: false, showWorldManager: false, showCredits: false,
    showQuestLog: false, showControls: false, showSpellUpgrades: false, showAchievements: false,
    gameStarted: true, isAlive: true, victoryPending: false, isWebGLContextLost: false, requestPointerLock: null,
  });
  setActive(true);
});
afterEach(() => { cleanup(); setActive(false); });

const tapUp = (el) => { fireEvent.pointerDown(el); fireEvent.pointerUp(el); };

describe('a tap that opens a panel', () => {
  it('the tray rows open nothing on the lift and their panel on the click', () => {
    const seen = [];
    for (const { row, flag } of ROWS) {
      render(<TouchControls isWorldBuilt talentsOpen={false} otherPanelOpen={false} onOpenTalents={() => {}} />);
      act(() => { fireEvent.pointerUp(screen.getByTestId('touch-panels')); });
      const btn = screen.getByTestId(`touch-tray-${row}`);
      act(() => { tapUp(btn); });
      const onLift = useGameStore.getState()[flag];
      act(() => { fireEvent.click(btn); });
      seen.push({ row, onLift, onClick: useGameStore.getState()[flag] });
      cleanup();
      act(() => { useGameStore.setState({ [flag]: false }); setActive(true); });
    }
    expect(seen.filter((r) => r.onClick !== true), 'PRESENCE: a row\'s click did not open its panel').toEqual([]);
    expect(seen.filter((r) => r.onLift !== false), 'a row opened its panel on the lift, under the finger').toEqual([]);
  });

  it('a locked Aspect sector opens the Talents panel on the click, not the lift', () => {
    const onOpenTalents = vi.fn();
    render(<TouchControls isWorldBuilt talentsOpen={false} otherPanelOpen={false} onOpenTalents={onOpenTalents} />);
    act(() => { fireEvent.pointerUp(screen.getByTestId('touch-aspects')); });
    const locked = document.querySelector('[data-testid^="touch-aspect-"][data-locked="true"]');
    expect(locked, 'SETUP: no Aspect sector is locked on a fresh store').not.toBeNull();
    act(() => { tapUp(locked); });
    const onLift = onOpenTalents.mock.calls.length;
    act(() => { fireEvent.click(locked); });
    expect(onOpenTalents, 'PRESENCE: the sector\'s click did not open the Talents panel').toHaveBeenCalledTimes(1);
    expect(onLift, 'the sector opened the Talents panel on the lift, under the finger').toBe(0);
  });
});
