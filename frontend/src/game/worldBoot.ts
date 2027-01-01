// worldBoot.js — every world switch is a boot (DECISIONS 2026-10-30 items 200-203; deep audit lane L2).
//
// A world's state has owners the store cannot reset: hook state seeded at mount (the dragon fight, the quest log, the XP
// refs), hook refs (quest chests, shrines), the ECS (allies, mobs, orbs, loot) and the Rapier body. A load into a mounted
// game reached the store alone, and every other owner kept the world before it: the dragon chased a level-1 character
// into a new world, a resumed save lost its quest log, the old world's chests and orbs banked into the new one. So a
// switch saves the world in play, leaves a note in the tab and reloads, and the page loads the noted world into the store
// before React's first render (startGame.jsx): every owner then starts from that world.
//
// The store, the storage and the reload are handed in; the one module state it touches is the climate sampler's seed,
// which a failed load leaves set (world/climate.js seedClimate).
import { readPrologueEligible } from './prologueFlags.ts';
import { NewerSave } from './newerSave.ts';
import { savePosition } from './saveSchema.ts';
import { seedClimate } from '../world/climate.ts';
import { settleLand } from '../world/settleLand.ts';
import { net } from '../net/role.ts';
import type { Line } from '../i18n/i18n.ts';
import type { AddNotification, GameState, GameStore } from '../store/gameState.ts';
import type { WorldEntry, WorldSave } from './worldSaves.ts';

/** Where a tab is on its way to (writeBootNote); `left` when the page wrote it as it went (leaveTabNote), `noRoom` when others that
 *  came with that world did not fit, `noLand` when only lands of theirs did not, for the title to say; `law`: to a land of that world's own under a law (night/landVisit.ts); `on`: straight on into play,
 *  with no title before it. */
export interface BootNote { world?: string; fresh?: boolean; left?: boolean; noRoom?: boolean; noLand?: boolean; law?: string; on?: boolean }
type Tab = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
interface Saves {
  listWorlds(): WorldEntry[];
  readWorld(id: string): WorldSave | null;
  emptyPlaceholder?(entry: WorldEntry, data: WorldSave): boolean;
  pruneEmptySlots?(keepId?: string | null): string[];
}
type Found = { entry: WorldEntry; data: WorldSave };

/** The sessionStorage key of the note a world switch leaves for the reload. sessionStorage survives a reload of the tab
 *  and dies with it, which is exactly "the world this tab switches to" and nothing more. */
export const BOOT_NOTE_KEY = 'crafty.boot';

/**
 * Leave the note for the next load of this tab. `{ world: id }` loads that slot; `{ fresh: true }` starts a world that
 * owns no slot yet (its first save in play mints one); `{ fresh: true, world: id }` starts a new world in a slot already
 * written (the World Manager's Create). Returns whether the storage took it.
 */
export function writeBootNote(storage: Pick<Storage, 'setItem'>, note: BootNote): boolean {
  try {
    storage.setItem(BOOT_NOTE_KEY, JSON.stringify(note));
    return true;
  } catch {
    return false; // storage refused (private mode): the reload is a plain visit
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

/**
 * Take the note: read it and remove it, whether or not it resolves, so a second load of the tab is a plain visit.
 * Returns what readBootNote does.
 */
type Noted = { fresh?: true; world: string | null; noRoom?: true; noLand?: true; law?: string; on?: true } | null;
export function takeBootNote(storage: Pick<Storage, 'getItem' | 'removeItem'>): Noted {
  const note = readBootNote(storage);
  try { storage.removeItem(BOOT_NOTE_KEY); } catch { return null; }
  return note;
}

/** The note as it stands: `{ world }`, `{ fresh, world }` (world null when none) or null for no note, or one this build
 *  cannot read. */
export function readBootNote(storage: Pick<Storage, 'getItem'> | null): Noted {
  let note = null;
  try { note = JSON.parse(storage?.getItem(BOOT_NOTE_KEY) ?? 'null'); } catch { return null; }
  if (!note || typeof note !== 'object') return null;
  const world = typeof note.world === 'string' && note.world ? note.world : null;
  if (note.fresh === true) return { fresh: true, world };
  return world ? { world, ...(note.noRoom === true && { noRoom: true }), ...(note.noLand === true && { noLand: true }), ...(typeof note.law === 'string' && { law: note.law }), ...(note.on === true && { on: true }) } : null;
}

/**
 * The sessionStorage key of the boot's attempt at a world, `{ world: id }`: left as the scene is about to mount (attemptInSight),
 * and taken back once that world has run a frame (systems/BootSettle.jsx). One that stands is a page that never ran its world:
 * the player would not wait, the phone dropped the page, or the save breaks the world as it mounts. `times` in a row, and
 * `broke` where the page saw it break (startGame.tsx). A plain visit loads such a world once more, and holds one that broke, or
 * never ran twice (stopped): the crash screen's Reload would load it again, and again.
 */
export const BOOT_ATTEMPT_KEY = 'crafty.bootAttempt';
interface Attempt { world: string; times?: number; broke?: true }
type Notes = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function standing(session: Pick<Storage, 'getItem'>, id: string): Attempt | null {
  try {
    const v = JSON.parse(session.getItem(BOOT_ATTEMPT_KEY) || 'null');
    return v && v.world === id ? v : null;
  } catch {
    return null;
  }
}
const stopped = (session: Pick<Storage, 'getItem'>, id: string) => { const at = standing(session, id); return !!at && (!!at.broke || (at.times ?? 1) > 1); };
function leave(session: Pick<Storage, 'setItem'>, attempt: Attempt) {
  try { session.setItem(BOOT_ATTEMPT_KEY, JSON.stringify(attempt)); } catch { /* storage refused: no hold on the next visit */ }
}

/**
 * The world this page loaded (`id`, the store's `_bootAttempt`) is about to mount: leave its attempt. Not at the load, since
 * the title stands while the scene downloads (ui/lazyScene.js), and a refresh then is a player who would not wait, not a
 * world that broke.
 */
export function attemptBoot(session: Pick<Storage, 'getItem' | 'setItem'> | null, id: string | null) {
  if (!session || !id) return;
  const before = standing(session, id);
  leave(session, before ? { ...before, times: (before.times ?? 1) + 1 } : { world: id });
}

/** The world broke as it mounted: the crash screen stands in its place. */
export function bootBroke(session: Pick<Storage, 'getItem' | 'setItem'> | null, id: string | null) {
  const at = session && id ? standing(session, id) : null;
  if (at) leave(session!, { ...at, broke: true });
}

/** This page's own attempt, taken back alone: those of the pages before it stand. False where there is none to take back. */
function withdraw(session: Notes, id: string): boolean {
  const at = standing(session, id);
  if (!at || at.broke) return false;
  const { times = 1 } = at;
  if (times > 1) leave(session, { world: id, ...(times > 2 && { times: times - 1 }) });
  else settleBoot(session, id);
  return true;
}

/**
 * attemptBoot, for as long as the page is in sight. Behind another app it draws no frame, and a phone drops such a page without a
 * word: that says nothing of the world. A page on its way out (a refresh) is out of sight too, and keeps its attempt. Answers
 * what ends the watch.
 */
export function attemptInSight(session: Notes | null, id: string | null, doc: Document = document, win: Window = window): () => void {
  if (!session || !id) return () => {};
  let stands = false, going = false;
  const end = () => {
    doc.removeEventListener('visibilitychange', look);
    win.removeEventListener('pagehide', leaves);
    win.removeEventListener('pageshow', back);
  };
  const look = () => {
    const seen = doc.visibilityState !== 'hidden';
    if (going || seen === stands) return;
    stands = seen;
    if (seen) attemptBoot(session, id);
    else if (!withdraw(session, id)) end(); // it has run, or it broke
  };
  const leaves = () => { going = true; }, back = () => { going = false; look(); };
  doc.addEventListener('visibilitychange', look);
  win.addEventListener('pagehide', leaves);
  win.addEventListener('pageshow', back);
  look();
  return end;
}

/**
 * The world this page loaded has run: take back the attempt its boot left (`id`, the store's `_bootAttempt`), and no
 * other. A page that held a world left the attempt it found, so a refresh of its title holds that world again.
 */
export function settleBoot(session: Pick<Storage, 'getItem' | 'removeItem'> | null, id: string | null) {
  if (!session || !id) return;
  try {
    if (standing(session, id)) session.removeItem(BOOT_ATTEMPT_KEY);
  } catch { /* storage refused: the attempt stays, and a later plain visit may hold the world on the title */ }
}

/** An index entry of a world this player owns: the World Manager's own "My Worlds" rule. */
const ownedEntry = (w: WorldEntry) => !!w && typeof w.id === 'string' && (w.is_owner || w.id.startsWith('local_'));

/** A world made from a night that somebody sent (night/openNight.ts), till it was played on into the dusk after: from there it is the player's own as any other. */
const onLoan = (data: WorldSave) => !!data.game_state?.sentNight && !(Number(data.progression?.nightCount) > Number(String(data.game_state.sentNight).split('.')[3]));

/**
 * The world a plain visit continues: the first entry of the index whose save reads. writeWorld puts the world it wrote
 * first, so that is the most recently written world the player owns. A world nobody named and nothing was earned in
 * (saves.emptyPlaceholder) is passed over for an older one that holds something: until lane L2 every visit minted one,
 * so a player's newest world can be a fresh Start they abandoned before finding their own. With none earned or named,
 * the newest. A world where the night is held is found by its own line of the title (vigil/start.ts), and stands behind every story;
 * so does one made from a night that a friend sent, whose hero is no more than lent (onLoan): `lent` false leaves those out.
 */
export function latestOwnedWorld(saves: Pick<Saves, 'listWorlds' | 'readWorld' | 'emptyPlaceholder'>, lent = true): Found | null {
  let newest: Found | null = null, vigil: Found | null = null, sent: Found | null = null;
  for (const entry of saves.listWorlds()) {
    if (!ownedEntry(entry)) continue;
    const data = saves.readWorld(entry.id);
    if (!data) continue;
    if (saves.emptyPlaceholder?.(entry, data)) newest = newest || { entry, data };
    else if (data.game_state?.vigil) vigil = vigil || { entry, data };
    else if (onLoan(data)) sent = sent || (lent ? { entry, data } : null);
    else return { entry, data };
  }
  return vigil ?? sent ?? newest;
}

/**
 * The world a visit to a friend is played from: the one this tab's note names, whose hero its title showed, or the one a
 * plain visit continues. One nobody named and nothing was earned in is passed over, as there. The note stays, for a visit
 * that does not come about.
 */
export function visitorsWorld(saves: Saves, session: Pick<Storage, 'getItem'> | null): Found | null {
  const note = session ? readBootNote(session) : null;
  const noted = note?.world ? notedWorld(saves, note.world) : null;
  return noted && !onLoan(noted.data) && !saves.emptyPlaceholder?.(noted.entry, noted.data) ? noted : latestOwnedWorld(saves, false);
}

function notedWorld(saves: Saves, id: string): Found | null {
  const data = saves.readWorld(id);
  if (!data) return null;
  return { entry: saves.listWorlds().find((w) => w && w.id === id) || { id }, data };
}

/**
 * Load the world this page plays into the store, before the first render. A note decides; with none (or one naming a
 * world that is gone) the most recently written world the player owns; with none of those, the store's initial state.
 * The load claims its slot (loadWorldData sets `_sessionWorldId`), so the autosave writes back into it rather than
 * minting another. Its notices (a retired quest's reward, the Cut's respec) are held in `_bootNotices` until the quest
 * system publishes the channel. `continueWorld` tells the title what it is continuing. A save that throws on load leaves
 * the initial state, and `bootHeld` tells the title which world could not be opened: a page that never renders is worse
 * than a world that starts over beside the broken slot. So does one a newer game saved and this one would lose part of (game/newerSave.ts). A plain visit does not load a world that stopped as it started
 * (BOOT_ATTEMPT_KEY): the title says so and offers to open it anyway, which is a note, and a note loads its world.
 * The empty placeholder worlds past the few newest are deleted first (saves.pruneEmptySlots, when given).
 */
export function bootWorld({ store, session, saves }: { store: GameStore; session: Tab | null; saves: Saves }): { kind: 'world' | 'fresh' | 'none' | 'held'; id?: string | null; on?: true } {
  const note = session ? takeBootNote(session) : null;
  // Before the choice, so the world the page loads is never one it deletes (worldSaves.js pruneEmptySlots).
  saves.pruneEmptySlots?.(note && note.world);
  if (note && note.fresh) {
    store.getState().startNewWorld(note.world);
    return { kind: 'fresh', id: note.world };
  }
  if (note?.noRoom || note?.noLand) store.setState({ titleNotice: note.noRoom ? 'menu.noRoom' : 'menu.landsStay' });
  const noted = note && note.world ? notedWorld(saves, note.world) : null;
  const found = noted || latestOwnedWorld(saves);
  if (!found) return { kind: 'none' };
  const { entry, data } = found;
  const name = entry.name || data.name || data.save_name || null;
  if (!noted && session && stopped(session, entry.id)) {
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
    // Nothing of the failed load stays: its slot claim (the autosave would write the new world over the broken slot),
    // its notices and the climate's seed, which the load sets before its reducer runs.
    console.error(`worldBoot: the save ${entry.id} did not load; this page starts a new world`, failed);
    forgetLoad(store);
    store.setState({ bootHeld: { id: entry.id, name, reason: failed instanceof NewerSave ? 'newer' : 'unreadable' } });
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
  return { kind: 'world', id: entry.id, ...(noted && note?.on && { on: true }) };
}

/**
 * The store as the page made it, after a load that threw. It keeps what the device was measured to hold (render/askDevice.ts asks
 * once a page), a first Hearth cold, and the terrain worker, which starts with the page and is handed over once, and sends the
 * worker back to the page's own world: the load may have sent it the other one's.
 */
export function forgetLoad(store: GameStore) {
  const { terrainWorker, qualityTier, qualityCeiling, renderDistancePin } = store.getState();
  store.setState({ ...store.getInitialState(), qualityTier, qualityCeiling, renderDistancePin, hearthLit: !readPrologueEligible() }, true);
  seedClimate(store.getState().worldSeed);
  settleLand(store.getState().ringAt, store.getState().cavesShut);
  if (!terrainWorker) return;
  store.setState({ _worldEditsPending: true });
  store.getState().setTerrainWorker(terrainWorker);
}

/**
 * Save the world in play to its slot, at once: App's autosave, and the first step of every switch. Nothing before Start:
 * the title shows a world nobody has played since it loaded, and a save there minted a slot for an empty world or moved
 * a world's last played. Returns whether it saved.
 */
export function saveWorldInPlay(getState: () => GameState): boolean {
  const st = getState();
  if (!st.gameStarted) return false;
  return st.saveActiveWorld(savePosition(st));
}

/** The note that brings this tab back to what it holds: its own slot, or a fresh world when it owns none yet. A friend's
 *  world is not this tab's to load, so a guest's names nothing, and the invite in the address asks for it again. Nor does a
 *  title that holds a world back: a plain visit holds it again, where a fresh one would never name it. */
export function tabNote(state: GameState): BootNote {
  if (net.save) return {};
  if (state._sessionWorldId) return { world: state._sessionWorldId };
  return state.bootHeld && !state.gameStarted ? {} : { fresh: true };
}

/**
 * The note a page leaves itself as it goes (App, at pagehide: a refresh, a close, a navigation away), so a refresh
 * continues the world the tab was playing, even a new one nothing was earned in yet, which a plain visit would pass over
 * (latestOwnedWorld; DECISIONS 2026-10-31 item 343). It is tabNote. None is left where the next load must be a plain
 * visit or another's note: a switch's note is already there (the switch decides where the reload goes), the tab deleted
 * its world (WorldManager.jsx), the tab has no world in play (it loaded none and was never started), or the world it
 * loaded stopped as it started (BOOT_ATTEMPT_KEY: the plain visit holds that world on the title rather than load it into the
 * same failure).
 */
export function leaveTabNote(state: GameState, session: Pick<Storage, 'getItem' | 'setItem'> | null) {
  const id = state._sessionWorldId;
  try {
    if (session && !net.save && !state._slotDeleted && (id || state.gameStarted) && session.getItem(BOOT_NOTE_KEY) === null
      && !(id && stopped(session, id))) writeBootNote(session, { ...tabNote(state), left: true });
  } catch { /* storage refused: no note, and the next load is a plain visit */ }
}

/**
 * Every world switch: save the world in play, leave the note, reload, in that order. The save is a synchronous
 * localStorage write, so it has landed before the note; the reload ends the page. A refused note reloads only when
 * `orPlainVisit` (the context-loss recovery and the conflict panel, where staying is worse than the world a plain visit
 * continues, latestOwnedWorld): otherwise the plain visit would land back on the world being left, so the switch is
 * not made. Nor is one from a world in play that did not save (a full storage): what was played since its last save would
 * go with the page. `note` may be a function of the state after the save (tabNote: the save mints the slot
 * of a world that owned none).
 */
export function switchWorld(note: BootNote | ((state: GameState) => BootNote), { getState, storage, reload, orPlainVisit = false }: { getState: () => GameState; storage: Pick<Storage, 'setItem'> | null; reload: () => void; orPlainVisit?: boolean }): BootNote & { refused?: Line } {
  const saved = saveWorldInPlay(getState);
  const { gameStarted, _slotDeleted, slotConflict } = getState();
  if (!saved && gameStarted && !_slotDeleted && !orPlainVisit) return { refused: slotConflict ? 'save.otherTab' : 'save.failed' };
  const left = typeof note === 'function' ? note(getState()) : note;
  if (!(storage && writeBootNote(storage, left)) && !orPlainVisit) return { refused: 'save.switchRefused' };
  reload();
  return left;
}
