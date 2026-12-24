import type { StoreApi } from 'zustand';
import type { GameState } from '../store/gameState.ts';
import { PERSISTED_KEYS } from './saveSchema.ts';
import { inSession } from '../net/role.ts';

/**
 * The autosave scheduler (pure; the save is injected). schedule() arms one save `delayMs` after the first change since
 * the last save, and further changes join it rather than push it back: the clock advances gameTime every second, so a
 * timer restarted on each change would never fire while a game is being played. flush() saves at once if a save is
 * pending; cancel() drops it.
 */
export function createAutosave({ save, delayMs = 5000 }: { save: () => void; delayMs?: number }) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const clear = () => { if (timer !== null) { clearTimeout(timer); timer = null; } };
  return {
    schedule() { if (timer === null) timer = setTimeout(() => { timer = null; save(); }, delayMs); },
    flush() { if (timer !== null) { clear(); save(); } },
    cancel() { clear(); },
  };
}

// The keys whose change schedules a save: every key a save records, so a field cannot be persisted and never saved,
// and isAlive: a death changes what the save writes (store saveActiveWorld, game/saveSchema.js asRespawned), and with
// the clock held on the death screen nothing else would schedule one: a refresh there would load the save made alive.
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
 * `onLeave` does not run for it. Returns the uninstall. The store subscription runs on every write, the per-frame
 * position writes included, so the comparison is a plain loop over a frozen array.
 */
export function installAutosave(store: Pick<StoreApi<GameState>, 'getState' | 'subscribe'>, { save, onLeave, delayMs = 5000, doc = document, win = window }: {
  save: () => void; onLeave?: () => void; delayMs?: number; doc?: Document; win?: Window;
}) {
  // Where the player stood at the last save. The clock's second is a change like any other, so in the open a save is always pending; inside a
  // mission the day waits, and whoever walked on and closed the page there came back where they last solved something.
  let stood = store.getState().playerPosition;
  const autosave = createAutosave({ save: () => { stood = store.getState().playerPosition; save(); }, delayMs });
  const flush = () => {
    const p = store.getState().playerPosition;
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
  };
  const onUnload = (e: BeforeUnloadEvent) => {
    flush();
    // Told once that there is no room, perhaps an hour ago: the browser asks before all that was won since goes with the page.
    const { _saveFailing, _slotDeleted, gameStarted } = store.getState();
    if (_saveFailing && gameStarted && !_slotDeleted) e.preventDefault();
  };
  const onPageHide = (e: PageTransitionEvent) => {
    flush();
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
