// worldSwitch.ts: the change of world (game/worldBoot.ts switchWorld) for the game's own store, tab and page.
import { useGameStore } from '../store/useGameStore.jsx';
import { switchWorld, type BootNote } from './worldBoot.js';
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

/** Goes to the world `note` names. Null once it is done, or the line that says why not. */
export function goToWorld(note: BootNote, orPlainVisit?: boolean): Line | null {
  return switchWorld(note, { getState: useGameStore.getState, storage: sessionStore(), reload: reloadPage, orPlainVisit }).refused as Line | undefined ?? null;
}
