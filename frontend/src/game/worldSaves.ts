// worldSaves.ts: the saved worlds in this browser's storage: an index, and a blob for each. Every read and write can be refused, and says so.
import type { WorldPart } from '../net/guestSave.ts';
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

/** A new world's id. Two made in the same millisecond must not share one: the second would be written over the first. */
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
  // The save before its entry: a full storage must not leave an entry that points at nothing.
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

/** A world the player never named (ui/worldName.ts says what it is called). */
export const unnamed = (w: { name?: string | null | undefined } | null | undefined) => !!w && typeof w.name === 'string' && w.name.startsWith('Save_');
const count = (v: unknown) => (Array.isArray(v) ? v.length : v && typeof v === 'object' ? Object.keys(v).length : 0);
/** More of anything in the bag than a new world gives. */
const gathered = (bag: Readonly<Record<string, number>> = {}) => Object.entries(bag).some(([item, n]) => n > (UNPLAYED[item] ?? 0));
/** Nothing was built, dug, put away or done in that world, or in that land of one. */
export function untouched({ world_data, chests, game_state: g }: WorldSave) {
  return !count(world_data?.blocks) && !count(chests) && !g?.gameWon && !((g?.bossState?.tier ?? 0) > 0) && !count(g?.shrines?.reached) && !count(g?.missions) && !g?.ship;
}
// Nothing earned in it. A save with no progression is from before there was any, and says nothing, so it is never empty.
function holdsNothing(data: WorldSave | null) {
  const p = data && data.progression;
  if (!p || typeof p !== 'object') return false;
  return untouched(data) && !((p.level ?? 0) > 1) && !((p.totalXP ?? 0) > 0) && !((p.coins ?? 0) > 0) && !count(data.questState?.completedQuestIds)
    && !count(p.fishBook) && !(p.crates && p.crates.opened > 0) && !gathered(data.player_data?.inventory?.blocks) && !count(p.squad) && !count(p.home) && !p.pup
    && !Object.values(p.travelGear ?? {}).some(Boolean);
}

/** One a plain visit passes over for a world that holds something. */
export const emptyPlaceholder = (entry: WorldEntry, data: WorldSave): boolean => unnamed(entry) && holdsNothing(data);

/** Deletes the empty worlds past the `keep` newest, never `keepId`: at the storage's limit every save stops. The ids deleted. */
export function pruneEmptySlots(keepId: string | null = null, keep = KEEP_EMPTY_SLOTS): string[] {
  const gone: string[] = [];
  let kept = 0;
  for (const w of listWorlds()) {
    if (!unnamed(w) || !holdsNothing(readWorld(w.id))) continue;
    if (w.id === keepId || kept < keep) kept++;
    else gone.push(w.id);
  }
  // The index first: refused, it must not be left naming saves that are gone.
  if (!gone.length || !saveIndex(listWorlds().filter((w) => !gone.includes(w.id)))) return [];
  for (const id of gone) safeRemove(BLOB_PREFIX + id);
  return gone;
}

/** The lands that the hero of a world flies to and comes home from (night/landVisit.ts): each by its name, beside the world it belongs to, in no list and gone with it; and taken
 *  along with it to another browser (worldCode.ts). */
const landKey = (id: string, name: string) => `crafty_land_${id}|${name}`;
export const landText = (id: string, name: string) => safeGet(landKey(id, name));
export const readLand = (id: string, name: string): unknown => { try { return JSON.parse(landText(id, name) ?? 'null'); } catch { return null; } };
export const writeLandText = (id: string, name: string, text: string) => safeSet(landKey(id, name), text);
export const writeLand = (id: string, name: string, part: unknown): boolean => writeLandText(id, name, JSON.stringify(part));
export const dropLand = (id: string, name: string) => safeRemove(landKey(id, name));
/** The lands of `from` become those of `to`, but for one it has of its own. */
export function moveLands(from: string, to: string) {
  for (const name of landsOf(from)) {
    const text = landText(from, name);
    if (text === null || landText(to, name) !== null) continue;
    const there = writeLandText(to, name, text);
    dropLand(from, name);
    if (!there && !writeLandText(to, name, text)) writeLandText(from, name, text); // a full store has the room once it is gone
  }
}
/** What a land needs to be played: anything else in it is checked as any save is, when it is loaded. */
export const isLand = (part: unknown): part is WorldPart => { const p = part as Partial<WorldPart> | null; return !!p && typeof p === 'object' && Array.isArray(p.world_data?.blocks) && Array.isArray(p.chests) && typeof p.game_state === 'object' && p.game_state !== null; };
export function landsOf(id: string): string[] {
  const first = landKey(id, '');
  try { return Object.keys(localStorage).filter((k) => k.startsWith(first)).map((k) => k.slice(first.length)); } catch { return []; }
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
  for (const name of landsOf(id)) dropLand(id, name);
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
