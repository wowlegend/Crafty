// worldBoot.ts: every change of world is a new page. Much of a world is not in the store (the dragon's fight, the quest log, the mobs, the player's body), so
// a load into a running game left the old world's in the new one. A switch saves the world in play, leaves a note in the tab and reloads; the page loads the
// world it names into the store before anything is drawn.
import { readPrologueEligible } from './prologueFlags.ts';
import { savePosition } from './saveSchema.ts';
import { seedClimate } from '../world/climate.ts';
import { settleLand } from '../world/settleLand.ts';
import { net } from '../net/role.ts';
import type { Line } from '../i18n/i18n.ts';
import type { AddNotification, GameState, GameStore } from '../store/gameState.ts';
import type { WorldEntry, WorldSave } from './worldSaves.ts';

/** Where a tab is on its way to (writeBootNote); `left` when the page wrote it as it went (leaveTabNote), `noRoom` when others that
 *  came with that world did not fit, for the title to say. */
export interface BootNote { world?: string; fresh?: boolean; left?: boolean; noRoom?: boolean }
type Tab = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
interface Saves {
  listWorlds(): WorldEntry[];
  readWorld(id: string): WorldSave | null;
  emptyPlaceholder?(entry: WorldEntry, data: WorldSave): boolean;
  pruneEmptySlots?(keepId?: string | null): string[];
}
type Found = { entry: WorldEntry; data: WorldSave };

/** The note of a world switch, in the tab's own storage: it survives a reload and dies with the tab. */
export const BOOT_NOTE_KEY = 'crafty.boot';

/** Leaves the note: `{ world }` loads that slot, `{ fresh: true }` starts a world that has none yet, both a new world in a slot already written. Whether the
 *  storage took it. */
export function writeBootNote(storage: Pick<Storage, 'setItem'>, note: BootNote): boolean {
  try {
    storage.setItem(BOOT_NOTE_KEY, JSON.stringify(note));
    return true;
  } catch {
    return false;
  }
}

/** Whether the tab is on its way to a world of its own: a note that names one waits, and it is a switch's, not the one
 *  every page leaves as it goes (leaveTabNote), which must not shut out an invite opened in a tab that played before. */
export function bootNoteWaits(storage: Pick<Storage, 'getItem'> | null): boolean {
  try {
    const note = JSON.parse(storage?.getItem(BOOT_NOTE_KEY) || 'null');
    return !!note && !note.left && (!!note.world || note.fresh === true);
  } catch {
    return false;
  }
}

/** The note, and it is gone: a second load of the tab is a plain visit. */
type Noted = { fresh?: true; world: string | null; noRoom?: true } | null;
export function takeBootNote(storage: Pick<Storage, 'getItem' | 'removeItem'>): Noted {
  const note = readBootNote(storage);
  try { storage.removeItem(BOOT_NOTE_KEY); } catch { return null; }
  return note;
}

/** The note as it stands, or null for none or one that cannot be read. */
function readBootNote(storage: Pick<Storage, 'getItem'>): Noted {
  let note = null;
  try { note = JSON.parse(storage.getItem(BOOT_NOTE_KEY) ?? 'null'); } catch { return null; }
  if (!note || typeof note !== 'object') return null;
  const world = typeof note.world === 'string' && note.world ? note.world : null;
  if (note.fresh === true) return { fresh: true, world };
  return world ? { world, ...(note.noRoom === true && { noRoom: true }) } : null;
}

/** The tab's attempt at a world: left as the scene is about to mount, and taken back once the world has run a frame (systems/BootSettle.tsx). A plain visit
 *  that finds it knows that the last page to load this world never ran it: loading it again would break again. */
export const BOOT_ATTEMPT_KEY = 'crafty.bootAttempt';

function attemptedWorld(session: Pick<Storage, 'getItem'>): string | null {
  try {
    const v = JSON.parse(session.getItem(BOOT_ATTEMPT_KEY) || 'null');
    return v && typeof v.world === 'string' ? v.world : null;
  } catch {
    return null;
  }
}

/** World `id` is about to mount. Not told at the load: a refresh while the scene downloads is a player who would not wait. */
export function attemptBoot(session: Pick<Storage, 'setItem'> | null, id: string | null) {
  if (!session || !id) return;
  try {
    session.setItem(BOOT_ATTEMPT_KEY, JSON.stringify({ world: id }));
  } catch { /* storage refused: no hold on the next visit */ }
}

/** World `id` has run: its attempt is taken back, and no other's. */
export function settleBoot(session: Pick<Storage, 'getItem' | 'removeItem'> | null, id: string | null) {
  if (!session || !id) return;
  try {
    if (attemptedWorld(session) === id) session.removeItem(BOOT_ATTEMPT_KEY);
  } catch { /* storage refused: the attempt stays, and the next plain visit holds the world on the title */ }
}

/** An index entry of a world this player owns. */
const ownedEntry = (w: WorldEntry) => !!w && typeof w.id === 'string' && (w.is_owner || w.id.startsWith('local_'));

/** The world a plain visit goes on with: the one written last whose save reads. One that nobody named and nothing was earned in is passed over for an older
 *  one, if there is any. */
export function latestOwnedWorld(saves: Pick<Saves, 'listWorlds' | 'readWorld' | 'emptyPlaceholder'>): Found | null {
  let newest: Found | null = null;
  for (const entry of saves.listWorlds()) {
    if (!ownedEntry(entry)) continue;
    const data = saves.readWorld(entry.id);
    if (!data) continue;
    if (!saves.emptyPlaceholder?.(entry, data)) return { entry, data };
    newest = newest || { entry, data };
  }
  return newest;
}

/** The world a visit to a friend is played from: the one the tab's note names, else as a plain visit. The note stays, for a visit that does not come about. */
export function visitorsWorld(saves: Saves, session: Pick<Storage, 'getItem'> | null): Found | null {
  const note = session ? readBootNote(session) : null;
  const noted = note?.world ? notedWorld(saves, note.world) : null;
  return noted && !saves.emptyPlaceholder?.(noted.entry, noted.data) ? noted : latestOwnedWorld(saves);
}

function notedWorld(saves: Saves, id: string): Found | null {
  const data = saves.readWorld(id);
  if (!data) return null;
  return { entry: saves.listWorlds().find((w) => w && w.id === id) || { id }, data };
}

/**
 * Loads this page's world into the store, before the first render: the one the note names, else as a plain visit, else none. A world whose last load never ran
 * is held for the title to offer, and so is one that throws: a page that never draws is worse than one that starts anew beside the broken save. What the load
 * has to say waits in `_bootNotices` until someone can say it.
 */
export function bootWorld({ store, session, saves }: { store: GameStore; session: Tab | null; saves: Saves }): { kind: 'world' | 'fresh' | 'none' | 'held'; id?: string | null } {
  const note = session ? takeBootNote(session) : null;
  // Before the choice, so that the world it loads is never one it deletes.
  saves.pruneEmptySlots?.(note && note.world);
  if (note && note.fresh) {
    store.getState().startNewWorld(note.world);
    return { kind: 'fresh', id: note.world };
  }
  if (note?.noRoom) store.setState({ titleNotice: 'menu.noRoom' });
  const noted = note && note.world ? notedWorld(saves, note.world) : null;
  const found = noted || latestOwnedWorld(saves);
  if (!found) return { kind: 'none' };
  const { entry, data } = found;
  const name = entry.name || data.name || data.save_name || null;
  if (!noted && session && attemptedWorld(session) === entry.id) {
    store.setState({ bootHeld: { id: entry.id, name, reason: 'stopped' } });
    return { kind: 'held', id: entry.id };
  }
  const notices: Parameters<AddNotification>[] = [];
  const channel = store.getState().addNotification;
  store.setState({ addNotification: (...args) => { notices.push(args); } });
  let failed = null;
  try {
    store.getState().loadWorldData({ ...data, id: entry.id });
  } catch (err) {
    failed = err;
  } finally {
    store.setState({ addNotification: channel });
  }
  if (failed) {
    // Nothing of it stays: with its slot kept, the autosave would write the new world over the broken one.
    console.error(`worldBoot: the save ${entry.id} did not load; this page starts a new world`, failed);
    forgetLoad(store);
    store.setState({ bootHeld: { id: entry.id, name, reason: 'unreadable' } });
    return { kind: 'none' };
  }
  store.setState({ _bootNotices: notices, _bootAttempt: entry.id });
  store.setState({
    continueWorld: {
      id: entry.id,
      name,
      level: store.getState().level,
      savedAt: entry.saved_at || data.saved_at || null,
    },
  });
  return { kind: 'world', id: entry.id };
}

/** The store as the page made it, after a load that threw, with what the device was measured to hold and the terrain worker, which is told of the page's own
 *  world again. */
export function forgetLoad(store: GameStore) {
  const { terrainWorker, qualityTier, qualityCeiling, renderDistancePin } = store.getState();
  store.setState({ ...store.getInitialState(), qualityTier, qualityCeiling, renderDistancePin, hearthLit: !readPrologueEligible() }, true);
  seedClimate(store.getState().worldSeed);
  settleLand(store.getState().ringAt, store.getState().cavesShut);
  if (!terrainWorker) return;
  store.setState({ _worldEditsPending: true });
  store.getState().setTerrainWorker(terrainWorker);
}

/** Saves the world in play, and whether it did. Nothing before Start: nobody has played what the title shows. */
export function saveWorldInPlay(getState: () => GameState): boolean {
  const st = getState();
  if (!st.gameStarted) return false;
  return st.saveActiveWorld(savePosition(st));
}

/** The note that brings this tab back to what it holds. A friend's world is not this tab's to load, and one the title holds back is held again by a plain
 *  visit. */
export function tabNote(state: GameState): BootNote {
  if (net.save) return {};
  if (state._sessionWorldId) return { world: state._sessionWorldId };
  return state.bootHeld && !state.gameStarted ? {} : { fresh: true };
}

/** The note a page leaves itself as it goes, so that a refresh goes on with its world, even a new one that a plain visit passes over. None where a switch has
 *  left its own, the tab deleted its world or has none in play, or the world never ran. */
export function leaveTabNote(state: GameState, session: Pick<Storage, 'getItem' | 'setItem'> | null) {
  const id = state._sessionWorldId;
  try {
    if (session && !net.save && !state._slotDeleted && (id || state.gameStarted) && session.getItem(BOOT_NOTE_KEY) === null
      && !(id && attemptedWorld(session) === id)) writeBootNote(session, { ...tabNote(state), left: true });
  } catch { /* storage refused: no note, and the next load is a plain visit */ }
}

/** Every change of world: save, note, reload. It is refused when the world in play did not save, for what was played would go with the page, or when the note
 *  was not taken, for the next page would be the same world: unless `orPlainVisit`, where staying is worse. `note` may be asked after the save, which gives a
 *  new world its slot. */
export function switchWorld(note: BootNote | ((state: GameState) => BootNote), { getState, storage, reload, orPlainVisit = false }: { getState: () => GameState; storage: Pick<Storage, 'setItem'> | null; reload: () => void; orPlainVisit?: boolean }): BootNote & { refused?: Line } {
  const saved = saveWorldInPlay(getState);
  const { gameStarted, _slotDeleted, slotConflict } = getState();
  if (!saved && gameStarted && !_slotDeleted && !orPlainVisit) return { refused: slotConflict ? 'save.otherTab' : 'save.failed' };
  const left = typeof note === 'function' ? note(getState()) : note;
  if (!(storage && writeBootNote(storage, left)) && !orPlainVisit) return { refused: 'save.switchRefused' };
  reload();
  return left;
}
