// InputManager.tsx: the keys that open pages, choose a spell and talk, and the wheel over the belt. The hero's own are in player/keys.ts.
import { GameMethods } from '../GameMethods';
import { useGameStore } from '../store/useGameStore';
import { useState, useEffect } from 'react';
import { HOTBAR_BLOCKS } from '../world/Blocks.js';
import { keyOf, PAGES } from './bindings.ts';
import { getInput, digitsTaken } from './inputState.ts';
import { isAnyPanelOpen } from '../ui/panelState.ts';
import { holdBlock } from './inHand.ts';
import { blockingSurfaceUp, isInputLive } from './inputLive.ts';
import { isTextEntry } from './textEntry.ts';
import { talk } from './talk.ts';
import { toggleGroupTarget, openTab, stepTab, openOnly } from '../ui/panelGroups.ts';
import { releasePointerLock, requestGameLock } from './pointerLock.ts';
import { makeWheelStepper, nextHotbarSlot } from './wheelStep.ts';
import type { GameState } from '../store/gameState.ts';
import { takePicture } from '../render/snapshot.ts';

// The keys that toggle something: a held one's auto-repeat must not toggle it again at the repeat rate.
const TOGGLE_KEYS = new Set(['KeyB', 'KeyH', 'KeyJ', 'KeyK', 'KeyM', 'Tab', 'KeyG', 'KeyI', 'KeyQ', 'KeyE', 'F3']);

/** The page each key opens, or null where the key closes it. */
const PAGE_KEYS: Readonly<Record<string, (s: GameState) => Parameters<typeof openOnly>[0]>> = {
  Tab: (s) => toggleGroupTarget('character', s),
  KeyJ: (s) => toggleGroupTarget('journal', s),
  KeyK: (s) => (s.showPowers ? null : 'showPowers'),
  // On the pirate's sea it is his map, once he has given it.
  KeyM: (s) => (s.showSeaMap || s.showLandMap ? null : s.missionHere === 'maps' && s.missions?.maps?.seen === true ? 'showSeaMap' : 'showLandMap'),
  KeyH: (s) => (s.showControls ? null : 'showControls'),
  KeyB: (s) => (s.showBuildingTools ? null : 'showBuildingTools'),
  KeyI: () => null, // it takes a picture, below, and puts it away
};

export function useInputManager() {
  const [showStats, setShowStats] = useState(false);

  useEffect(() => {
    const step = makeWheelStepper();
    const handleWheel = (event: WheelEvent) => {
      const state = useGameStore.getState();
      if (!isInputLive(state, getInput().active)) return;
      const dir = step(event);
      if (!dir) return;
      if (!state.building) holdBlock(); // the first notch takes the block in hand, the next goes on to another
      else state.setSelectedBlock(HOTBAR_BLOCKS[nextHotbarSlot(HOTBAR_BLOCKS.indexOf(state.selectedBlock), dir, HOTBAR_BLOCKS.length)]);
    };
    window.addEventListener('wheel', handleWheel, { passive: true });
    return () => window.removeEventListener('wheel', handleWheel);
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // This hears every key ahead of every field. One in the middle of a composition is the input method's (some engines say so by 229 alone),
      // and one aimed at a text field is text. Esc still closes the field's panel.
      if (event.isComposing || event.keyCode === 229) return;
      if (event.code !== 'Escape' && isTextEntry(event.target)) return;
      const code = keyOf(event);
      if (event.repeat && TOGGLE_KEYS.has(code)) return;
      const state = useGameStore.getState();
      if (state.endingPending) return; // the ending answers its own keys (ui/ending/EndingScreen.tsx), Esc among them
      const anyPanelOpen = isAnyPanelOpen(state), live = isInputLive(state, getInput().active);
      const taken = () => { event.preventDefault(); event.stopImmediatePropagation(); };

      if (event.code === 'Escape') {
        taken();
        // The browser lent the game its Esc (input/fullScreen.ts), so it did not take the mouse back itself: done here, which opens the pause as
        // any unlock does.
        if (!anyPanelOpen && document.pointerLockElement) { releasePointerLock(); return; }
        if (anyPanelOpen) openOnly(null);
        // The title is left by its own buttons: a lock granted here, seconds after a click on Settings, would begin a game.
        if (!state.atTitle) requestGameLock(useGameStore.getState());
        return;
      }

      if (event.metaKey || event.ctrlKey) return; // the browser's: Cmd+1 turns to its first tab, and throws no fire

      // Tab in any other dialog is that dialog's, for its focus (ui/primitives/Modal.tsx): it closes only the pages whose key it is. What presses a
      // button, moves a dial or scrolls is the page's as well, whatever the player has laid on it for play.
      const group = code === 'Tab' ? 'character' : code === 'KeyJ' ? 'journal' : null;
      if (anyPanelOpen && PAGES.test(event.code) && !(event.code === 'Tab' && group && openTab(group, state))) return;

      // Q and E turn the menu's pages.
      if ((code === 'KeyQ' || code === 'KeyE') && openTab(null, state) && state.gameStarted) {
        taken();
        openOnly(stepTab(state, code === 'KeyQ' ? -1 : 1));
        return;
      }

      const page = PAGE_KEYS[code];
      if (page && (live || (anyPanelOpen && !state.atTitle)) && (code !== 'KeyI' || state.showPicture)) {
        taken();
        const opens = page(state);
        openOnly(opens);
        if (opens === 'showControls') state.markControlsSeen();
        if (!opens) requestGameLock(useGameStore.getState());
        return;
      }

      if (live && !digitsTaken()) {
        const nth = /^Digit[1-4]$/.test(code) ? Number(code[5]) : 0;
        if (nth && GameMethods.powers) { if (!event.repeat) GameMethods.powers.press(nth - 1); }
        else {
          // The powers' own file is still on its way: the choice waits for it, of those the player has.
          const { open } = state.runeBook;
          if (nth === 1) state.setActiveSpell('fireball');
          if (nth === 2 && open.includes('frost')) state.setActiveSpell('iceball');
          if (nth === 3 && open.includes('storm')) state.setActiveSpell('lightning');
          if (nth === 4 && open.includes('void')) state.setActiveSpell('arcane');
        }
      }

      if (event.key === 'F3') {
        setShowStats((on) => !on);
        event.preventDefault();
        return;
      }
      if (code === 'KeyG' && live) {
        event.preventDefault();
        talk(state);
      }
      if (code === 'KeyI' && live) {
        event.preventDefault();
        void takePicture();
      }
    };

    window.addEventListener('keydown', handleKeyDown, { capture: true, passive: false });
    return () => window.removeEventListener('keydown', handleKeyDown, { capture: true });
  }, []);

  // A surface that covers the game takes the mouse back, whatever opened it: under a lock every click goes to the canvas, and the surface's own
  // buttons could not be pressed. This is the one release for all of them, and for a death.
  const blocked = useGameStore(blockingSurfaceUp);
  useEffect(() => { if (blocked) releasePointerLock(); }, [blocked]);

  return { showStats, setShowStats };
}
