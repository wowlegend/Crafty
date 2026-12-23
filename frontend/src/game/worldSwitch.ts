// worldSwitch.ts — the world switches the UI offers (the World Manager's Load and Create, the title's New World), wired to
// the live store, this tab's sessionStorage and the page reload. The switch itself is game/worldBoot.js switchWorld.
import { useGameStore } from '../store/useGameStore.jsx';
import { switchWorld } from './worldBoot.js';
import { reloadPage } from './pageReload.ts';
import type { Line } from '../i18n/i18n.ts';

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
 * Where the world would not save or sessionStorage refuses the note, nothing reloads, unless `orPlainVisit` (worldBoot.js
 * switchWorld). Returns the reason, a line's key for the caller to say, or null once the switch is made.
 */
export function goToWorld(note: { world?: string; fresh?: boolean }, orPlainVisit?: boolean): Line | null {
  return switchWorld(note, { getState: useGameStore.getState, storage: sessionStore(), reload: reloadPage, orPlainVisit }).refused as Line | undefined ?? null;
}
