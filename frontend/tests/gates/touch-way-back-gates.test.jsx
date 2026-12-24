// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
vi.mock('../../src/input/touchDevice', async (orig) => ({ ...(await orig()), isTouchDevice: () => true, isTouchUIMode: () => true }));
import { render, screen, cleanup, act, fireEvent } from '@testing-library/react';
import { useShallow } from 'zustand/react/shallow';
import { MenuSystem } from '../../src/ui/MenuSystem.jsx';
import { HUD } from '../../src/ui/HUD.jsx';
import TouchControls from '../../src/ui/TouchControls.jsx';
import { SoundProvider } from '../../src/audio/SoundManager.jsx';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { selectHudState } from '../../src/store/hudState.js';
import { useActiveInput } from '../../src/input/useActiveInput';
import { setActive, getInput, resetInput } from '../../src/input/inputState.js';
import { PANEL_FLAGS } from '../../src/ui/panelState.js';
import { whenLoaded } from '../_support/whenLoaded.js';

// A FINGER IS GRANTED NO POINTER LOCK, so whatever dropped its input must raise it again itself, or the player lands on
// PAUSED and needs a second tap: after a trade every time, and after each death with the safe seconds running out behind
// it. And a panel opened from the title goes back to the title: a tap must not start a game nobody pressed Start for,
// since that game is never saved. The real menu, HUD and touch layer over the live store, as App mounts them.

const QUEST_STUB = { achievements: [], unlockedAchievements: [], stats: {}, quests: [], notifications: [] };
function Game() {
  const gameState = useGameStore(useShallow(selectHudState));
  const isAlive = useGameStore((s) => s.isAlive);
  const isPointerLocked = useActiveInput();
  const gameSystems = { isAlive, respawn: useGameStore.getState().respawn, damageFlash: false, screenShake: 0 };
  return (
    <SoundProvider>
      {!isAlive && <HUD isPointerLocked={false} isWorldBuilt gameState={gameState} gameSystems={gameSystems} experienceSystem={{}}
        questSystem={QUEST_STUB} treasureChests={{ chests: [], openedChestIds: new Set() }} bossSystem={{}} />}
      <TouchControls />
      <MenuSystem gameState={gameState} showAchievements={false} setShowAchievements={() => {}} showPowers={false}
        setShowPowers={() => {}} isPointerLocked={isPointerLocked} setIsPointerLocked={setActive} showStats={false}
        setShowStats={() => {}} questSystem={QUEST_STUB} />
    </SoundProvider>
  );
}
const where = () => ({ active: getInput().active, paused: !!screen.queryByTestId('resume-overlay'), title: !!screen.queryByTestId('title-screen') });

// The panels' chunks, read with the rest of the file: a hook is given up on after ten seconds.
await (await import('../../src/ui/panels/lazyPanels.js')).loadPanels();
beforeAll(() => {
  window.HTMLMediaElement.prototype.play = () => Promise.resolve();
  window.HTMLMediaElement.prototype.pause = () => {};
});
beforeEach(() => {
  resetInput();
  useGameStore.setState({ ...Object.fromEntries(PANEL_FLAGS.map((k) => [k, false])), gameStarted: true, isAlive: true,
    isSpawnChunkLoaded: true, worldDrawn: true, requestPointerLock: null, selectedVillager: { id: 'gate-v', npcName: 'Gate' } });
});
afterEach(() => { cleanup(); resetInput(); });

describe('on touch, one tap goes back to where the player was', () => {
  it('the merchant\'s close returns to play', async () => {
    act(() => { useGameStore.setState({ showTradingInterface: true }); }); // the tray's Talk opened it and dropped input
    render(<Game />);
    const close = await whenLoaded(() => screen.queryAllByRole('button', { name: /^close$/i }));
    act(() => { fireEvent.click(close[0]); });
    expect(useGameStore.getState().showTradingInterface, 'SETUP: the X did not close the trade').toBe(false);
    expect(where()).toEqual({ active: true, paused: false, title: false });
  });

  it('Respawn returns to play', () => {
    act(() => { setActive(true); });
    render(<Game />);
    act(() => { useGameStore.setState({ isAlive: false }); resetInput(); }); // player/Player.tsx drops the input at a death
    act(() => { fireEvent.click(screen.getByTestId('death-respawn')); });
    expect(useGameStore.getState().isAlive, 'SETUP: Respawn did not bring the player back').toBe(true);
    expect(where()).toEqual({ active: true, paused: false, title: false });
  });

  it('Respawn and Resume answer a finger while the other thumb holds the stick, when a browser makes no click', () => {
    const lift = (id) => act(() => { fireEvent.touchEnd(screen.getByTestId(id), { changedTouches: [{ clientX: 0, clientY: 0 }] }); });
    render(<Game />);
    act(() => { useGameStore.setState({ isAlive: false }); resetInput(); });
    lift('death-respawn');
    expect(where()).toEqual({ active: true, paused: false, title: false });
    act(() => { setActive(false); }); // Pause
    expect(where().paused, 'SETUP: Pause raised no overlay').toBe(true);
    lift('resume-button');
    expect(where()).toEqual({ active: true, paused: false, title: false });
  });

  it('Worlds opened from the title: a tap anywhere starts nothing, and its close is the title again', async () => {
    act(() => { useGameStore.setState({ gameStarted: false }); });
    render(<Game />);
    act(() => { fireEvent.click(screen.getByTestId('title-worlds')); });
    // Whatever the touch layer lays over the screen gets the tap first.
    for (const el of document.querySelectorAll('[data-touch-layer] button')) act(() => { fireEvent.pointerUp(el); });
    const close = await whenLoaded(() => screen.queryByRole('button', { name: /^close$/i }));
    act(() => { fireEvent.click(close); });
    expect(useGameStore.getState().showWorldManager, 'SETUP: the X did not close Worlds').toBe(false);
    expect({ ...where(), started: useGameStore.getState().gameStarted }).toEqual({ active: false, paused: false, title: true, started: false });
  });
});
