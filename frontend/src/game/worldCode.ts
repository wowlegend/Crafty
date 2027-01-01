// worldCode.ts: worlds as one piece of text, to carry from one browser's storage to another's with no account and no server:
// from Safari to the home screen icon, which iOS gives a storage of its own, from one address of the game to the other, from
// a phone to a computer. It fits behind the `#` of the game's own address, which no browser sends anywhere: whoever opens
// that link has the worlds (game/worldArrival.ts). Or it is kept as a file. The worlds it was made from are never touched. Each takes along the
// lands that its hero flew to (worldSaves.ts landsOf); not yet to a hero kept on the server, whose save may be no longer than a row there (packKept).
//
// `CRAFTY1.` and then the worlds as JSON, deflated, in base64url. A build that writes another shape writes another number.
import { saveFile, shareFile, sharesFile } from './keepFile.ts';
import type { WorldCopy, WorldEntry, WorldSave } from './worldSaves.ts';
import { deleteWorld, dropLand, dropWorldCopy, emptyPlaceholder, isLand, keepWorldCopy, landsOf, landText, listWorlds, mintWorldId, readLand, readWorld, untouched, worldCopy, worldText, writeLandText, writeWorld } from './worldSaves.ts';
import { SETTINGS_KEY } from './settingsPersist.ts';

const HEAD = 'CRAFTY1.';
/** More than any browser lets a page keep: a code that opens into more than this is not one of ours. */
const MOST = 60e6;
/** What a player has set and been taught, which a new home has not: never over an answer already given there. */
const HABITS = [SETTINGS_KEY, 'crafty.hero', 'crafty.look', 'crafty.hats', 'crafty.steps', 'crafty.dances', 'crafty-view', 'crafty-keys', 'crafty.friendCard', 'crafty_full_screen', 'crafty_onboarded', 'crafty_prologue_v1', 'crafty_controls_seen', 'crafty_controls_card_done', 'crafty_helm_taught', 'crafty_kite_told_glider', 'crafty_kite_told_hook', 'crafty_swim_told', 'crafty_cave_told', 'crafty_shop'];

/** The longest link every browser opens: Firefox stops at a megabyte. */
export const LINK_HOLDS = 1_000_000;
/** What is left free beside a world brought in, so that it can still be saved as it is played: characters, and a share of its own. */
const ROOM = 100_000, ROOM_SHARE = 0.25;

// Every world that was carried, in or out, as it was then (`id@saved_at`), and which world here it is. A link opened again, or this
// page's own, finds the world it once was, however far that has been played since.
const CARRIED_KEY = 'crafty_worlds_carried', CARRIED_MOST = 300;
const asIt = (id: string, at: string | undefined) => `${id}@${at ?? ''}`;
const carried = (): Record<string, string> => { try { const v: unknown = JSON.parse(kept(CARRIED_KEY) ?? '{}'); return isRecord(v) ? v as Record<string, string> : {}; } catch { return {}; } };
function remember(worlds: readonly (readonly [was: string, id: string])[]) {
  try { localStorage.setItem(CARRIED_KEY, JSON.stringify(Object.fromEntries([...Object.entries(carried()).filter(([was]) => !worlds.some(([w]) => w === was)), ...worlds].slice(-CARRIED_MOST)))); } catch { /* full: a link opened again may bring a copy */ }
}
/** Whether a world just written can go on being saved as it grows. */
export const roomBeside = (save: WorldSave) => roomFor(ROOM + JSON.stringify(save).length * ROOM_SHARE);
const roomFor = (n: number) => { try { localStorage.setItem('crafty_room', 'x'.repeat(n)); return true; } catch { return false; } finally { try { localStorage.removeItem('crafty_room'); } catch { /* blocked */ } } };

/** The lands that a world's hero flew to (worldSaves.ts landsOf), each by its name. A page from before they went along passes over them. */
type Lands = Record<string, unknown>;
/** More of them than there are laws (world/law.ts): what a link somebody made up may bring. */
const LANDS_MOST = 40, LAND_NAME = /^[a-z]{1,20}$/;
/** A world that travels. `stay`: its lands that the link was too short for, which are only where it came from, each with the length it has there. */
interface Packed { entry: WorldEntry; save: WorldSave; lands?: Lands; stay?: Record<string, number> }
/** `gone`: worlds deleted on some device, each with when it was last saved before that. Only a hero kept on the server says so (net/keptHero.ts).
 *  `copy`: one of the worlds as it was before friends came (net/beforeVisit.ts), when the game moves to another address. */
export interface Parcel { worlds: Packed[]; habits: Record<string, string>; gone?: Record<string, string>; /** Of a kept hero's worlds: what each was played on from, the last first. */ was?: Record<string, string[]>; /** And who its player is in the open worlds (net/openSelf.ts). */ self?: unknown; copy?: WorldCopy | null }

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const kept = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const through = (bytes: BlobPart, by: CompressionStream | DecompressionStream) => new Response(new Blob([bytes]).stream().pipeThrough(by));

function toText(bytes: Uint8Array) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

/** The game's address with `code` behind it: the worlds as a link. */
export const linkOf = (code: string, address = `${location.origin}/`) => `${address}#${code}`;

/** The worlds worth taking: what a plain visit would continue first, and none that nobody named or earned anything in. */
export const worldsWorthTaking = () => listWorlds().filter((w) => { const save = readWorld(w.id); return !!save && worthTaking(w, save); }).map((w) => w.id);
export const worthTaking = (w: WorldEntry, save: WorldSave) => !emptyPlaceholder(w, save);

const habitsHere = () => Object.fromEntries(HABITS.flatMap((key) => { const v = kept(key); return v === null ? [] : [[key, v]]; }));
const pack = async (json: string) => HEAD + toText(new Uint8Array(await through(json, new CompressionStream('deflate-raw')).arrayBuffer()));

/** The worlds `ids`, all of which read, as the server keeps them: with `more`, which are not here, those deleted, and what each was played on from.
 *  This runs while somebody plays, so no world is unpacked for it. */
export function packKept(ids: readonly string[], { more, ...rest }: Required<Pick<Parcel, 'gone' | 'was' | 'self'>> & { more: Parcel['worlds'] }): Promise<string> {
  const mine = listWorlds().filter((w) => ids.includes(w.id)).map((entry) => `{"entry":${JSON.stringify(entry)},"save":${worldText(entry.id) ?? 'null'}}`);
  return pack(`{"worlds":[${[...mine, ...more.map((w) => JSON.stringify(w))].join()}],${JSON.stringify({ habits: habitsHere(), ...rest }).slice(1)}`);
}

const landsHere = (id: string): Lands => Object.fromEntries(landsOf(id).map((name) => [name, readLand(id, name)] as const).filter(([, land]) => isLand(land)));

/** The worlds `ids` as a code, or null when none of them reads. `moving`: all else that is kept here too, and that alone where there is no world.
 *  Where the code would be longer than `most`, the worlds go without their lands, and the code says which those are: no world stays behind for its lands.
 *  `bare`: without them, and without a word of it, for they follow. */
export async function packWorlds(ids: readonly string[], moving = false, most = Infinity, bare = false): Promise<string | null> {
  const worlds = listWorlds().filter((w) => ids.includes(w.id)).flatMap((entry): Packed[] => { const save = readWorld(entry.id), lands = bare ? {} : landsHere(entry.id); return save ? [{ entry, save, ...(Object.keys(lands).length > 0 && { lands }) }] : []; });
  const habits = habitsHere(), copy = moving ? worldCopy() : null;
  if (!worlds.length && !(moving && Object.keys(habits).length)) return null;
  remember(worlds.map(({ entry, save }) => [asIt(entry.id, save.saved_at), entry.id]));
  const parcel: Parcel = { worlds, habits, ...(copy && ids.includes(copy.id) && { copy }) };
  const code = await pack(JSON.stringify(parcel));
  if (code.length <= most || !worlds.some((w) => w.lands)) return code;
  return pack(JSON.stringify({ ...parcel, worlds: worlds.map(({ lands, ...w }) => (lands ? { ...w, stay: Object.fromEntries(Object.entries(lands).map(([name, land]) => [name, JSON.stringify(land).length])) } : w)) }));
}

const line = (v: unknown, most: number) => (typeof v === 'string' ? v.slice(0, most) : undefined);

/** What a text carries, or null for one that is no code of ours, or a broken one. Anything may stand round the code: a
 *  message it was sent in, the line breaks a mail put into it. `alone`: also one that carries settings and no world. */
export async function openParcel(text: string, alone = false): Promise<Parcel | null> {
  const at = text.indexOf(HEAD), rest = at < 0 ? '' : text.slice(at + HEAD.length);
  // As it stands, and then with what follows it, where a mail broke it into lines: words after a whole one would spoil it.
  for (const run of [/^[\w-]+/, /^[\w\s-]+/]) {
    const parcel = await unfold(run.exec(rest)?.[0].replace(/\s+/g, '').replaceAll('-', '+').replaceAll('_', '/') ?? '');
    if (parcel && (parcel.worlds.length || alone || Object.keys(parcel.gone ?? {}).length)) return parcel;
  }
  return null;
}

async function unfold(code: string): Promise<Parcel | null> {
  try {
    const bytes = Uint8Array.from(atob(code), (c) => c.charCodeAt(0));
    let size = 0;
    const guard = new TransformStream<Uint8Array, Uint8Array>({ transform(chunk, out) { size += chunk.length; if (size > MOST) throw new Error('too much'); out.enqueue(chunk); } });
    const json: unknown = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).pipeThrough(guard)).json();
    if (!isRecord(json) || !Array.isArray(json.worlds)) return null;
    const worlds = json.worlds.flatMap((w: unknown) => {
      if (!isRecord(w) || !isRecord(w.entry) || !isRecord(w.save) || typeof w.entry.id !== 'string' || !/^[\w-]{1,80}$/.test(w.entry.id)) return [];
      const saved_at = line(w.save.saved_at, 40) ?? line(w.entry.saved_at, 40), name = line(w.entry.name, 80) ?? null, created_at = line(w.entry.created_at, 40) ?? saved_at;
      const named = (v: unknown) => (isRecord(v) ? Object.entries(v).filter(([land]) => LAND_NAME.test(land)).slice(0, LANDS_MOST) : []);
      const lands = named(w.lands).filter(([, land]) => isLand(land)), stay = named(w.stay).filter((e): e is [string, number] => typeof e[1] === 'number');
      return [{ entry: { id: w.entry.id, name, created_at, saved_at, is_owner: true }, save: { ...w.save, name, created_at, saved_at } as WorldSave, ...(lands.length > 0 && { lands: Object.fromEntries(lands) }), ...(stay.length > 0 && { stay: Object.fromEntries(stay) }) }];
    });
    const copy = isRecord(json.copy) && typeof json.copy.id === 'string' && typeof json.copy.at === 'string' ? json.copy as unknown as WorldCopy : null;
    return { worlds, copy, self: json.self, habits: isRecord(json.habits) ? json.habits as Record<string, string> : {}, gone: isRecord(json.gone) ? json.gone as Record<string, string> : {}, was: isRecord(json.was) ? Object.fromEntries(Object.entries(json.was).filter((e): e is [string, string[]] => Array.isArray(e[1]))) : {} };
  } catch { return null; }
}

/** What came of a code: the worlds that are here now for it, newest first, how many of them were here already with all they brought, and how many
 *  the browser had no room for. Null for a text that carries none. `short`: how many of their lands it had no room for; `stayed`: how many the link had no room for. */
export interface Landed { ids: string[]; had: number; full: number; short?: number; stayed?: number }
/** Whether each world that came is here with all its lands. */
export const landsAllHere = ({ short, stayed }: Landed) => !short && !stayed;

/** Nobody ever did anything in it, or it cannot be read. */
const isBare = (land: unknown) => !isLand(land) || untouched(land as WorldSave);
/** Put the lands that came with a world beside it, which is `id` here. A land that is here already stays, unless it is bare and the one that comes is not, or they all go `over`
 *  what is here. What has no room is left out, and what stood in its place stands. `beside`: what has to stay free, so that the worlds can still be saved as they grow. */
function landLands(id: string, lands: Lands, beside: number, over: boolean) {
  let came = 0, short = 0;
  for (const [name, land] of Object.entries(lands)) {
    const stood = landText(id, name), stands = readLand(id, name), text = JSON.stringify(land);
    if (stood === text || (!over && isLand(stands) && (!isBare(stands) || isBare(land)))) continue;
    if (writeLandText(id, name, text) && (text.length <= (stood?.length ?? 0) || roomFor(Math.max(beside, ROOM + text.length * ROOM_SHARE)))) { came++; continue; }
    if (stood === null) dropLand(id, name); else writeLandText(id, name, stood);
    short++;
  }
  return { came, short };
}

/**
 * Bring a code's worlds in beside the ones that are here, each with its lands. Nothing here is written over. One that was carried before is the
 * world it became, unless the player asks for it `asItWas` (a file kept, a link pasted): then, where that has been played since, it
 * comes in beside it as another. So does one that was the same when it left, where somebody did one thing in a land of it here and another there.
 * `again`: this text was opened here before and did not all fit. What landed then and is not on the list now was deleted here,
 * and stays so; and what comes in late stands behind what was played here since, for the first of the list is the one the title goes on with.
 * `moved`: from the address the game had before. What was set there holds here too where nothing was said yet, and a world that came from there
 * earlier, was played on there and not here since, goes on where it stands: each day at the old address would leave one more of it.
 */
export async function landWorlds(text: string, { asItWas = false, again = false, moved = false } = {}): Promise<Landed | null> {
  const parcel = await openParcel(text, moved);
  if (!parcel) return null;
  const fresh = listWorlds().length === 0, before = carried(), how = { atAnyCost: false, byAge: again };
  const landed: Landed = { ids: [], had: 0, full: 0 };
  // The last first: each one written goes to the head of the list, so the newest ends there. With room for some, those are
  // the ones to go: room is asked for from the newest.
  const got: { id: string; entry: WorldEntry; save: WorldSave }[] = [];
  const whose: { id: string; world: Packed; was: boolean; over: boolean }[] = [];
  for (const world of parcel.worlds) {
    const { entry, save, lands = {} } = world, became = before[asIt(entry.id, save.saved_at)];
    const sameLands = (id: string) => Object.entries(lands).every(([name, land]) => { const stands = readLand(id, name); return isBare(stands) || isBare(land) || landText(id, name) === JSON.stringify(land); });
    const isIt = (id: string | undefined) => { const w = id ? readWorld(id) : null; return !!w && ((w.saved_at === save.saved_at && sameLands(id!)) || (!asItWas && id === became)); };
    const it = [entry.id, became].find(isIt);
    if (it) {
      landed.had++;
      landed.ids.push(it);
      // One that nobody played since it came from the old address takes its lands as they are there: some had no room when it came.
      whose.push({ id: it, world, was: true, over: moved && savedAt(it) === save.saved_at && standsAsItCame(it, entry) });
      continue;
    }
    if (again && became && !listWorlds().some((w) => w.id === became)) continue;
    const { id: _, ...meta } = entry, stands = moved ? earlier(entry, save) : undefined;
    if (stands) {
      const was = readWorld(stands.id)!;
      if (writeWorld(stands.id, meta, { ...save, id: stands.id }, how) && roomBeside(save)) { landed.ids.push(stands.id); got.push({ id: stands.id, entry, save }); whose.push({ id: stands.id, world, was: false, over: true }); continue; }
      writeWorld(stands.id, stands, was, how);
      landed.full++;
      continue;
    }
    const id = listWorlds().some((w) => w.id === entry.id) || readWorld(entry.id) ? mintWorldId() : entry.id;
    if (!writeWorld(id, meta, { ...save, id }, how) || !roomBeside(save)) { deleteWorld(id); landed.full++; continue; }
    landed.ids.push(id);
    got.push({ id, entry, save });
    whose.push({ id, world, was: false, over: true });
  }
  for (const { id, entry: { id: _, ...meta }, save } of got.toReversed()) writeWorld(id, meta, { ...save, id }, how);
  remember(got.map(({ id, entry, save }) => [asIt(entry.id, save.saved_at), id]));
  if (moved) { try { localStorage.setItem(CAME_KEY, JSON.stringify({ ...came(), ...Object.fromEntries(got.map(({ id, entry, save }) => [id, { from: entry.id, at: save.saved_at }])) })); } catch { /* full: a later state comes in beside it */ } }
  if (moved || (fresh && got.length)) takeHabits(parcel);
  // The lands after all the worlds: no world is without room for another's land.
  const beside = ROOM + ROOM_SHARE * Math.max(0, ...landed.ids.map((id) => worldText(id)?.length ?? 0));
  for (const { id, world: { save, lands = {}, stay = {} }, was, over } of whose) {
    const { came, short } = landLands(id, lands, beside, over), playedOn = savedAt(id) !== save.saved_at;
    const stayed = Object.entries(stay).filter(([name, long]) => { const stands = landText(id, name)?.length; return stands === undefined || (!playedOn && stands !== long); }).length;
    if (was && came) landed.had--;
    if (short) landed.short = (landed.short ?? 0) + short;
    if (stayed) landed.stayed = (landed.stayed ?? 0) + stayed;
  }
  const copyOf = moved && parcel.copy && got.find((w) => w.entry.id === parcel.copy!.id);
  if (copyOf && (!worldCopy() || (worldCopy()!.id === copyOf.id && worldCopy()!.at < parcel.copy!.at)) && keepWorldCopy({ ...parcel.copy!, id: copyOf.id }) && !roomFor(ROOM)) dropWorldCopy();
  return landed;
}
/** What came from the address the game had, by the world it is here: from which world, saved when. */
const CAME_KEY = 'crafty_worlds_came';
type Came = Record<string, { from?: unknown; at?: unknown } | undefined>;
const came = (): Came => { try { const v: unknown = JSON.parse(kept(CAME_KEY) ?? '{}'); return isRecord(v) ? v as Came : {}; } catch { return {}; } };
/** Whether that world here came from this one there, and nobody has played it here since. */
const standsAsItCame = (id: string, entry: WorldEntry) => { const it = came()[id]; return it?.from === entry.id && savedAt(id) === it.at; };
const savedAt = (id: string) => readWorld(id)?.saved_at;
/** The world here that is an earlier state of this one: it came from the same world there, and stands as it came. */
const earlier = (entry: WorldEntry, save: WorldSave) => listWorlds().find((w) => String(came()[w.id]?.at) < (save.saved_at ?? '') && standsAsItCame(w.id, entry) && (w.name ?? null) === (entry.name ?? null));
/** What was set where the worlds came from, for a browser where nothing was. */
export function takeHabits(parcel: Parcel) {
  takeHats(parcel);
  for (const key of HABITS) {
    const v = parcel.habits[key];
    if (typeof v !== 'string' || v.length > 4000 || kept(key) !== null) continue;
    try { localStorage.setItem(key, v); } catch { /* full: the worlds matter more */ }
  }
}
/** A hat won there is theirs here too, beside those won here, and so is what comes up in their steps, and what they dance. */
export function takeHats({ habits }: Parcel) {
  for (const key of ['crafty.hats', 'crafty.steps', 'crafty.dances']) {
    const v = habits[key], had = kept(key) ?? '';
    if (typeof v !== 'string' || v.length > 400) continue;
    const all = [...new Set([...had.split(','), ...v.split(',')])].filter(Boolean).join(',');
    if (all !== had) try { localStorage.setItem(key, all); } catch { /* full: the worlds matter more */ }
  }
}

/** Whether `text` is on the clipboard now. Call it inside a press; a browser that has none, or gives it to nobody, answers false. */
export async function toClipboard(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

/** The code as a file, handed to the phone's share sheet where a finger is at work, or saved. Call it inside a press. */
export async function keepAsFile(code: string, byFinger: boolean): Promise<boolean> {
  const file = new File([code], 'crafty-worlds.txt', { type: 'text/plain' });
  if (byFinger && sharesFile(file)) return await shareFile(file) === 'shared';
  saveFile(file);
  return true;
}
