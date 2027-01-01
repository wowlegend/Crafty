// keptHero.ts: this browser's side of a hero kept on the server (cloud/keep.ts). Everybody plays without one. Who wants their worlds on
// another device too makes a passkey, which is the phone's or computer's own business, and from then on every world here goes there as it
// is saved, and what was played elsewhere comes in when the game opens. Nothing is ever asked about which of two is right: a world that
// was played on in both places since they last met is there twice (meetWorlds).
import { create } from 'zustand';
import { deleteWorld, listWorlds, mintWorldId, moveLands, readWorld, renameWorld, worldText, writeWorld, type WorldEntry } from '../game/worldSaves.ts';
import { openParcel, packKept, roomBeside, takeHabits, takeHats, worthTaking, type Parcel } from '../game/worldCode.ts';
import { readHeroAgain } from '../game/heroes.ts';
import { readLookAgain, wearsPaid } from '../game/looks.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { Card } from './messages.ts';
import { KEPT, type OpenSelf, heroIs, heroIsOwn, heroLeaves, meetSelf, openSelf, readSelf } from './openSelf.ts';
import { net } from './role.ts';

const KEY = KEPT;
/** The longest code the server takes (cloud/hero.ts LONGEST_SAVE). */
const LONGEST = 1_500_000;
/** Worlds go to the server this long after the last time, when something changed. */
const EVERY_MS = 90_000, LOOK_MS = 15_000;
/** The game waits so long for worlds that were played elsewhere, and then opens with those that are here. */
const BOOT_MS = 6000;

/** What this browser knows of the kept hero, `hero` being a mark that tells it from another's. Its being there says that somebody is signed in
 * here; what proves it is a cookie no script can read. */
interface Met {
  hero: string;
  /** The server's last save it has. */
  rev: number;
  /** Each world as it was when the two last met. */
  worlds: Record<string, string>;
  /** On the server and not here, for want of room here; and here and not on the server, for want of room there. */
  away: Record<string, string>; left: Record<string, string>;
  /** Sent, and no answer heard yet: the last few times. */
  sent: Record<string, string[]>;
  /** What each world here was played on from: a mark of how it stood each time it went to the server or came from it, the last first. */
  line: Record<string, string[]>;
  /** Who its player was in the open worlds when it was last left here. */
  self?: OpenSelf | null;
  /** The same as the server's last save has it. */
  told?: string;
  /** Deleted on some device. */
  gone: Record<string, string>;
  /** Of a world that was played in two places at once: the other's, as it stands beside it here. */
  copies: Record<string, { id: string; at: string }>;
  /** What of the shop is this hero's, as it was last heard. */
  owns?: readonly string[];
  /** Opened here by a code, and with no passkey of this device's yet. */
  byCode?: boolean;
}
const nothingYet = (hero = ''): Met => ({ hero, rev: 0, worlds: {}, away: {}, left: {}, sent: {}, line: {}, gone: {}, copies: {} });
const met = (): Met | null => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Met | null; return v && typeof v.rev === 'number' ? { ...nothingYet(), ...v } : null; } catch { return null; } };
/** False when the browser has no room for even that. */
const meet = (m: Met | null) => {
  const keep = (v: Met) => { try { localStorage.setItem(KEY, JSON.stringify(v)); return true; } catch { return false; } };
  if (m) return keep(m) || keep({ ...m, line: {} });
  try { localStorage.removeItem(KEY); } catch { /* blocked: there is nothing */ }
  return true;
};

/** What was known of the heroes that were open here before: with it, one that is opened again is not met as if for the first time, which would
 * put all that was played meanwhile there twice. */
const BEFORE = 'crafty_kept_heroes', HEROES = 4;
const before = (): Record<string, Met> => { try { const v = JSON.parse(localStorage.getItem(BEFORE) ?? '{}') as Record<string, Met> | null; return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
function leave() {
  const m = met(), { [m?.hero ?? '']: _, ...others } = before();
  if (m?.hero) try { localStorage.setItem(BEFORE, JSON.stringify(Object.fromEntries([...Object.entries(others), [m.hero, { ...m, self: openSelf() }]].slice(-HEROES)))); } catch { /* full: worlds may come twice */ }
  meet(null);
  heroLeaves();
}
function enter(hero: string) {
  leave();
  const m = { ...nothingYet(hero), ...before()[hero] }, had = Object.keys(m.worlds).filter((id) => readWorld(id) !== null);
  heroIs(readSelf(m.self));
  // What was taken out of this browser while the hero was not open was not deleted by its player: it comes in again.
  return meet(had.length < Object.keys(m.worlds).length ? { ...m, rev: 0, worlds: Object.fromEntries(had.map((id) => [id, m.worlds[id]])) } : m);
}

/** What tells this hero from all others, and opens nothing: who keeps the site is known by it (cloud/env.ts KEEPER). */
export const heroMark = () => met()?.hero ?? '';

export type HeroProblem = 'offline' | 'cancelled' | 'unknown' | 'busy' | 'full' | 'big' | 'room' | 'other' | 'yet' | 'noPasskey';
interface KeptHero {
  /** null until the server was asked; 'none' where this site keeps none. */
  state: null | 'none' | 'out' | 'in';
  at: number;
  agent: boolean;
  byCode: boolean;
  problem: HeroProblem | null;
  /** Whether this site sells anything (shop/till.ts), what of it is this hero's, and whether a payment of theirs has yet to be asked after. */
  shop: boolean;
  owns: readonly string[];
  due: boolean;
  /** Some worlds are only on the server, for want of room 'here', or only here, for want of room 'there'. */
  short: 'here' | 'there' | null;
}
/** Whether a saved hero was ever open in this browser. */
export const hadHero = () => !!met();
export const useKeptHero = create<KeptHero>(() => ({ state: null, at: 0, agent: false, byCode: false, shop: false, owns: met()?.owns ?? [], due: false, problem: null, short: null }));
/** What is worn of what was paid for follows from whose it is, also of who is no longer open here. */
const dress = ({ owns }: KeptHero) => wearsPaid(owns.includes('founder'));
dress(useKeptHero.getState());
useKeptHero.subscribe(dress);
/** It was told: a page that opens later says nothing of it. */
export const problemTold = () => set({ problem: null });
const set = (p: Partial<KeptHero>) => useKeptHero.setState(p);

/* ---------- the server ---------- */

type Said = Record<string, unknown> & { status: number };
async function ask(op: string, args: object = {}, ms = 20_000, signal?: AbortSignal, door = ''): Promise<Said> {
  const res = await fetch(`/api/hero${door}`, { method: 'POST', cache: 'no-store', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ op, ...args }), signal: AbortSignal.any([AbortSignal.timeout(ms), ...(signal ? [signal] : [])]) });
  return { ...(await res.json().catch(() => ({})) as object), status: res.status };
}
const num = (v: unknown) => (typeof v === 'number' ? v : 0);
/** What was paid for is this hero's on every device, and on this one without a line too. */
export function ownsNow(owns: readonly string[], due = false) {
  const m = met();
  if (m) meet({ ...m, owns });
  set({ owns, due });
}
function heard(said: Said) {
  if (said.status !== 200) return;
  if (useKeptHero.getState().problem === 'offline') set({ problem: null });
  if (said.signedIn !== undefined) set({ shop: said.shop === true });
  if (said.signedIn === false) { leave(); set({ state: 'out', agent: false, byCode: false, at: 0, owns: [], due: false }); return; }
  if (!said.signedIn) return;
  if (met()?.hero !== said.mark && !enter(String(said.mark))) set({ problem: 'room' }); // another hero, or one this browser forgot
  keepOn();
  if (Array.isArray(said.owns)) ownsNow(said.owns.map(String), said.due === true);
  const m = met(), any = (v?: object) => Object.keys(v ?? {}).length > 0;
  set({ state: 'in', at: num(said.at), agent: said.agent === true, byCode: m?.byCode === true, short: any(m?.away) ? 'here' : any(m?.left) ? 'there' : null });
}
const PROBLEMS: Readonly<Record<number, HeroProblem>> = { 404: 'unknown', 410: 'cancelled', 429: 'busy', 413: 'big', 409: 'full' };
/** Do it, and say what stood in the way. */
async function trying<T>(what: () => Promise<T>): Promise<T | null> {
  set({ problem: null });
  try { return await what(); } catch (err) {
    const name = err instanceof Error ? err.name : '';
    set({ problem: err instanceof Refused ? err.why : name === 'NotAllowedError' || name === 'AbortError' ? 'cancelled' : name === 'NotSupportedError' || name === 'SecurityError' ? 'noPasskey' : 'offline' });
    if (!(err instanceof Refused)) console.warn('a kept hero', err);
    return null;
  }
}
class Refused extends Error { why: HeroProblem; constructor(why: HeroProblem) { super(why); this.why = why; } }
const refuse = (said: Said): never => { throw new Refused(said.error === 'other' ? 'other' : said.error === 'prove' ? 'yet' : PROBLEMS[said.status] ?? 'offline'); };
const must = (said: Said) => { if (said.status !== 200) refuse(said); heard(said); return said; };

/** Whether this site keeps heroes, and whether one is open here. Answers the worlds that came. */
export async function lookUp(): Promise<string[]> {
  try {
    const said = await ask('about', {}, 8000);
    if (said.status === 404) { set({ state: 'none' }); return []; }
    heard(said);
    return news(said) ? await alone(pull) : [];
  } catch (err) { if (met()) set({ state: 'in', ...(err instanceof Refused && { problem: err.why }) }); return []; }
}

/* ---------- the passkey ---------- */

interface Asked { ask: string; options: PublicKeyCredentialCreationOptionsJSON & PublicKeyCredentialRequestOptionsJSON }
export const hasPasskeys = () => typeof PublicKeyCredential === 'function' && typeof PublicKeyCredential.parseCreationOptionsFromJSON === 'function';
async function makePasskey(name: string, anew: boolean) {
  const { ask: q, options } = must(await ask('ask', { make: true, anew, name })) as unknown as Asked;
  const made = await navigator.credentials.create({ publicKey: PublicKeyCredential.parseCreationOptionsFromJSON(options) }) as PublicKeyCredential | null;
  if (!made) throw new Refused('cancelled');
  return ownNow(must(await ask('make', { ask: q, answer: made.toJSON() })));
}
/** This device has a passkey of its own from now on. */
const ownNow = (said: Said) => { const m = met(); if (m?.byCode) { meet({ ...m, byCode: false }); set({ byCode: false }); } return said; };
/** `same`: it has to be a passkey of the hero that is open here, for two children may have one each on one tablet. */
async function usePasskey({ out = false, same = false } = {}) {
  const { ask: q, options } = must(await ask('ask')) as unknown as Asked;
  const got = await navigator.credentials.get({ publicKey: PublicKeyCredential.parseRequestOptionsFromJSON(options) }) as PublicKeyCredential | null;
  if (!got) throw new Refused('cancelled');
  return ownNow(must(await ask('open', { ask: q, answer: got.toJSON(), alone: out, same })));
}
/** `op`, and where the server wants to be sure who asks, the passkey first. */
async function surely(op: string, args: object = {}) {
  const said = await ask(op, args);
  if (said.status !== 403 || said.error !== 'prove') return must(said);
  await usePasskey({ same: true });
  return must(await ask(op, args));
}

/** The till's door (shop/till.ts), which wants the same two things: who is signed in, and for what cannot be taken lightly, the passkey. */
export const askTill = (op: string, args: object = {}) => ask(op, args, 20_000, undefined, '?shop');
export const askTillSurely = async (op: string, args: object = {}) => { const said = await askTill(op, args); if (said.status !== 403 || said.error !== 'prove') return said; await usePasskey({ same: true }); return askTill(op, args); };

/* ---------- the worlds ---------- */

type Worlds = Parcel['worlds'];
/** A world as one text that changes when it does: when it was saved, and what it is called. */
const stamp = (w: { saved_at?: string; name?: string | null } | null) => (w ? `${(w.saved_at ?? '').slice(0, 40)}|${(w.name ?? '').slice(0, 80)}` : null);
/** The worlds that are here, and what a look into each said: a great one takes a while to read, and most have not changed since the last look. */
interface Look { of: string; long: number; at: string | null; worth: boolean }
const looks = new Map<string, Look>();
/** `sure`: also when a browser spoilt it meanwhile. One that does not read would spoil the whole save it is sent in. */
function look(w: WorldEntry, sure = false): Look {
  const was = looks.get(w.id), of = `${stamp(w)}`;
  if (was?.of === of && (!sure || was.long === (worldText(w.id)?.length ?? 0))) return was;
  const save = readWorld(w.id), now = { of, long: worldText(w.id)?.length ?? 0, at: stamp(save), worth: !!save && worthTaking(w, save) };
  looks.set(w.id, now);
  return now;
}
const here = (id: string) => { const w = listWorlds().find((e) => e.id === id); return w ? look(w).at : stamp(readWorld(id)); };
/** One that stands here and cannot be read was not deleted by anybody: the server's is the good one. */
const isDeleted = (id: string) => here(id) === null && worldText(id) === null && !listWorlds().some((w) => w.id === id);
const asIfAway = (m: Met) => { for (const id of Object.keys(m.worlds)) if (here(id) === null && !isDeleted(id)) { m.away[id] = m.worlds[id]; delete m.worlds[id]; } };
/** The world this page writes to: the one being played, or on a visit the player's own at home. */
const playing = () => { const s = useGameStore.getState(); return s.gameStarted ? s._sessionWorldId ?? net.home?.() ?? null : null; };

const time = (at: string) => at.slice(0, at.indexOf('|')), name = (at: string) => at.slice(at.indexOf('|') + 1);

/** What is to be done with each world the server has (`theirs`) and each that was deleted elsewhere, where `mine` says how one stands here and
 * `both` how it stood when the two last met. `busy`, the one being played, is written over by nobody.
 * `beside`: theirs goes into the copy that stands beside it; `behind`: mine does, for theirs is the later; `named`: only what it is called changed there. */
function meetWorlds(theirs: ReadonlyMap<string, string>, gone: Readonly<Record<string, string>>, mine: (id: string) => string | null, both: Readonly<Record<string, string>>, busy: string | null) {
  const same: string[] = [], write: string[] = [], beside: string[] = [], behind: string[] = [], named: string[] = [], drop: string[] = [];
  for (const [id, at] of theirs) {
    const my = mine(id), was = both[id];
    if (my === at) same.push(id);
    else if (was === at) continue; // only this side changed it, or deleted it
    else if (my === null || (id !== busy && was !== undefined && time(my) === time(was))) write.push(id); // at most its name is new here
    else if (was !== undefined && time(at) === time(was)) named.push(id);
    else if (id !== busy && was === undefined && time(my) < time(at)) behind.push(id);
    else beside.push(id);
  }
  // One that is not there and was not deleted either did not fit: it stays where it is.
  for (const id of Object.keys(gone)) {
    const my = mine(id), was = both[id];
    if (!theirs.has(id) && id !== busy && my !== null && (was === undefined ? time(my) <= time(gone[id]) : my === was)) drop.push(id);
  }
  return { same, write, beside, behind, named, drop };
}

/** Put a world of the server's here as `id`; false when there is no room, and then nothing changed. */
function put(w: Worlds[number], id: string): boolean {
  const { id: _, ...meta } = w.entry, isNew = readWorld(id) === null;
  if (writeWorld(id, meta, { ...w.save, id }, { atAnyCost: false, byAge: true }) && (!isNew || roomBeside(w.save))) return true;
  if (isNew) deleteWorld(id);
  return false;
}

/** Bring in what the server has that is not here. Answers the worlds that changed here. Once `signal` says so it writes nothing more. */
async function pull(signal?: AbortSignal): Promise<string[]> {
  const save = must(await ask('load', {}, 20_000, signal)).save as { rev: number; at: number; body: string } | null, parcel = save && await openParcel(save.body);
  signal?.throwIfAborted();
  const m = met(); // from here on in one go: no save of the game's comes between
  if (!m) return [];
  for (const w of listWorlds()) look(w, true);
  asIfAway(m);
  if (!save) { meet({ ...m, rev: 0, worlds: {}, away: {} }); return []; }
  if (!parcel) throw new Refused('offline');
  const theirs = new Map(parcel.worlds.map((w) => [w.entry.id, w])), at = (id: string) => stamp({ ...theirs.get(id)!.save, name: theirs.get(id)!.entry.name ?? null })!;
  const from = (id: string): readonly string[] => parcel.was?.[id] ?? [];
  for (const id of theirs.keys()) {
    // This browser's own, of which it was not told that it came, or what another device made of that.
    const own = [here(id), ...(m.sent[id] ?? [])].find((as) => as !== null && (as === at(id) || from(id).includes(markOf(as))));
    if (own) m.worlds[id] = own;
  }
  const { same, write, beside, behind, named, drop } = meetWorlds(new Map([...theirs.keys()].map((id) => [id, at(id)])), parcel.gone ?? {}, here, m.worlds, playing());
  // One of the server's others was made of what stands here: another device put it beside its own, and it need not be there twice.
  const hasElse = (id: string, as: string) => [...theirs.keys()].some((x) => x !== id && (at(x) === as || from(x).includes(markOf(as))));
  const isThere = (id: string) => id !== playing() && hasElse(id, here(id)!);
  for (const list of [beside, behind]) for (const id of list.splice(0)) (isThere(id) ? write : list).push(id);
  const isNew = !listWorlds().length, changed: string[] = [], away: Record<string, string> = {};
  const goesOn = (id: string, as = id) => { m.line[as] = lineOf(at(id), from(id)); };
  const wrote = (id: string) => { m.worlds[id] = at(id); goesOn(id); changed.push(id); };
  /** What did come in is known, and the rest is tried again: until all is in, nothing here is sent over it. */
  const noRoom = () => { meet(m); cameIn.push(...changed); throw new Refused('room'); };
  for (const id of same) { m.worlds[id] = at(id); goesOn(id); }
  for (const id of beside) { // played on in both places: theirs stands beside it, in the one copy that is kept of it
    const c = m.copies[id];
    if (c?.at !== at(id) && !hasElse(id, at(id))) {
      // The copy is written again only by what was played on from it, and where nobody wants what stands there: not changed here, on the server or by a deletion.
      const free = c && from(id).includes(markOf(c.at)) && here(c.id) === c.at && c.id !== playing() && !drop.includes(c.id) && (!theirs.has(c.id) || same.includes(c.id));
      const copy = free ? c.id : mintWorldId();
      if (!put(theirs.get(id)!, copy)) noRoom();
      m.copies[id] = { id: copy, at: at(id) };
      goesOn(id, copy);
      changed.push(copy);
    }
    m.worlds[id] = at(id);
  }
  for (const id of behind) {
    const save = readWorld(id)!, { saved_at, created_at } = save, copy = mintWorldId();
    if (!put({ entry: { id, name: save.name ?? null, saved_at, created_at, is_owner: true }, save }, copy)) noRoom();
    changed.push(copy);
    moveLands(id, copy); // what was built in them is this hero's
    if (!put(theirs.get(id)!, id)) { moveLands(copy, id); deleteWorld(copy); noRoom(); }
    wrote(id);
  }
  for (const id of named) {
    if (name(here(id)!) === name(m.worlds[id])) { renameWorld(id, name(at(id))); changed.push(id); }
    m.worlds[id] = at(id);
  }
  for (const id of write) {
    const my = here(id), was = m.worlds[id], mine = my !== null && was !== undefined && name(my) !== name(was) && name(at(id)) === name(was) ? name(my) : null;
    if (put(theirs.get(id)!, id)) {
      // Two devices that put the same world beside theirs each gave it a name of its own: the one the server has heard of stays.
      const twin = my === null && listWorlds().find((w) => w.id !== id && here(w.id) === at(id) && !theirs.has(w.id) && !(w.id in m.worlds) && w.id !== playing());
      if (twin) { moveLands(twin.id, id); deleteWorld(twin.id); changed.push(twin.id); }
      wrote(id);
      if (mine !== null) renameWorld(id, mine);
    }
    else if (here(id) === null) away[id] = at(id); // the server goes on keeping it, and it goes back there with the rest
    else noRoom();
  }
  // One that this browser knew to be deleted and that stands here all the same was brought back by its player, from a file or a link.
  for (const id of drop) if (m.gone[id] !== parcel.gone?.[id]) { deleteWorld(id); changed.push(id); }
  for (const id of Object.keys(m.worlds)) if (!theirs.has(id) && (here(id) !== null || parcel.gone?.[id] !== undefined)) delete m.worlds[id];
  for (const id of Object.keys(m.line)) if (here(id) === null) delete m.line[id];
  for (const id of Object.keys(m.copies)) if (here(m.copies[id].id) === null) delete m.copies[id];
  meetSelf(readSelf(parcel.self), m.told ?? 'null');
  m.told = JSON.stringify(parcel.self ?? null);
  takeHats(parcel);
  if (isNew && changed.length) { takeHabits(parcel); readHeroAgain(); readLookAgain(); }
  if (!meet({ ...m, rev: save.rev, away, gone: parcel.gone ?? {}, sent: {} })) noRoom();
  cameIn.push(...changed);
  set({ at: save.at, problem: null, short: Object.keys(away).length ? 'here' : null });
  return changed;
}

/** Ten letters for a stamp: a line of them is kept for each world, here and in every save. */
function markOf(at: string) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < at.length; i++) { a = Math.imul(a ^ at.charCodeAt(i), 2654435761); b = Math.imul(b ^ at.charCodeAt(i), 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
/** `at` and what it was played on from, as marks. Its end is what a device that was put away before it heard from the server is still known by, after so
 * many saves elsewhere: some hours of play. */
const lineOf = (at: string, before: readonly string[]) => [...new Set([markOf(at), ...before])].slice(0, 240);
/** Of the world as it stands here: what was sent and never answered is behind it too. */
const lineHere = (m: Met, id: string, at: string) => lineOf(at, [...(m.sent[id] ?? []).map(markOf), ...(m.line[id] ?? [])]);
/** The server had something for this page that did not come in time. */
let behindServer = false;
/** What pulls have changed here, for a page that has to open again although what came after went wrong. */
const cameIn: string[] = [];

/** Send what is here, when it is not what the server has. Answers the worlds that changed here on the way. */
async function push(): Promise<string[]> {
  const changed: string[] = [];
  for (let tries = 0; tries < 4; tries++) {
    const m = met(), ids = listWorlds().filter((w) => look(w, true).worth).map((w) => w.id);
    if (!m) return changed;
    asIfAway(m);
    const gone = { ...m.gone }, self = JSON.stringify(openSelf() ?? (JSON.parse(m.told ?? 'null') as unknown));
    for (const id of Object.keys(m.worlds)) if (here(id) === null) gone[id] = m.worlds[id];
    const known = (id: string) => (m.left[id] ?? m.worlds[id]) === here(id);
    if ((m.rev > 0 || !ids.length) && ids.every(known) && Object.keys(gone).every((id) => id in m.gone) && (m.told ?? 'null') === self) return changed;
    let more: Worlds = [], held: Record<string, string[]> = {};
    if (Object.keys(m.away).length) {
      const save = must(await ask('load')).save as { rev: number; body: string } | null, parcel = save && await openParcel(save.body);
      if (save?.rev !== m.rev) { changed.push(...await pull()); continue; }
      if (!parcel) throw new Refused('offline');
      more = parcel.worlds.filter((w) => w.entry.id in m.away);
      held = Object.fromEntries(more.map(({ entry: { id } }) => [id, parcel.was?.[id] ?? []]));
    }
    // The newest go, as many as fit.
    let n = ids.length, now: Record<string, string>, code: string;
    for (;;) {
      now = Object.fromEntries(ids.slice(0, n).map((id) => [id, here(id) ?? '']));
      const line = Object.fromEntries(Object.entries(now).map(([id, as]) => [id, lineHere(m, id, as)]));
      code = await packKept(ids.slice(0, n), { more, gone: Object.fromEntries(Object.entries(gone).filter(([id]) => !(id in now)).slice(-200)), was: { ...held, ...line }, self: JSON.parse(self) as unknown });
      if (code.length <= LONGEST) break;
      if (n === 1) throw new Refused('big');
      n = Math.max(1, Math.min(n - 1, Math.floor(n * LONGEST / code.length)));
    }
    // Should the answer be lost. With no room for this note nothing goes, or each round would send the same and never learn that it came.
    const sent = { ...m.sent, ...Object.fromEntries(Object.entries(now).map(([id, as]) => [id, [as, ...(m.sent[id] ?? []).filter((x) => x !== as)].slice(0, 4)])) };
    if (!meet({ ...m, sent })) throw new Refused('room');
    const said = await ask('save', { from: m.rev, body: code, mark: m.hero }, 60_000);
    if (said.status === 409 && said.error !== 'other') { changed.push(...await pull()); continue; } // another device was quicker: its worlds come in, and then both go
    if (said.status === 401) { leave(); set({ state: 'out', owns: [] }); return changed; }
    if (said.status !== 200) refuse(said);
    const left = Object.fromEntries(ids.slice(n).map((id) => [id, here(id) ?? '']));
    meet({ ...m, told: self, byCode: met()?.byCode === true, rev: num(said.rev), worlds: now, left, sent: {}, line: Object.fromEntries(ids.map((id) => [id, id in now ? lineHere(m, id, now[id]) : m.line[id] ?? []])), gone: Object.fromEntries(Object.entries(gone).filter(([id]) => !(id in now)).slice(-200)) });
    set({ state: 'in', at: num(said.at), problem: null, short: n < ids.length ? 'there' : more.length ? 'here' : null });
    return changed;
  }
  return changed;
}
/** One tab at a time. */
const alone = <T>(what: () => Promise<T>, signal?: AbortSignal): Promise<T> => (navigator.locks ? navigator.locks.request('crafty-kept-hero', signal ? { signal } : {}, () => what()) as Promise<T> : what());

/** @internal what goes on by itself every while, at once. */
export const syncNow = () => alone(async () => {
  const late = behindServer && !useGameStore.getState().gameStarted;
  if (late) behindServer = false;
  try { return [...(late ? await pull() : []), ...await push()]; } catch (err) { behindServer ||= late && !(err instanceof Refused); throw err; }
});

let since = 0, looking = false;
/** The title holds a world as it was read when the page opened: when that one changed underneath it, the page opens again. */
const again = (ids: readonly string[]) => { const s = useGameStore.getState(); if (!s.gameStarted && s._sessionWorldId && ids.includes(s._sessionWorldId)) location.reload(); };
const quietly = (what: Promise<string[]>) => { cameIn.length = 0; what.then(again, (err) => { again(cameIn); set({ problem: err instanceof Refused ? err.why : 'offline' }); }); };
/** Keep the server up to date while somebody plays, and a page that was left at its title up to date with the server. */
function keepOn() {
  if (looking) return;
  looking = true;
  const go = (now = false) => {
    if (!met() || (!now && Date.now() - since < EVERY_MS)) return;
    since = Date.now();
    quietly(syncNow());
  };
  setInterval(go, LOOK_MS);
  let hidden = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { hidden = Date.now(); setTimeout(() => go(true), 50); return; } // after the save that leaving makes
    if (met() && Date.now() - hidden > LOOK_MS && !useGameStore.getState().gameStarted) quietly(ask('about', {}, 8000).then((said) => { heard(said); return news(said) ? alone(pull) : []; }));
  });
}
/** Whether the server has something that this browser has not. */
const news = (said: Said) => { const m = met(); return said.status === 200 && said.signedIn === true && !!m && (num(said.rev) !== m.rev || Object.keys(m.away).length > 0); };

/** The game opens: what was played elsewhere comes in first. Waits no longer than somebody would, and writes nothing once it is `late`. Answers the worlds that came. */
export async function arriveWithHero(late?: AbortSignal): Promise<string[]> {
  keepOn();
  since = Date.now() - EVERY_MS + LOOK_MS; // what was played here while the server was out of reach goes soon
  try {
    const said = await ask('about', {}, 2500), signal = AbortSignal.any([AbortSignal.timeout(BOOT_MS), ...(late ? [late] : [])]);
    heard(said);
    return news(said) ? await alone(() => pull(signal), signal) : [];
  } catch (err) { behindServer = !!met(); if (err instanceof Refused) set({ problem: err.why }); return []; }
}

/* ---------- what a player may do ---------- */

/** A new hero of its own, kept from now on. */
export const keepHere = (name: string) => trying(async () => {
  if (!meet(nothingYet())) throw new Refused('room'); // before the passkey is made: nothing would follow it
  try { await makePasskey(name, true); const m = met(); heroIsOwn(Object.values(before()).filter((b) => b.hero !== m?.hero).map((b) => b.self)); } catch (err) { meet(null); throw err; }
  await alone(push);
  return true;
});
/** One that is kept already, by its passkey or by a code. Answers the worlds that came. */
export const openHere = (code?: string) => trying(async () => {
  if (code === undefined) await usePasskey();
  else {
    must(await ask('redeem', { code }));
    const m = met(); // the page may open anew before anybody has said yes to a passkey
    if (m) { meet({ ...m, byCode: true }); set({ byCode: true }); }
  }
  const came = await alone(pull);
  return [...came, ...await alone(push)];
});
/** This device's own passkey, for who came in by a code. */
export const ownPasskey = (name: string) => trying(() => makePasskey(name, false));
export const deviceCode = () => trying(async () => String(must(await ask('code')).code));
export const writtenCode = () => trying(async () => String((await surely('written')).code));
export const agentKey = (card: Card) => trying(async () => { const { key } = await surely('agent', { make: true, card }); set({ agent: true }); return String(key); });
export const stopAgent = () => trying(async () => { await surely('agent', { make: false }); set({ agent: false }); return true; });
/** Every other device, passkey, code and agent is out. */
export const othersOut = () => trying(() => usePasskey({ out: true, same: true }));
export const signOut = () => trying(async () => { await alone(push).catch(() => {}); await ask('out'); leave(); set({ state: 'out', owns: [] }); return true; });
export const forgetHero = () => trying(async () => { await surely('forget'); meet(null); heroLeaves(true); set({ state: 'out', owns: [] }); return true; });
/** The saves from before the last one that the server still has, newest first. */
export const olderSaves = () => trying(async () => (must(await ask('about')).older as { slot: string; at: number }[]));
/** Bring one of them back: each world of it that is not here as it was then comes in beside the others. */
export const bringOlder = (slot: string) => trying(async () => {
  const save = must(await ask('load', { slot })).save as { body: string } | null, parcel = save && await openParcel(save.body);
  if (!parcel) throw new Refused('offline');
  const all = new Set(listWorlds().map((w) => here(w.id))), came: string[] = [];
  for (const w of parcel.worlds) {
    if (all.has(stamp({ ...w.save, name: w.entry.name ?? null }))) continue;
    const m = met(), was = w.entry.id, id = readWorld(was) || (m && (was in m.gone || was in m.worlds)) ? mintWorldId() : was; // one deleted since stays deleted
    if (!put(w, id)) throw new Refused('room');
    came.push(id);
  }
  return came;
});
