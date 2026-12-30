/**
 * worldSaves.js — thin localStorage layer for world-slot persistence (local-first).
 * Index at `crafty_world_saves` (array of {id,name,created_at,is_owner}); each world blob
 * at `crafty_world_save_<id>`; active world id at `crafty_active_world`. All ops guarded
 * (quota / parse / private-mode). No React/store imports.
 */
import type { Stored } from './saveSchema.ts';
import { UNPLAYED } from './startingBag.ts';

/** What the index says of a world beside its id. */
export interface WorldMeta { name?: string | null; created_at?: string; saved_at?: string; is_owner?: boolean; is_public?: unknown }
export interface WorldEntry extends WorldMeta { id: string }
/** A world's save as it lies in storage. */
export type WorldSave = Stored & Partial<WorldEntry>;

const INDEX_KEY = 'crafty_world_saves';
const BLOB_PREFIX = 'crafty_world_save_';
const ACTIVE_WORLD_KEY = 'crafty_active_world';
const COPY_KEY = 'crafty_world_before_visit';
const DELETED_KEY = 'crafty_worlds_deleted';

const safeGet = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const safeSet = (k: string, v: string) => { try { localStorage.setItem(k, v); return true; } catch { return false; } };
const safeRemove = (k: string) => { try { localStorage.removeItem(k); } catch { /* ignore */ } };

export function listWorlds(): WorldEntry[] {
  const raw = safeGet(INDEX_KEY);
  if (!raw) return [];
  try { const v = JSON.parse(raw); return Array.isArray(v) ? v : []; } catch { return []; }
}

function saveIndex(list: WorldEntry[]) { return safeSet(INDEX_KEY, JSON.stringify(list)); }

/**
 * Mint a world id that CANNOT collide with an existing one.
 *
 * B2a: the old inline `'local_' + Date.now()` was minted in two places. Two worlds created inside the
 * same millisecond get the same id — and "the same id" means "silently write on top of the other one",
 * which is the exact class of bug this whole slice exists to kill. Checked against the live index; the
 * suffix only grows on an actual collision, so the common id stays readable.
 */
export function mintWorldId(): string {
  const taken = new Set(listWorlds().map((w) => w.id));
  const base = 'local_' + Date.now();
  if (!taken.has(base) && !safeGet(BLOB_PREFIX + base)) return base;
  let n = 2;
  while (taken.has(`${base}_${n}`) || safeGet(BLOB_PREFIX + `${base}_${n}`)) n++;
  return `${base}_${n}`;
}

/** A world as it stands in the storage, for who only carries it on: a great one takes a while to unpack. */
export const worldText = (id: string) => safeGet(BLOB_PREFIX + id);

export function readWorld(id: string): WorldSave | null {
  const raw = worldText(id);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

/** The world written becomes the first of the index, which is the one the title goes on with; `byAge` puts it among the others by when it was last saved. */
export function writeWorld(id: string, meta: WorldMeta, saveData: WorldSave, { atAnyCost = true, byAge = false } = {}): boolean {
  // write the blob FIRST and confirm it landed; only then update the index — a quota failure must
  // not leave a dangling index entry pointing at a missing blob. Returns whether both landed: a refused
  // index orphans the blob, and the caller must know the save did not fully land.
  const blob = JSON.stringify({ id, ...meta, ...saveData });
  const others = listWorlds().filter((w) => w.id !== id), older = byAge ? others.findIndex((w) => (w.saved_at ?? '') <= (meta.saved_at ?? '')) : 0;
  const land = () => safeSet(BLOB_PREFIX + id, blob) && saveIndex(others.toSpliced(older < 0 ? others.length : older, 0, { id, ...meta }));
  if (deletedByHand(id)) saveDeleted(deleted().filter((d) => d !== id)); // it was brought back
  if (land()) return true;
  // A copy kept for later never costs the save of now.
  if (!atAnyCost || !worldCopy()) return false;
  dropWorldCopy();
  return land();
}

/** The one copy of a world kept beside the saves (net/beforeVisit.ts), or null. Keeping one replaces the last; one that does
 *  not fit is not kept. */
export type WorldCopy = Stored & { id: string; at: string };
export function worldCopy(): WorldCopy | null {
  try { return JSON.parse(safeGet(COPY_KEY) ?? 'null'); } catch { return null; }
}
export const dropWorldCopy = () => safeRemove(COPY_KEY);
export const keepWorldCopy = (copy: WorldCopy) => { dropWorldCopy(); return safeSet(COPY_KEY, JSON.stringify(copy)); };

/** The most worlds nobody named and nothing was earned in that a browser keeps (pruneEmptySlots). */
export const KEEP_EMPTY_SLOTS = 3;

/** A world an autosave minted and the player never named: the `Save_<time>` placeholder (saveSchema.js buildSaveData). The
 *  screens call it by ui/worldName.ts. */
export const unnamed = (w: { name?: string | null | undefined } | null | undefined) => !!w && typeof w.name === 'string' && w.name.startsWith('Save_');
const count = (v: unknown) => (Array.isArray(v) ? v.length : v && typeof v === 'object' ? Object.keys(v).length : 0);
/** More of anything in the bag than a new world gives. */
const gathered = (bag: Readonly<Record<string, number>> = {}) => Object.entries(bag).some(([item, n]) => n > (UNPLAYED[item] ?? 0));
// Nothing earned in it: level 1, no XP, no coins, no block edited, no chest, not won, no dragon slain, no quest claimed, no shrine
// reached (reaching one grants nothing, store reachShrine), and none of what comes with no XP: a catch, an opened crate, a thing
// picked up, a creature or the pup at heel, a mission begun, the ship sailed, something to travel with. A save with no
// progression slice is from before the slice, and what it holds cannot be read off it, so it is never empty.
function holdsNothing(data: WorldSave | null) {
  const p = data && data.progression;
  if (!p || typeof p !== 'object') return false;
  const g = data.game_state;
  return !((p.level ?? 0) > 1) && !((p.totalXP ?? 0) > 0) && !((p.coins ?? 0) > 0) && !count(data.world_data?.blocks) && !count(data.chests)
    && !g?.gameWon && !((g?.bossState?.tier ?? 0) > 0) && !count(data.questState?.completedQuestIds) && !count(g?.shrines?.reached)
    && !count(p.fishBook) && !(p.crates && p.crates.opened > 0) && !gathered(data.player_data?.inventory?.blocks) && !count(p.squad) && !p.pup
    && !count(g?.missions) && !g?.ship && !Object.values(p.travelGear ?? {}).some(Boolean);
}

/** A world nobody named and nothing was earned in: one a plain visit passes over for an earned one (game/worldBoot.js). */
export const emptyPlaceholder = (entry: WorldEntry, data: WorldSave): boolean => unnamed(entry) && holdsNothing(data);

/**
 * Delete the empty placeholder worlds beyond the `keep` newest (a placeholder name, nothing earned in it). `keepId`, the
 * world a page plays, is never deleted, and counts among those kept. Until lane L2 every visit minted one of these and
 * nothing deleted one; each costs storage, and at the quota every save stops. Returns the ids deleted.
 */
export function pruneEmptySlots(keepId: string | null = null, keep = KEEP_EMPTY_SLOTS): string[] {
  const gone: string[] = [];
  let kept = 0;
  for (const w of listWorlds()) {
    if (!unnamed(w) || !holdsNothing(readWorld(w.id))) continue;
    if (w.id === keepId || kept < keep) kept++;
    else gone.push(w.id);
  }
  // The index first, and the saves only once it has landed: a refused index write must not leave it naming saves that
  // are gone (a storage that refuses every write still removes).
  if (!gone.length || !saveIndex(listWorlds().filter((w) => !gone.includes(w.id)))) return [];
  for (const id of gone) safeRemove(BLOB_PREFIX + id);
  return gone;
}

/** Give world `id` the name `name`, in the index and in its save. Returns whether both landed. */
export function renameWorld(id: string, name: string): boolean {
  const list = listWorlds();
  const data = readWorld(id);
  if (!data || !list.some((w) => w.id === id)) return false;
  return safeSet(BLOB_PREFIX + id, JSON.stringify({ ...data, name })) && saveIndex(list.map((w) => (w.id === id ? { ...w, name } : w)));
}

export function deleteWorld(id: string) {
  saveIndex(listWorlds().filter((w) => w.id !== id));
  safeRemove(BLOB_PREFIX + id);
  if (worldCopy()?.id === id) dropWorldCopy();
  if (getActiveWorldId() === id) setActiveWorldId(null);
}

/** The worlds the player deleted themselves, the last few: another tab that plays one is told by this, and does not write it back. A world
 *  that is only gone from the list (pruned while it was empty, a storage that was cleared) is not among them, and its tab saves it again. */
const deleted = (): string[] => { try { const v = JSON.parse(safeGet(DELETED_KEY) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const saveDeleted = (ids: string[]) => safeSet(DELETED_KEY, JSON.stringify(ids.slice(0, 20)));
export const deletedByHand = (id: string) => deleted().includes(id);
/** The mark goes first, so that no tab finds the world gone and nothing to say why; and again where there was no room for it before. */
export function deleteWorldByHand(id: string) {
  const mark = () => saveDeleted([id, ...deleted().filter((d) => d !== id)]), marked = mark();
  deleteWorld(id);
  if (!marked) mark();
}

export function getActiveWorldId() { return safeGet(ACTIVE_WORLD_KEY); }
export function setActiveWorldId(id: string | null) { if (id) safeSet(ACTIVE_WORLD_KEY, id); else safeRemove(ACTIVE_WORLD_KEY); }
