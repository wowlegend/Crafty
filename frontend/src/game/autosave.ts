import type { StoreApi } from 'zustand';
import type { GameState } from '../store/gameState.ts';
import { PERSISTED_KEYS } from './saveSchema.ts';
import { inSession } from '../net/role.ts';

/** Saves `delayMs` after the first change since the last save. Later changes join that one and do not push it back: the clock changes every
 *  second, so a timer begun anew each time would never run out. */
export function createAutosave({ save, delayMs = 5000 }: { save: () => void; delayMs?: number }) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const clear = () => { if (timer !== null) { clearTimeout(timer); timer = null; } };
  return {
    schedule() { if (timer === null) timer = setTimeout(() => { timer = null; save(); }, delayMs); },
    flush() { if (timer !== null) { clear(); save(); } },
    cancel() { clear(); },
  };
}

// What schedules a save: every key a save records, and isAlive, since a death changes what is written (game/saveSchema.ts asRespawned) and
// nothing else moves on the death screen.
const TRIGGER_KEYS: readonly (keyof GameState)[] = [...PERSISTED_KEYS, 'isAlive'];

/**
 * Saves `store` as it changes, and at once when the tab is hidden or left. A hidden page saves nothing: with two tabs on one world its write
 * would be newer than what the visible one read, whose next save is then refused. Another page's write is told to the store
 * (noteStorageWrite). `onLeave` runs after the last save of a page that goes for good, not one the browser keeps to show again. Returns
 * the way to stop.
 */
export function installAutosave(store: Pick<StoreApi<GameState>, 'getState' | 'subscribe'>, { save, onLeave, delayMs = 5000, doc = document, win = window }: {
  save: () => void; onLeave?: () => void; delayMs?: number; doc?: Document; win?: Window;
}) {
  const autosave = createAutosave({ save, delayMs });
  let held = false;
  const unsub = store.subscribe((s, prev) => {
    for (let i = 0; i < TRIGGER_KEYS.length; i++) {
      if (s[TRIGGER_KEYS[i]] !== prev[TRIGGER_KEYS[i]]) {
        // With friends in it the world goes on while its host's tab is hidden, so what they do is saved as it happens.
        if (doc.visibilityState === 'hidden' && !inSession()) held = true;
        else autosave.schedule();
        return;
      }
    }
  });
  const onVisibility = () => {
    if (doc.visibilityState === 'hidden') autosave.flush();
    else if (held) { held = false; autosave.schedule(); }
  };
  const onUnload = () => autosave.flush();
  const onPageHide = (e: PageTransitionEvent) => {
    autosave.flush();
    if (!e.persisted) onLeave?.();
  };
  const onStorage = () => store.getState().noteStorageWrite();
  doc.addEventListener('visibilitychange', onVisibility);
  win.addEventListener('beforeunload', onUnload);
  win.addEventListener('pagehide', onPageHide);
  win.addEventListener('storage', onStorage);
  return () => {
    unsub();
    doc.removeEventListener('visibilitychange', onVisibility);
    win.removeEventListener('beforeunload', onUnload);
    win.removeEventListener('pagehide', onPageHide);
    win.removeEventListener('storage', onStorage);
    autosave.cancel();
  };
}
