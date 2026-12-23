// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
vi.mock('../../src/input/touchDevice', async (orig) => ({ ...(await orig()), isTouchDevice: () => true, isTouchUIMode: () => true }));
import { render, screen, cleanup, fireEvent, act } from '@testing-library/react';
import { AnimatePresence, m } from 'framer-motion';
import { useShallow } from 'zustand/react/shallow';
import { MotionProvider } from '../../src/ui/MotionProvider.tsx';
import { SoundProvider } from '../../src/SoundManager.jsx';
import { Modal } from '../../src/ui/primitives/Modal.tsx';
import TouchControls from '../../src/ui/TouchControls.jsx';
import { MenuSystem } from '../../src/MenuSystem.jsx';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { selectHudState } from '../../src/store/hudState.ts';
import { setActive } from '../../src/input/inputState.ts';
import { useActiveInput } from '../../src/input/useActiveInput.js';
import { ownsTouch } from '../../src/input/touchOwnership.js';

// A MODAL'S BACKDROP CLOSES ONLY FOR A PRESS THAT BEGAN ON IT, AND A MODAL ON ITS WAY OUT IS NO LONGER A SURFACE.
//
// 1. A click that did not begin on a backdrop must not close its panel: a press elsewhere can end over one, and a drag that
//    begins inside the card and ends on the backdrop is the same shape. The menu's pages and the counters have no such
//    backdrop (a near miss must not end them: ui/menu/MenuPage.jsx), so the Modal itself is what is measured. jsdom does
//    not hit-test, so the click is dispatched on the backdrop, where the browser lands it.
// 2. A panel inside AnimatePresence stays in the DOM through its exit. While it faded it still declared aria-modal, which
//    the touch layer reads as a control that owns its touches (input/touchOwnership.js, lane L1), and it still took the
//    pointer, so the first touch on the world after a close neither looked nor moved (L1's leftover). Leaving, a surface
//    claims nothing and takes no pointer.

const QUEST_STUB = { achievements: [], unlockedAchievements: [], stats: {}, quests: [] };
const NOOP = () => {};
function Harness() {
  const gameState = useGameStore(useShallow(selectHudState));
  const isPointerLocked = useActiveInput();
  return (
    <MotionProvider>
      <SoundProvider>
        <TouchControls isWorldBuilt talentsOpen={false} otherPanelOpen={false} onOpenTalents={NOOP} />
        <MenuSystem gameState={gameState} showAchievements={false} setShowAchievements={NOOP}
          showSpellUpgrades={false} setShowSpellUpgrades={NOOP} isPointerLocked={isPointerLocked}
          setIsPointerLocked={setActive} showStats={false} setShowStats={NOOP} questSystem={QUEST_STUB} />
      </SoundProvider>
    </MotionProvider>
  );
}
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

describe('the Modal primitive alone', () => {
  it('a click on a child that lets it bubble does not close, even after a press on the backdrop', () => {
    const onClose = vi.fn();
    render(<Modal testId="plain-modal" label="Plain" onClose={onClose}><span data-testid="plain-child">a label</span></Modal>);
    const backdrop = screen.getByTestId('plain-modal');
    fireEvent.pointerDown(backdrop);
    fireEvent.click(screen.getByTestId('plain-child'));
    const afterChild = onClose.mock.calls.length;
    fireEvent.pointerDown(backdrop);
    fireEvent.click(backdrop);
    expect(onClose, 'PRESENCE: a press and a click on the backdrop did not close it').toHaveBeenCalledTimes(1);
    expect(afterChild, 'a click on a child closed the modal').toBe(0);
  });
});

/** Render `node` inside AnimatePresence, then take it away: the leaving element while its exit runs. */
function leaving(node, find) {
  const view = (open) => <MotionProvider><AnimatePresence>{open && node}</AnimatePresence></MotionProvider>;
  const r = render(view(true));
  const up = find();
  const whileUp = { modal: up?.getAttribute('aria-modal') ?? null, owns: ownsTouch(up), pointer: up?.style.pointerEvents || '' };
  r.rerender(view(false));
  const out = find();
  const whileLeaving = out ? { modal: out.getAttribute('aria-modal'), owns: ownsTouch(out), pointer: out.style.pointerEvents || '' } : null;
  r.unmount();
  return { whileUp, whileLeaving };
}

describe('a modal surface on its way out is no longer a surface', () => {
  it('claims nothing and takes no pointer while it leaves', () => {
    const cases = {
      modal: leaving(
        <Modal key="m" testId="leaving-modal" label="Leaving" onClose={NOOP}>
          <m.div exit={{ opacity: 0 }} transition={{ duration: 5 }}>card</m.div>
        </Modal>,
        () => screen.queryByTestId('leaving-modal')),
    };
    const bad = [];
    for (const [name, { whileUp, whileLeaving }] of Object.entries(cases)) {
      if (whileUp.modal !== 'true' || !whileUp.owns) bad.push(`${name}: SETUP: up, it is not a modal surface that owns its touch (${JSON.stringify(whileUp)})`);
      if (!whileLeaving) { bad.push(`${name}: SETUP: it left the DOM at once, so its exit was never seen`); continue; }
      if (whileLeaving.modal === 'true' || whileLeaving.owns) bad.push(`${name}: leaving, it still claims touches (${JSON.stringify(whileLeaving)})`);
      if (whileLeaving.pointer !== 'none') bad.push(`${name}: leaving, it still takes the pointer (${JSON.stringify(whileLeaving)})`);
    }
    expect(bad).toEqual([]);
  });

});
