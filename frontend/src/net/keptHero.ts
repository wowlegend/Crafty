// keptHero.ts: this browser's side of a hero kept on the server (cloud/keep.ts). Everybody plays without one. Who wants their worlds on
// another device too makes a passkey, which is the phone's or computer's own business, and from then on every world here goes there as it
// is saved, and what was played elsewhere comes in when the game opens. Nothing is ever asked about which of two is right: a world that
// was played on in both places since they last met is there twice (mergeWorlds).
import { create } from 'zustand';
import { deleteWorld, listWorlds, mintWorldId, readWorld, writeWorld, type WorldSave } from '../game/worldSaves.ts';
import { landWorlds, openParcel, packWorlds, worldsWorthTaking, type Parcel } from '../game/worldCode.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { Card } from './messages.ts';

const KEY = 'crafty_kept_hero';
/** The longest code the server takes (cloud/hero.ts LONGEST_SAVE). */
const LONGEST = 1_500_000;
/** Worlds go to the server this long after the last time, when something changed. */
const EVERY_MS = 90_000, LOOK_MS = 15_000;

/** What this browser knows of the kept hero: the server's last save it has, and each world as it was when the two last met. Its being there
 * says that somebody is signed in here; what proves it is a cookie no script can read. */
interface Met { rev: number; worlds: Record<string, string> }
const met = (): Met | null => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Met | null; return v && typeof v.rev === 'number' && typeof v.worlds === 'object' ? v : null; } catch { return null; } };
const meet = (m: Met | null) => { try { if (m) localStorage.setItem(KEY, JSON.stringify(m)); else localStorage.removeItem(KEY); } catch { /* full: at worst it is asked again */ } };

export type HeroProblem = 'offline' | 'cancelled' | 'unknown' | 'busy' | 'full' | 'big' | 'noPasskey';
interface KeptHero {
  /** null until the server was asked; 'none' where this site keeps none. */
  state: null | 'none' | 'out' | 'in';
  at: number;
  agent: boolean;
  keys: number;
  problem: HeroProblem | null;
}
export const useKeptHero = create<KeptHero>(() => ({ state: null, at: 0, agent: false, keys: 0, problem: null }));
const set = (p: Partial<KeptHero>) => useKeptHero.setState(p);

/* ---------- the server ---------- */

type Said = Record<string, unknown> & { status: number };
async function ask(op: string, args: object = {}, ms = 20_000): Promise<Said> {
  const res = await fetch('/api/hero', { method: 'POST', cache: 'no-store', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ op, ...args }), signal: AbortSignal.timeout(ms) });
  return { ...(await res.json().catch(() => ({})) as object), status: res.status };
}
const num = (v: unknown) => (typeof v === 'number' ? v : 0);
function heard(said: Said) {
  if (said.status !== 200) return;
  if (said.signedIn === false) { meet(null); set({ state: 'out', agent: false, keys: 0, at: 0 }); return; }
  if (said.signedIn) set({ state: 'in', at: num(said.at), agent: said.agent === true, keys: Array.isArray(said.keys) ? said.keys.length : 0 });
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
const must = (said: Said) => { if (said.status !== 200) throw new Refused(PROBLEMS[said.status] ?? 'offline'); heard(said); return said; };

/** Whether this site keeps heroes, and whether one is open here. */
export async function lookUp() {
  try {
    const said = await ask('about', {}, 8000);
    if (said.status === 404) { set({ state: 'none' }); return; }
    heard(said);
  } catch { if (met()) set({ state: 'in' }); }
}

/* ---------- the passkey ---------- */

interface Asked { ask: string; options: PublicKeyCredentialCreationOptionsJSON & PublicKeyCredentialRequestOptionsJSON }
export const hasPasskeys = () => typeof PublicKeyCredential === 'function' && typeof PublicKeyCredential.parseCreationOptionsFromJSON === 'function';
async function makePasskey(name: string, anew: boolean) {
  const { ask: q, options } = must(await ask('ask', { make: true, anew, name })) as unknown as Asked;
  const made = await navigator.credentials.create({ publicKey: PublicKeyCredential.parseCreationOptionsFromJSON(options) }) as PublicKeyCredential | null;
  if (!made) throw new Refused('cancelled');
  return must(await ask('make', { ask: q, answer: made.toJSON() }));
}
async function usePasskey(alone = false) {
  const { ask: q, options } = must(await ask('ask')) as unknown as Asked;
  const got = await navigator.credentials.get({ publicKey: PublicKeyCredential.parseRequestOptionsFromJSON(options) }) as PublicKeyCredential | null;
  if (!got) throw new Refused('cancelled');
  return must(await ask('open', { ask: q, answer: got.toJSON(), alone }));
}
/** `op`, and where the server wants to be sure who asks, the passkey first. */
async function surely(op: string, args: object = {}) {
  const said = await ask(op, args);
  if (said.status !== 403 || said.error !== 'prove') return must(said);
  await usePasskey();
  return must(await ask(op, args));
}

/* ---------- the worlds ---------- */

type Worlds = Parcel['worlds'];
/** What to do with each world the server has. `synced`: how each stood when the two last met; `busy`: the one being played, which is written over by nobody. */
export function mergeWorlds(theirs: Worlds, here: (id: string) => WorldSave | null, synced: Readonly<Record<string, string>>, busy: string | null) {
  const write: Worlds = [], copy: Worlds = [];
  for (const w of theirs) {
    const { id } = w.entry, at = w.save.saved_at ?? '', mine = here(id), known = synced[id];
    if (!mine) { if (known !== at) write.push(w); continue; } // the same as when they met, and gone here: it was deleted here
    if (mine.saved_at === at || known === at) continue; // the same, or played on here only
    (known !== undefined && mine.saved_at === known && id !== busy ? write : copy).push(w);
  }
  return { write, copy };
}

const stamps = (ids: readonly string[]) => Object.fromEntries(ids.map((id) => [id, readWorld(id)?.saved_at ?? '']));
const playing = () => { const s = useGameStore.getState(); return s.gameStarted ? s._sessionWorldId : null; };

/** Bring in what the server has that is not here. The worlds written, newest first. */
async function pull(): Promise<string[]> {
  const said = must(await ask('load')), save = said.save as { rev: number; at: number; body: string } | null, m = met() ?? { rev: 0, worlds: {} };
  if (!save) { meet({ ...m, rev: 0 }); return []; }
  const parcel = await openParcel(save.body), written: string[] = [], worlds = { ...m.worlds };
  if (parcel && !listWorlds().length) written.push(...(await landWorlds(save.body))?.ids ?? []); // a new browser: what was set comes along too
  else if (parcel) {
    const { write, copy } = mergeWorlds(parcel.worlds, readWorld, m.worlds, playing());
    const put = (w: Worlds[number], id: string) => { const { id: _, ...meta } = w.entry; if (writeWorld(id, meta, { ...w.save, id }, { atAnyCost: false, byAge: true })) written.push(id); else if (id !== w.entry.id) deleteWorld(id); };
    for (const w of write) put(w, w.entry.id);
    for (const w of copy) put(w, mintWorldId());
  }
  for (const w of parcel?.worlds ?? []) worlds[w.entry.id] = w.save.saved_at ?? '';
  meet({ rev: save.rev, worlds });
  set({ at: save.at });
  return written;
}

/** Send what is here, when it is not what the server has. */
async function push(): Promise<void> {
  for (let tries = 0; tries < 3; tries++) {
    const m = met(), ids = worldsWorthTaking();
    if (!m || !ids.length) return;
    const now = stamps(ids);
    if (m.rev > 0 && ids.every((id) => m.worlds[id] === now[id]) && Object.keys(m.worlds).every((id) => readWorld(id))) return; // nothing new, and none deleted
    let code = await packWorlds(ids), n = ids.length;
    while (code && code.length > LONGEST && n > 1) code = await packWorlds(ids.slice(0, n = Math.ceil(n / 2))); // the newest go
    if (!code) return;
    if (code.length > LONGEST) throw new Refused('big');
    const said = await ask('save', { from: m.rev, body: code }, 60_000);
    if (said.status === 409) { await pull(); continue; } // another device was quicker: its worlds come in, and then both go
    if (said.status === 401) { meet(null); set({ state: 'out' }); return; }
    if (said.status !== 200) throw new Refused(PROBLEMS[said.status] ?? 'offline');
    meet({ rev: num(said.rev), worlds: now });
    set({ state: 'in', at: num(said.at), problem: null });
    return;
  }
}
/** One tab at a time. */
const alone = <T>(what: () => Promise<T>): Promise<T> => (navigator.locks ? navigator.locks.request('crafty-kept-hero', what) as Promise<T> : what());

let since = 0, looking = false;
/** Keep the server up to date while somebody plays. */
function keepOn() {
  if (looking) return;
  looking = true;
  const go = (now = false) => {
    if (!met() || (!now && Date.now() - since < EVERY_MS)) return;
    since = Date.now();
    alone(push).catch((err) => { set({ problem: err instanceof Refused ? err.why : 'offline' }); });
  };
  setInterval(go, LOOK_MS);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') setTimeout(() => go(true), 50); }); // after the save that leaving makes
}

/** The game opens: what was played elsewhere comes in first. Waits no longer than somebody would. Answers the worlds that came. */
export async function arriveWithHero(): Promise<string[]> {
  const m = met();
  if (!m) return [];
  keepOn();
  since = Date.now() - EVERY_MS + LOOK_MS; // what was played here while the server was out of reach goes soon
  try {
    const said = await ask('about', {}, 2500);
    heard(said);
    return said.status === 200 && said.signedIn && num(said.rev) !== m.rev ? await alone(pull) : [];
  } catch { return []; }
}

/* ---------- what a player may do ---------- */

/** A new hero of its own, kept from now on. */
export const keepHere = (name: string) => trying(async () => { await makePasskey(name, true); meet({ rev: 0, worlds: {} }); keepOn(); await alone(push); return true; });
/** One that is kept already, by its passkey or by a code. Answers the worlds that came. */
export const openHere = (code?: string) => trying(async () => {
  if (code === undefined) await usePasskey(); else must(await ask('redeem', { code }));
  if (!met()) meet({ rev: 0, worlds: {} });
  keepOn();
  const came = await alone(pull);
  await alone(push);
  return came;
});
/** This device's own passkey, for who came in by a code. */
export const ownPasskey = (name: string) => trying(() => makePasskey(name, false));
export const deviceCode = () => trying(async () => String(must(await ask('code')).code));
export const writtenCode = () => trying(async () => String((await surely('written')).code));
export const agentKey = (card: Card) => trying(async () => { const { key } = await surely('agent', { make: true, card }); set({ agent: true }); return String(key); });
export const stopAgent = () => trying(async () => { await surely('agent', { make: false }); set({ agent: false }); return true; });
/** Every other device, passkey, code and agent is out. */
export const othersOut = () => trying(() => usePasskey(true));
export const signOut = () => trying(async () => { await alone(push).catch(() => {}); await ask('out'); meet(null); set({ state: 'out' }); return true; });
export const forgetHero = () => trying(async () => { await surely('forget'); meet(null); set({ state: 'out' }); return true; });
