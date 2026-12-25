import { GameMethods } from '../GameMethods';
import { useGameStore } from '../store/useGameStore';
import { useState, useEffect, useRef } from 'react';
import { HOTBAR_BLOCKS } from '../world/Blocks.js';
import { keyOf, PAGES } from './bindings.ts';
import { getInput, digitsTaken } from './inputState.ts';
import { isAnyPanelOpen, coveringSurfaceUp } from '../ui/panelState.ts';
import { holdBlock } from './inHand.ts';
import { isInputLive } from './inputLive.ts';
import { isTextEntry } from './textEntry.ts';
import { talk } from './talk.ts';
import { toggleGroupTarget, openTab, stepTab, panelWrites, applyPanelWrites, closeAllPanels } from '../ui/panelGroups.ts';
import type { PanelFlag } from '../ui/panelState.ts';
import { releasePointerLock, requestGameLock } from './pointerLock.ts';
import { makeWheelStepper, nextHotbarSlot } from './wheelStep.ts';
import { takePicture } from '../render/snapshot.ts';

// The keys that toggle something: a held one's auto-repeat must not toggle it again at the repeat rate.
const TOGGLE_KEYS = new Set(['KeyB', 'KeyH', 'KeyJ', 'KeyK', 'KeyM', 'Tab', 'KeyG', 'KeyI', 'KeyQ', 'KeyE', 'F3']);

export function useInputManager(isAlive: boolean) {
  const [showStats, setShowStats] = useState(false);
  // The Powers panel and the Journal's Feats tab are store flags (ui/panelState.js), returned here as they always were.
  const showAchievements = useGameStore((s) => s.showAchievements);
  const setShowAchievements = useGameStore((s) => s.setShowAchievements);
  const showPowers = useGameStore((s) => s.showPowers);
  const setShowPowers = useGameStore((s) => s.setShowPowers);

  useEffect(() => {
    // One slot per notch, not per event (input/wheelStep.js): a trackpad swipe used to spin the bar through 30 slots.
    const step = makeWheelStepper();
    const handleWheel = (event: WheelEvent) => {
      const state = useGameStore.getState();
      if (!isInputLive(state, getInput().active)) return;
      const dir = step(event);
      if (!dir) return;
      if (!state.building) { holdBlock(); return; } // the first notch takes the block in hand, the next goes on to another
      const next = nextHotbarSlot(HOTBAR_BLOCKS.indexOf(state.selectedBlock), dir, HOTBAR_BLOCKS.length);
      state.setSelectedBlock(HOTBAR_BLOCKS[next]);
    };
    window.addEventListener('wheel', handleWheel, { passive: true });
    return () => window.removeEventListener('wheel', handleWheel);
  }, []);

  // Keep the latest Show Stats value in a ref to avoid rebinding the key listener.
  const showStatsRef = useRef(showStats);
  useEffect(() => {
    showStatsRef.current = showStats;
  });

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // This listener runs on the window in the capture phase, ahead of every field. A key mid-composition is the IME's
      // (keyCode 229 is the signal some engines send for the key that ends one), and a key aimed at a text field is text:
      // b, h and j are panel keys, and World Manager's name field must take them. Esc still closes the field's panel.
      if (event.isComposing || event.keyCode === 229) return;
      if (event.code !== 'Escape' && isTextEntry(event.target)) return;
      const code = keyOf(event);
      if (event.repeat && TOGGLE_KEYS.has(code)) return;
      const state = useGameStore.getState();
      if (state.endingPending) return; // the ending answers its own keys (ui/ending/EndingScreen.tsx), Esc among them
      // Show Stats is not a panel (ui/panelState.js): spells, claims and every other key act with the readout up.
      const anyPanelOpen = isAnyPanelOpen(state);
      // Input acts on the world only while it is live and nothing covers the game (input/inputLive.js).
      const live = isInputLive(state, getInput().active);

      if (event.code === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        // The browser lent the game its Esc (input/fullScreen.ts), so it did not take the mouse back itself: done here, which
        // opens the pause page as any unlock does.
        if (!anyPanelOpen && document.pointerLockElement) { releasePointerLock(); return; }
        // Every panel, from the one list (ui/panelGroups.js closeAllPanels over PANEL_FLAGS): a panel added later closes.
        if (anyPanelOpen) closeAllPanels(state);
        // Back into the game (under a lock the browser takes the Esc itself: App opens the pause panel on the unlock). The
        // title is left by its own buttons: a lock granted here, seconds after a click on Settings, began a game.
        if (!state.atTitle) requestGameLock(useGameStore.getState());
        return;
      }

      if (event.metaKey || event.ctrlKey) return; // the browser's: Cmd+1 turns to its first tab, and throws no fire

      // Tab in any other dialog is that dialog's: it reaches the focus trap (ui/primitives/Modal.jsx). It only closes
      // the pages whose key it is: Character, unless the player has laid something else there. What presses a button, moves a dial or
      // scrolls is the page's as well, whatever they have laid on it for play.
      const group = code === 'Tab' ? 'character' : code === 'KeyJ' ? 'journal' : null;
      if (anyPanelOpen && PAGES.test(event.code) && !(event.code === 'Tab' && group && openTab(group, state))) return;

      // Q and E turn the menu's pages.
      if ((code === 'KeyQ' || code === 'KeyE') && openTab(null, state) && state.gameStarted) {
        event.preventDefault();
        event.stopImmediatePropagation();
        applyPanelWrites(panelWrites(stepTab(state, code === 'KeyQ' ? -1 : 1)), state);
        return;
      }

      if (live || (anyPanelOpen && !state.atTitle)) {
        // B opens Build and H the controls panel, or closes it when it is up. Tab opens Character (gear, powers)
        // and J the Journal (quests, feats), each on its first tab, or closes the group when one of its tabs is up
        // (ui/panelGroups.js), and M the treasure map. Each closes every other panel first, from the one list.
        const runes = code === 'KeyK';
        const map = code === 'KeyM' && state.missions?.maps?.seen === true; // the pirate's, once there is one
        const picture = code === 'KeyI' && state.showPicture; // I takes one, below, and puts it away
        if (group || runes || map || picture || code === 'KeyH' || code === 'KeyB') {
          event.preventDefault();
          event.stopImmediatePropagation();
          let target: PanelFlag | null;
          if (group) target = toggleGroupTarget(group, state);
          else if (runes) target = state.showPowers ? null : 'showPowers';
          else if (map) target = state.showSeaMap ? null : 'showSeaMap';
          else if (picture) target = null;
          else if (code === 'KeyH') target = state.showControls ? null : 'showControls';
          else target = state.showBuildingTools ? null : 'showBuildingTools';
          applyPanelWrites(panelWrites(target), state);
          if (target === 'showControls') state.markControlsSeen?.();
          // Opening needs no release here: the panel is a covering surface, and the effect below gives the pointer back.
          if (!target) requestGameLock(useGameStore.getState());
          return;
        }
      }

      const nth = /^Digit[1-4]$/.test(code) ? Number(code[5]) : 0;
      if (live && nth && GameMethods.powers && !digitsTaken()) { if (!event.repeat) GameMethods.powers.press(nth - 1); }
      else if (live && !digitsTaken()) {
        // The powers' own file is still on its way: the choice waits for it, of those the player has.
        const { open } = state.runeBook;
        if (code === 'Digit1') state.setActiveSpell('fireball');
        if (code === 'Digit2' && open.includes('frost')) state.setActiveSpell('iceball');
        if (code === 'Digit3' && open.includes('storm')) state.setActiveSpell('lightning');
        if (code === 'Digit4' && open.includes('void')) state.setActiveSpell('arcane');
      }

      if (event.key === 'F3') {
        setShowStats(!showStatsRef.current);
        event.preventDefault();
        return;
      }

      if (code === 'KeyG' && live) {
        event.preventDefault();
        // The talk verb (input/talk.js): the smith opens Mara's Forge, the merchant trades, the healer heals, the warden
        // hints, and with no villager near a chest beside the player opens. Only a panel exits pointer lock, through the
        // covering-surface effect below.
        talk(state);
        return;
      }

      if (code === 'KeyI' && live) {
        event.preventDefault();
        void takePicture();
      }

    };

    window.addEventListener('keydown', handleKeyDown, { capture: true, passive: false });
    return () => window.removeEventListener('keydown', handleKeyDown, { capture: true });
  }, []);

  // A surface that covers the game takes the pointer back, whatever opened it: the one release for every opener (the
  // panel keys, G, a chest from the world, the ending, a lost WebGL context). Under a lock every click goes to the canvas,
  // so a surface raised with the lock held leaves its control unclickable while the clicks act behind it. App's
  // pause-on-unlock is suppressed for the release (ui/panelState.js).
  const covered = useGameStore((s) => coveringSurfaceUp(s));
  useEffect(() => {
    if (covered) releasePointerLock();
  }, [covered]);

  useEffect(() => {
    if (!isAlive) releasePointerLock();
  }, [isAlive]);

  return {
    showStats, setShowStats,
    showAchievements, setShowAchievements,
    showPowers, setShowPowers
  };
}
