// @vitest-environment jsdom
import { it, expect, vi, afterEach } from 'vitest';
vi.mock('../../src/input/touchDevice', async (orig) => ({ ...(await orig()), isTouchDevice: () => true, isTouchUIMode: () => true }));
import { render, screen, cleanup, act, fireEvent } from '@testing-library/react';
import { useShallow } from 'zustand/react/shallow';
import { useInputManager } from '../../src/input/InputManager.jsx';
import { MenuSystem } from '../../src/ui/MenuSystem.tsx';
import { SoundProvider } from '../../src/audio/SoundManager.jsx';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { selectHudState } from '../../src/store/hudState.js';
import { useActiveInput } from '../../src/input/useActiveInput';
import { getInput, setActive } from '../../src/input/inputState.js';
import { PANEL_FLAGS } from '../../src/ui/panelState.js';
import '../../src/ui/panels/panelBundle.js'; // the panels' chunk, here already
import { whenLoaded } from '../_support/whenLoaded.js';

// ON A THUMB SCREEN A PANEL'S CLOSE GOES STRAIGHT BACK TO THE GAME. Opening one there switches input off (a panel's own
// buttons need the finger), and with no pointer lock to ask for, the close must switch it on again itself: one that does not
// leaves the player under "Tap to play" while the monsters go on. The desktop half is close-relock-gates.
const QUESTS = { achievements: [], unlockedAchievements: [], stats: {}, quests: [] };
function Menu() {
  const gameState = useGameStore(useShallow(selectHudState));
  const im = useInputManager({ isAlive: true });
  return (
    <SoundProvider>
      <MenuSystem gameState={gameState} showAchievements={im.showAchievements} setShowAchievements={im.setShowAchievements}
        showPowers={im.showPowers} setShowPowers={im.setShowPowers} isPointerLocked={useActiveInput()}
        setIsPointerLocked={setActive} showStats={false} setShowStats={() => {}} questSystem={QUESTS} />
    </SoundProvider>
  );
}
const closed = Object.fromEntries(PANEL_FLAGS.map((k) => [k, false]));
afterEach(() => { cleanup(); setActive(false); });

it('each PANEL_FLAG, by its own close control, gives the finger its game back', async () => {
  useGameStore.setState({ gameStarted: true, isAlive: true, selectedVillager: { id: 'gate-v', npcName: 'Gate' }, activeChestCoords: '1_2_3' });
  const dead = [];
  for (const flag of PANEL_FLAGS) {
    act(() => { setActive(false); useGameStore.setState({ ...closed, [flag]: true }); });
    render(<Menu />);
    const [close] = await whenLoaded(() => screen.queryAllByRole('button', { name: /^(close|×)$/i }));
    act(() => { fireEvent.click(close); });
    expect(useGameStore.getState()[flag], `SETUP: ${flag} did not close`).toBe(false);
    if (!getInput().active) dead.push(flag);
    cleanup();
  }
  expect(dead).toEqual([]);
});
