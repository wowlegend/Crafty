import { GameMethods } from '../GameMethods';
import { useGameStore } from '../store/useGameStore';
import { useState, useEffect, useRef } from 'react';
import { HOTBAR_BLOCKS } from '../world/Blocks.js';
import { getInput, digitsTaken } from './inputState.ts';
import { isAnyPanelOpen, coveringSurfaceUp } from '../ui/panelState.ts';
import { isInputLive } from './inputLive.ts';
import { talk } from './talk.ts';
import { toggleGroupTarget, openTab, stepTab, panelWrites, applyPanelWrites, closeAllPanels } from '../ui/panelGroups.ts';
import type { PanelFlag } from '../ui/panelState.ts';
import { releasePointerLock, requestGameLock } from './pointerLock.ts';
import { makeWheelStepper, nextHotbarSlot } from './wheelStep.ts';

// The input types a key types into. A checkbox, a button or a slider takes no text, so the game's keys stay live on them.
const NON_TEXT_INPUTS = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file', 'image']);
function isTextEntry(at: EventTarget | null) {
  if (!at || typeof at !== 'object') return false;
  const target = at as Partial<HTMLInputElement>;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return tag === 'INPUT' && !NON_TEXT_INPUTS.has(String(target.type || 'text').toLowerCase());
}
// The keys that toggle something: a held one's auto-repeat must not toggle it again at the repeat rate.
const TOGGLE_KEYS = new Set(['KeyB', 'KeyH', 'KeyJ', 'KeyK', 'KeyM', 'Tab', 'KeyG', 'KeyQ', 'KeyE', 'F3']);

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
      if (event.repeat && TOGGLE_KEYS.has(event.code)) return;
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

      // Tab in any other dialog is that dialog's: it reaches the focus trap (ui/primitives/Modal.jsx). It only closes
      // Character, whose key it is.
      if (event.code === 'Tab' && anyPanelOpen && !openTab('character', state)) return;

      // Q and E turn the menu's pages.
      if ((event.code === 'KeyQ' || event.code === 'KeyE') && openTab(null, state) && state.gameStarted) {
        event.preventDefault();
        event.stopImmediatePropagation();
        applyPanelWrites(panelWrites(stepTab(state, event.code === 'KeyQ' ? -1 : 1)), state);
        return;
      }

      if (live || (anyPanelOpen && !state.atTitle)) {
        // B opens Build and H the controls panel, or closes it when it is up. Tab opens Character (gear, powers)
        // and J the Journal (quests, feats), each on its first tab, or closes the group when one of its tabs is up
        // (ui/panelGroups.js), and M the treasure map. Each closes every other panel first, from the one list.
        const group = event.code === 'Tab' ? 'character' : event.code === 'KeyJ' ? 'journal' : null;
        const runes = event.code === 'KeyK';
        const map = event.code === 'KeyM' && state.missions?.maps?.seen === true; // the pirate's, once there is one
        if (group || runes || map || event.code === 'KeyH' || event.code === 'KeyB') {
          event.preventDefault();
          event.stopImmediatePropagation();
          let target: PanelFlag | null;
          if (group) target = toggleGroupTarget(group, state);
          else if (runes) target = state.showPowers ? null : 'showPowers';
          else if (map) target = state.showSeaMap ? null : 'showSeaMap';
          else if (event.code === 'KeyH') target = state.showControls ? null : 'showControls';
          else target = state.showBuildingTools ? null : 'showBuildingTools';
          applyPanelWrites(panelWrites(target), state);
          if (target === 'showControls') state.markControlsSeen?.();
          // Opening needs no release here: the panel is a covering surface, and the effect below gives the pointer back.
          if (!target) requestGameLock(useGameStore.getState());
          return;
        }
      }

      const nth = /^Digit[1-4]$/.test(event.code) ? Number(event.code[5]) : 0;
      if (live && nth && GameMethods.powers && !digitsTaken()) { if (!event.repeat) GameMethods.powers.press(nth - 1); }
      else if (live && !digitsTaken()) {
        // The powers' own file is still on its way: the choice waits for it, of those the player has.
        const { open } = state.runeBook;
        if (event.code === 'Digit1') state.setActiveSpell('fireball');
        if (event.code === 'Digit2' && open.includes('frost')) state.setActiveSpell('iceball');
        if (event.code === 'Digit3' && open.includes('storm')) state.setActiveSpell('lightning');
        if (event.code === 'Digit4' && open.includes('void')) state.setActiveSpell('arcane');
      }

      if (event.key === 'F3') {
        setShowStats(!showStatsRef.current);
        event.preventDefault();
        return;
      }

      if (event.code === 'KeyG' && live) {
        event.preventDefault();
        // The talk verb (input/talk.js): the smith opens Mara's Forge, the merchant trades, the healer heals, the warden
        // hints, and with no villager near a chest beside the player opens. Only a panel exits pointer lock, through the
        // covering-surface effect below.
        talk(state);
        return;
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
