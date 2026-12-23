// worldSwitch.ts — the world switches the UI offers (the World Manager's Load and Create, the title's New World), wired to
// the live store, this tab's sessionStorage and the page reload. The switch itself is game/worldBoot.js switchWorld.
import { useGameStore } from '../store/useGameStore.jsx';
import { switchWorld } from './worldBoot.js';
import { reloadPage } from './pageReload.ts';

/** This tab's sessionStorage, or null where the browser refuses it (private mode, sandboxed frames). */
export function sessionStore(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/**
 * Save the world in play, leave `note` for the reload, and reload (game/worldBoot.js writeBootNote names the notes).
 * Where sessionStorage refuses the note, nothing reloads and the player is told (save.switchRefused), unless
 * `orPlainVisit`: the reload goes ahead as a plain visit (worldBoot.js switchWorld). Returns whether the switch was made.
 */
export function goToWorld(note: { world?: string; fresh?: boolean }, orPlainVisit?: boolean): boolean {
  const made = !!switchWorld(note, { getState: useGameStore.getState, storage: sessionStore(), reload: reloadPage, orPlainVisit });
  if (!made) useGameStore.getState().addNotification?.('save.switchRefused', 'warning');
  return made;
}
