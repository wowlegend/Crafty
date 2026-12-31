import type { StoreApi } from 'zustand';
import type { GameState } from '../store/gameState.ts';
import { PERSISTED_KEYS, savePosition } from './saveSchema.ts';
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
 * Autosave `store`: a change to any persisted key schedules `save`, and hiding the tab or unloading saves a pending one
 * at once, or where the player has walked to since the last. While the page is hidden a change schedules nothing; it is held, and scheduled when the page is shown again:
 * with two tabs on one world, a write from the hidden one is newer than the save the visible one read, which refuses the
 * visible tab's next save (store saveActiveWorld; DECISIONS 2026-10-31 item 331). Another page's write of the storage
 * is handed to the store at once (noteStorageWrite), so a stale tab is told when the other saves. At pagehide (a refresh,
 * a close, a navigation away; HTML's unload steps fire it before the page is hidden, and a browser may fire it without
 * beforeunload) a pending save is written, then `onLeave` runs, so it sees the slot that save made (game/worldBoot.js
 * leaveTabNote). A page kept for the back-forward cache is not going: it may be shown again, alive, with no boot, so
 * `onLeave` does not run for it. A phone ends a page without any of that, so what the next one needs in order to go on is told all along: `inPlay(true)`
 * at each save and as the page goes out of sight or comes back, `inPlay(false)` at every goodbye (net/dropped.ts). Returns the uninstall. The store subscription runs on every write, the per-frame
 * position writes included, so the comparison is a plain loop over a frozen array.
 */
export function installAutosave(store: Pick<StoreApi<GameState>, 'getState' | 'subscribe'>, { save, onLeave, inPlay, delayMs = 5000, doc = document, win = window }: {
  save: () => void; onLeave?: () => void; inPlay?: (on: boolean) => void; delayMs?: number; doc?: Document; win?: Window;
}) {
  // Where the player stood at the last save. The clock's second is a change like any other, so in the open a save is always pending; inside a
  // mission the day waits, and whoever walked on and closed the page there came back where they last solved something.
  // Asked of the body: `playerPosition` is a fifth of a second old, two metres at a run.
  const at = () => savePosition(store.getState());
  let stood = at();
  let going = false; // the browser says that the page is hidden after it has said that it goes
  const plays = () => { if (!going) inPlay?.(true); };
  const autosave = createAutosave({ save: () => { stood = at(); save(); plays(); }, delayMs });
  const flush = () => {
    const p = at();
    if (p && (!stood || Math.hypot(p.x - stood.x, p.y - stood.y, p.z - stood.z) >= 1)) autosave.schedule();
    autosave.flush();
  };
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
    if (doc.visibilityState === 'hidden') flush();
    else if (held) { held = false; autosave.schedule(); }
    plays();
  };
  const onUnload = (e: BeforeUnloadEvent) => {
    flush();
    // Told once that there is no room, perhaps an hour ago: the browser asks before all that was won since goes with the page.
    const { _saveFailing, _slotDeleted, gameStarted } = store.getState();
    if (_saveFailing && gameStarted && !_slotDeleted) e.preventDefault();
  };
  const onPageHide = (e: PageTransitionEvent) => {
    flush();
    going = true;
    inPlay?.(false);
    if (!e.persisted) onLeave?.();
  };
  const onPageShow = () => { going = false; plays(); };
  const onStorage = () => store.getState().noteStorageWrite();
  doc.addEventListener('visibilitychange', onVisibility);
  win.addEventListener('beforeunload', onUnload);
  win.addEventListener('pagehide', onPageHide);
  win.addEventListener('pageshow', onPageShow);
  win.addEventListener('storage', onStorage);
  plays(); // one that goes on from the last may be ended before its first save
  return () => {
    unsub();
    inPlay?.(false);
    doc.removeEventListener('visibilitychange', onVisibility);
    win.removeEventListener('beforeunload', onUnload);
    win.removeEventListener('pagehide', onPageHide);
    win.removeEventListener('pageshow', onPageShow);
    win.removeEventListener('storage', onStorage);
    autosave.cancel();
  };
}
