// worldSync.js — the one world every friend stands in: its blocks, its chests, its clock and what net/shared.js names.
//
// The host's copy is the world. A change made there is sent to everyone; a change a friend makes shows on their own
// screen at once, goes to the host, and comes back to everyone in the order the host took it, so two hands on one block
// end the same on every screen. The game's own verbs know nothing of this: it watches the store for what they wrote.
import { useGameStore } from '../store/useGameStore.jsx';
import { BLOCK_ID, idForBlock } from '../world/blockIds.js';
import { fillOwed, friendsWord } from '../world/cellEdits.ts';
import { CHUNK_HEIGHT } from '../world/chunkLayout.js';
import { forgetHand, handNow, undo, type TakeId } from '../world/handPay.ts';
import { isCommon, isWhole } from '../world/common.ts';
import { notifyDenied } from '../store/denyToast.ts';
import { GameMethods } from '../GameMethods.ts';
import { EVENTS, emit, on } from '../game/eventBus.ts';
import type { Events } from '../game/eventBus.ts';
import { crossedHalfCycle } from '../game/dayNight.ts';
import { MOST_LOADS } from '../game/vigil.ts';
import { chestHasItems } from '../game/chestState.js';
import { isDark } from '../game/dark.ts';
import { isItemName } from '../data/items.js';
import { STRINGS } from '../i18n/strings.js';
import { NOTICE_KINDS, type Chest, type Counts, type GameState, type Siege } from '../store/gameState.ts';
import type { BagKey } from '../data/items.ts';
import type { Triple } from '../types/place.ts';
import { cellKeyParts } from '../utils/cellKey.ts';
import { NO_WAIT, type LightsWaiting } from '../world/lanternIndex.ts';
import { allowance } from './allowance.ts';
import { isDuel } from './duel.ts';
import { isCount, readChest } from './guestSave.ts';
import { dispatch, isInt, isNumber, isObject, isPlace } from './messages.ts';
import type { CellEntry, Handlers, Message, Messages, PlayerId, SharedState } from './messages.ts';
import type { Player } from './players.ts';
import { mayAgain } from './gentle.ts';
import { act, net } from './role.ts';
import { hushShutIn, pickRefused } from './shutIn.ts';
import { SHARED_STATE, SHARED_MOMENTS } from './shared.ts';

/** How far from a friend a block they change may be: the build ray's 8 m, the widest footprint, and the way they have run
 *  since. */
const REACH_M = 32;
const MAX_CELLS = 600; // a message's, and what one friend may change in a second
/** What a word on a chest counts as, of those cells, in a world open to strangers: every page there writes it down. */
const STOW_COST = 30;
/** What others change is written and told at most this often, ms: each writing copies the record, ten milliseconds of a world full of
 *  houses, and a page may say every cell in a word of its own. The first after a rest goes at once. */
const GATHER_MS = 100;
/** In a world open to strangers a cell is told of no oftener than this, ms: what comes and goes faster is a flash. Who put it there is answered at
 *  once, and takes it back when they like. */
const SEEN_MS = 1000;
/** However many put lanterns up and take them away, and wherever they stand, those of others light up and go out on a page this often, ms, all of
 *  them at once. The block itself is there or gone at once, for a hand to build on or to take: only its light waits (store/ground.ts lanternsWait). */
const RELIT_MS = 1000;
/** More of the world's clock at once than a line that was slow brings, in its own units. */
const LEAP = 20;
/** Who took what is kept longer than any line holds a friend's word back (net/link.ts BUSY_MS, net/relay.ts BROKEN_MS), and never of more cells. */
const TAKEN_MS = 90_000, MOST_TAKEN = 20_000;
const MAX_CARRIES = 8;
/** A chest's cell holds wood (world/blockIds.ts). */
const CHEST = idForBlock('chest');
const BLOCKS = new Set([0, ...Object.values(BLOCK_ID)]);

const cellOf = (key: unknown) => {
  const c = cellKeyParts(key);
  return c && c[1] < CHUNK_HEIGHT ? { x: c[0], y: c[1], z: c[2] } : null;
};

/** Whether `v` could be the store's value for `key`: the kind its first value is, or an object where that is null, whose parts
 *  the game reads without looking are here. */
const SHAPES: { [K in keyof SharedState]?: (v: Record<string, unknown>) => boolean } = {
  siege: (v) => isInt(v.night) && Array.isArray(v.bearings) && Array.isArray(v.halfAngles) && Array.isArray(v.members),
  shrineHold: (v) => typeof v.key === 'string' && isNumber(v.x) && isNumber(v.z) && isNumber(v.startedAt) && isInt(v.wave) && isInt(v.left),
  dawnRush: (v) => isInt(v.night) && isNumber(v.startedAt),
  keeper: (v) => Array.isArray(v.name) && v.name.length === 2 && v.name.every((n) => isInt(n)),
  lords: (v) => Array.isArray(v.marks) && v.marks.length < 100,
  vigil: (v) => isInt(v.held) && isInt(v.step) && Array.isArray(v.loads) && v.loads.length <= MOST_LOADS && v.loads.every((o) => isObject(o) && isInt(o.id) && isNumber(o.x) && isNumber(o.y) && isNumber(o.z)),
  carries: (v) => Object.keys(v).length <= MAX_CARRIES && Object.values(v).every((x) => isInt(x)),
  dark: isDark,
  duel: isDuel,
};
function fits(key: keyof SharedState, v: unknown, first: unknown) {
  if (first === null) return v === null || (isObject(v) && (SHAPES[key]?.(v) ?? true));
  if (isObject(first) && SHAPES[key]) return isObject(v) && SHAPES[key](v);
  if (Array.isArray(first)) return Array.isArray(v) && v.length < 2000 && v.every((x) => typeof x === 'string' && x.length < 40);
  return typeof v === typeof first && (typeof v !== 'number' || Number.isFinite(v));
}

/** A siege as friends are told it. Who of it stood up where, and who has fallen, is for its director and a save, and longer at every monster of
 *  the night: friends have the lists empty, which an older page looks for. */
const siegeTold = (siege: Siege | null) => siege && { ...siege, members: [], felled: [] };
const forFriends = <T extends Partial<SharedState>>(v: T): T => (v.siege ? { ...v, siege: siegeTold(v.siege) } : v);

/** What each item of a chest changed by between two of its records, or null for nothing. */
function chestDelta(from: Chest, to: Chest) {
  const d: Counts = {};
  const a = from?.inventory ?? {}, b = to.inventory ?? {};
  for (const item of new Set([...Object.keys(a), ...Object.keys(b)] as BagKey[])) {
    const n = (b[item] || 0) - (a[item] || 0);
    if (n) d[item] = n;
  }
  return Object.keys(d).length ? d : null;
}

/** What a world with rules of its own (src/open/) lets a player do with their hands. */
export interface Hands {
  /** Whether `from` may make this cell that, where it is `was` now. */
  dig(from: PlayerId, key: string, block: number | null, was: number | undefined): boolean;
  /** Whether the chest at `key` is theirs to open. */
  open(from: PlayerId, key: string): boolean;
  /** These cells are as `from` made them. */
  dug(from: PlayerId, cells: readonly CellEntry[]): void;
}

interface Deps {
  host: boolean;
  send: (to: PlayerId, msg: Message) => void;
  /** The host's alone, for its reach check and its broadcasts. */
  friends: () => Pick<Player, 'id' | 'x' | 'y' | 'z'>[];
  /** Whether that player's line brings what was done in a break of it once it is whole again (net/relay.ts). */
  mends: (id: PlayerId) => boolean;
  /** A guest's own place, to go with what they do on such a line. */
  stands: () => { p?: Triple };
  hands?: Hands;
  /** The world is open to strangers. */
  open?: boolean;
  /** So many blocks that this player put there stand. */
  built?: ((n: number) => void) | undefined;
}
export function createWorldSync({ host, send, friends, mends, stands, hands, open = false, built }: Deps) {
  const store = useGameStore;
  let blocks = store.getState().worldBlocks;
  let chests = store.getState().chests;
  let applying = false;
  // A guest's own changes on their way to the host and back, by cell and by chest: until one returns, the host has not
  // yet ordered it, and what it sends about that cell came before. A chest's say what their bag gave for each item or,
  // below 0, took.
  const owedCells = new Map<string, { v: number | null; take?: TakeId }[]>();
  const owedChests = new Map<string, { at: number; d: Record<string, number> }[]>();
  const spent = new Map<PlayerId, ReturnType<typeof allowance>>();
  // The leader's: whose hand took a block out of a cell lately, by the cell and what the record had there, for a friend's word that they struck that
  // very block may still be on its way, and each page has paid its own player by then; and by whose besides, what they set there and was not to be:
  // they may have struck it again, or put it down as a chest, before they were told.
  const taken = new Map<string, { at: number; by: PlayerId }>();
  const block = (k: string, v: number | null | undefined) => `${k} ${v}`, unset = (k: string, v: number | null | undefined, of: PlayerId) => `${k} ${v} ${of}`;
  const shared = (s: GameState) => Object.fromEntries(SHARED_STATE.map((k) => [k, s[k]])) as unknown as SharedState;
  const first = shared(store.getInitialState());
  let last = shared(store.getState());
  let clock: number | null = null;

  const tell = (msg: Message, but: PlayerId | null = null) => { for (const f of friends()) if (f.id !== but) send(f.id, msg); };
  function note(what: string, by: PlayerId) {
    const at = performance.now();
    taken.delete(what);
    taken.set(what, { at, by });
    for (const [old, t] of taken) if (at - t.at > TAKEN_MS || taken.size > MOST_TAKEN) taken.delete(old); else break;
  }
  /** The host's answer on the first thing still asked of cell `k`: it stands as `v`, and is `gone` where that is as asked and yet not by this hand. */
  function heardOf(k: string, v: number | null, gone: boolean, back: TakeId[]) {
    const [asked, ...rest] = owedCells.get(k) ?? [];
    if (rest.length) owedCells.set(k, rest); else owedCells.delete(k);
    if (!asked) return false;
    if ((gone || asked.v !== v) && asked.take !== undefined) back.push(asked.take);
    return asked.v !== v && !rest.length;
  }

  /** Every way the store writes its blocks replaces the Map and leaves the old one as it was, so the two can be compared. */
  function changedCells(now: GameState['worldBlocks']) {
    const cells: CellEntry[] = [], was: (number | null)[] = [];
    for (const [k, v] of now) { const old = blocks.get(k); if (old !== v) { cells.push([k, v]); was.push(old ?? null); } }
    return { cells, was };
  }

  /** What others changed that is not written yet, the newest last, and what is not told yet: how it stands, and whose hand. A cell's last word
   *  is the only one kept, as it is the only one that would stand. */
  const waiting = new Map<string, number | null>(), news = new Map<string, { v: number | null; by: PlayerId }>();
  const toldAt = new Map<string, number>();
  let turnAt = -Infinity, relitAt = -Infinity, timer: ReturnType<typeof setTimeout> | null = null;
  /** The cell as it stands, written or not. */
  const standing = (k: string) => (waiting.has(k) ? waiting.get(k) : store.getState().worldBlocks.get(k)) ?? null;

  function soon() {
    if (timer !== null || !(waiting.size + news.size + store.getState().lanternsWait.size)) return;
    const now = performance.now(), ms = Math.ceil(turnAt + GATHER_MS - now); // a sliver of one is over before the clock has moved, and again
    if (ms > 0) { timer = setTimeout(() => { timer = null; soon(); }, ms); return; }
    turnAt = now;
    settle();
    tellNews(now);
    soon();
  }
  function tellNews(now: number) {
    for (const [k, at] of toldAt) if (now - at >= SEEN_MS) toldAt.delete(k); else break;
    const ready = [...news].filter(([k]) => !toldAt.has(k));
    for (const [k] of ready) { news.delete(k); if (hands) toldAt.set(k, now); }
    for (const f of ready.length ? friends() : []) {
      const c = ready.filter(([, { by }]) => by !== f.id).map(([k, { v }]): CellEntry => [k, v]);
      for (let i = 0; i < c.length; i += MAX_CELLS) send(f.id, { t: 'cells', c: c.slice(i, i + MAX_CELLS), b: 0 });
    }
  }

  function heard(s: GameState) {
    if (applying) return;
    if (s.worldBlocks !== blocks) {
      const change = changedCells(s.worldBlocks), hand = handNow(), beaten: TakeId[] = [], cells: CellEntry[] = [], was: (number | null)[] = [];
      blocks = s.worldBlocks;
      change.cells.forEach((cell, i) => {
        const [k, v] = cell, take = hand?.get(k);
        // A friend was at this cell first and it is not written yet: what they did stands, and this hand's is undone as a friend's would be.
        if (host && take !== undefined && waiting.has(k)) { beaten.push(take); return; }
        waiting.delete(k); news.delete(k); // this hand was the last on it
        cells.push(cell); was.push(change.was[i]);
        if (host && v === 0 && take !== undefined) note(block(k, change.was[i]), 0); // what the dragon broke is in nobody's bag
      });
      if (beaten.length) undo(beaten);
      const { lanternsWait } = s;
      if (cells.some(([k]) => lanternsWait.has(k))) store.setState({ lanternsWait: new Map([...lanternsWait].filter(([k]) => !cells.some(([own]) => own === k))) });
      for (let i = 0; i < cells.length; i += MAX_CELLS) {
        const c = cells.slice(i, i + MAX_CELLS);
        if (host) tell({ t: 'cells', c, b: 0 });
        else {
          for (const [k, v] of c) owedCells.set(k, [...owedCells.get(k) ?? [], { v, take: hand?.get(k) }]);
          send(0, { t: 'dig', c, w: was.slice(i, i + MAX_CELLS), ...stands() });
        }
      }
    }
    if (s.chests !== chests) {
      const was = chests;
      chests = s.chests;
      const say = (k: string, body: Omit<Messages['stow'], 'k'>) => {
        if (host) tell({ t: 'chest', k, r: chests.get(k) ?? null, b: 0 });
        else { owedChests.set(k, [...owedChests.get(k) ?? [], { at: performance.now(), d: body.d ?? body.r?.inventory ?? {} }]); send(0, { t: 'stow', k, ...body, ...stands() }); }
      };
      for (const [k, r] of chests) {
        const old = was.get(k);
        if (old === r) continue;
        // One that never held a thing was set down just now, though a friend's may have been known there already: that is not emptied by it.
        if (!old || !Object.keys(r.inventory ?? {}).length) say(k, { r });
        else { const d = chestDelta(old, r); if (d) say(k, { d }); }
      }
      for (const k of was.keys()) if (!chests.has(k)) say(k, { r: null });
    }
    if (!host) return;
    if (s.gameTime !== clock) { clock = s.gameTime; tell({ t: 'clock', v: s.gameTime }); }
    if (s.siege !== last.siege && JSON.stringify(siegeTold(s.siege)) === JSON.stringify(siegeTold(last.siege))) last = { ...last, siege: s.siege };
    const moved = SHARED_STATE.filter((k) => s[k] !== last[k]);
    if (!moved.length) return;
    last = shared(s);
    tell({ t: 'world', v: forFriends(Object.fromEntries(moved.map((k) => [k, s[k]]))) });
  }

  /** Write cells that came over the network, in a moment. */
  function write(cells: readonly CellEntry[]) {
    for (const [k, v] of cells) { waiting.delete(k); waiting.set(k, v); }
    soon();
  }
  /** Write now what waits: into the record, and into the ground if it is loaded here. */
  function settle() {
    const s = store.getState(), now = performance.now(), { lantern } = BLOCK_ID, had = s.lanternsWait, waits = new Map(had);
    const cells: CellEntry[] = [];
    for (const [k, v] of waiting) {
      const was = s.worldBlocks.get(k);
      if (was === (v ?? undefined)) continue;
      cells.push([k, v]);
      // A world with rules of its own runs where nobody sees it. What this player set there a moment ago may be a lantern, and lit.
      if (!hands && ((v === lantern) !== (was === lantern) || fillOwed(k))) waits.set(k, waits.get(k) ?? was === lantern);
    }
    waiting.clear();
    const turn = waits.size > 0 && now - relitAt >= RELIT_MS;
    if (turn) { relitAt = now; waits.clear(); }
    if (cells.length) {
      // One copy for them all: a copy for each froze a big world for seconds. The last one written is the last in the record
      // (world/blockRecord.ts), and null is a cell nobody changed: the ground as it was made.
      const next = new Map(s.worldBlocks);
      for (const [k, v] of cells) { next.delete(k); if (v !== null) next.set(k, v); }
      applying = true;
      s.setWorldBlocks(next, waits.size ? waits : NO_WAIT);
      applying = false;
      blocks = store.getState().worldBlocks;
      friendsWord(cells.map(([k]) => k));
      // Before the ground's worker is up, the store hands it the whole record when it is (setTerrainWorker).
      s.terrainWorker?.postMessage({ type: 'friend_edits', payload: { cells: cells.map(([k, v]) => [...placeOf(k), v]), waits: !turn } });
    }
    if (turn) light(had);
  }
  const placeOf = (k: string): Triple => { const { x, y, z } = cellOf(k)!; return [x, y, z]; };
  /** These lanterns light up or go out, as they stand. */
  function light(waits: LightsWaiting) {
    if (!waits.size) return;
    store.setState({ lanternsWait: NO_WAIT });
    store.getState().terrainWorker?.postMessage({ type: 'lanterns', payload: { cells: [...waits.keys()].map(placeOf) } });
  }
  function writeChest(k: string, r: Chest | null) {
    const next = new Map(store.getState().chests);
    if (r) next.set(k, r); else next.delete(k);
    applying = true;
    store.setState({ chests: next });
    applying = false;
    chests = next;
  }

  /** Whether the chest at `k` still holds something: no friend may break it then. */
  const full = (k: string) => chestHasItems(store.getState().chests.get(k));
  /** Put this player's bag right by what a chest did not take from it or, below 0, did not give: of `asked`, what they put in or took out, and no more than
   *  that. A host whose page is not the game's could else empty a visitor's bag for good. */
  function repay(x: Record<string, unknown>, asked = x as Record<string, number | undefined>) {
    const { inventory } = store.getState();
    const bag = { ...inventory.blocks };
    for (const [item, n] of Object.entries(asked)) {
      const back = Object.hasOwn(x, item) ? x[item] : 0;
      if (n && isCount(back) && isItemName(item) && bag[item] !== undefined) bag[item] = Math.max(0, bag[item] + (n > 0 ? Math.min(n, Math.max(0, back)) : Math.max(n, Math.min(0, back))));
    }
    store.setState({ inventory: { ...inventory, blocks: bag } });
  }

  const isCell = (e: unknown): e is CellEntry => Array.isArray(e) && !!cellOf(e[0]) && (BLOCKS.has(e[1]) || (e[1] === null && !host));
  const readCells = (c: unknown): CellEntry[] => (Array.isArray(c) ? c.slice(0, MAX_CELLS).filter(isCell).map(([k, v]) => [k, v]) : []);
  /** Friend `from` as they stood when they did what they now say: where they said it was, `p`, on a line that may have kept it a while. */
  const doer = (from: PlayerId, p: unknown) => {
    const f = friends().find((q) => q.id === from);
    return f && mends(from) && isPlace(p) ? { id: from, x: p[0], y: p[1], z: p[2] } : f;
  };
  const reaches = (f: ReturnType<typeof doer>, k: string) => {
    const c = cellOf(k);
    return !!c && !!f && Math.hypot(c.x - f.x, c.z - f.z) < REACH_M && Math.abs(c.y - f.y) < REACH_M;
  };
  /** Whether `k` is a mission's own stone, which no pick can dig (world/mineAtHit.js). */
  const missionStone = (k: string) => { const c = cellOf(k); return !!c && GameMethods.mission?.ward(c.x, c.y, c.z) === 'stone'; };
  const may = (from: PlayerId, n: number) => {
    let past = spent.get(from);
    if (!past) spent.set(from, (past = allowance(MAX_CELLS, () => mends(from))));
    return past(n) <= 0;
  };

  const forHost: Handlers = {
    dig(from, { c, p, w }) {
      const enough = may(from, Array.isArray(c) ? Math.min(c.length, MAX_CELLS) : 1);
      // A stranger's page that asks for more than any hand can do gets no answer, for the reading and the answer are what it is after.
      if (!enough && hands) return;
      const cells = readCells(c), by = doer(from, p);
      // What each cell held when they struck it, as their page had it. An older page does not say, nor does an agent.
      const struck = Array.isArray(w) && w.length === cells.length ? w.map((v) => (v === null || BLOCKS.has(v) ? v : undefined)) : [];
      const done = cells.map(([k, v], i) => {
        const here = standing(k), was = struck[i], filled = here !== null && here > 0;
        // A pick takes the block it struck, and none that came in its place. One that is gone is theirs unless somebody has it, or it was never there:
        // their page has paid for what the dragon broke. And a block is set where nothing stands, or what they set over it saw.
        const theirs = () => (taken.get(block(k, was))?.by ?? from) === from && !taken.has(unset(k, was, from));
        const sound = was === here || (was === undefined ? v === 0 || !filled || !!hands : !filled && (v !== 0 || theirs()));
        const ok = sound && enough && reaches(by, k) && !full(k) && !missionStone(k) && (hands?.dig(from, k, v, here ?? undefined) ?? true);
        if (v === 0) { if (ok) note(block(k, was === undefined ? here : was), from); }
        else if (ok) taken.delete(unset(k, v, from)); else note(unset(k, v, from), from);
        return ok;
      });
      const ok = cells.filter((_, i) => done[i]);
      for (const [k, v] of ok) { news.delete(k); news.set(k, { v, by: from }); }
      if (ok.length) hands?.dug(from, ok); // before it is told: some do not want to see what that hand builds (open/leader.ts)
      write(ok);
      // An empty chest goes with its cell, not with the word on its record that follows: what another friend puts in between
      // the two would be in no chest.
      for (const [k] of ok) if (store.getState().chests.has(k)) { writeChest(k, null); tell({ t: 'chest', k, r: null, b: 0 }); }
      // One refused comes back as it stands here, so the friend's screen is put right.
      const back = cells.map(([k]): CellEntry => [k, standing(k)]);
      // And what stands as they asked, yet is not their doing, is told by name: what their page paid for it goes back. An older one would not hear it.
      const x = struck.length ? cells.filter(([, v], i) => !done[i] && back[i][1] === v).map(([k]) => k) : [];
      if (back.length) send(from, { t: 'cells', c: back, b: from, ...(x.length && { x }) });
    },
    stow(from, { k, r, d, p }) {
      if (typeof k !== 'string' || !cellOf(k)) return;
      const have = store.getState().chests.get(k);
      const ok = reaches(doer(from, p), k) && may(from, hands ? STOW_COST : 1) && (hands?.open(from, k) ?? true);
      // A new one is where the block they set for it stands: their word on that was refused, or somebody has struck it since.
      const into = ok ? have ?? (standing(k) === CHEST && !taken.has(unset(k, CHEST, from)) ? readChest(r) : null) : null;
      const inventory = { ...have?.inventory };
      // What the friend's bag already gave or took and the chest did not: another hand was quicker, or it is gone.
      const x: Record<string, number> = {};
      let moves = false;
      const asked = isObject(d) ? d : isObject(r) && isObject(r.inventory) ? r.inventory : {};
      for (const [item, n] of Object.entries(asked).slice(0, 200)) {
        if (!isCount(n)) continue;
        let moved = 0;
        if (into && isItemName(item)) {
          const had = inventory[item] || 0;
          inventory[item] = Math.max(0, had + n);
          moved = inventory[item] - had;
          moves ||= moved !== 0;
        }
        if (moved !== n) x[item] = n - moved;
      }
      if (into && (!have || moves)) writeChest(k, { ...into, inventory });
      // One goes with its block: where that was not to be taken, the chest is still there.
      if (ok && r === null && standing(k) !== CHEST && !full(k)) writeChest(k, null);
      const now = store.getState().chests.get(k) ?? null, same = now === (have ?? null);
      for (const f of friends()) if (!same || f.id === from) send(f.id, { t: 'chest', k, r: now, b: from, ...(f.id === from && Object.keys(x).length && { x }) });
    },
    act(from, { n, a, p }) {
      const f = doer(from, p);
      if (f && typeof n === 'string') act(n, a ?? null, { id: f.id, x: f.x, y: f.y, z: f.z });
    },
  };

  const forGuest = (self: () => PlayerId): Handlers => ({
    cells(from, { c, b, x }) {
      const cells = readCells(c);
      if (b === self()) {
        const back: TakeId[] = [], gone = new Set(Array.isArray(x) ? x : []), asked = cells.map(([k]) => owedCells.get(k)?.[0].v);
        const own = cells.filter(([k, v], i) => v && v === asked[i] && !gone.has(k)).length, no = cells.filter(([k, v]) => heardOf(k, v, gone.has(k), back)).length;
        if (own) built?.(own);
        if (back.length) undo(back);
        if (no && open) { notifyDenied('went-back'); if (asked.includes(0)) pickRefused(); } // with friends it is that one was quicker, which is there to see
      }
      write(cells.filter(([k]) => !owedCells.has(k)));
    },
    chest(from, { k, r, b, x }) {
      if (typeof k !== 'string' || !cellOf(k)) return;
      if (b === self()) {
        const [asked, ...owed] = owedChests.get(k) ?? [];
        if (owed.length) owedChests.set(k, owed); else owedChests.delete(k);
        if (asked && isObject(x)) repay(x, asked.d);
      }
      if (!owedChests.has(k)) writeChest(k, readChest(r));
    },
    clock(from, { v }) {
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return;
      // Day and night that take turns would light and darken the whole view: so many leaps of the clock are taken in a second, and no more.
      const { gameTime, setGameTime } = store.getState();
      if ((Math.abs(v - gameTime) < LEAP && !crossedHalfCycle(gameTime, v)) || mayAgain('clock', 1000, 2)) setGameTime(v);
    },
    world(from, { v }) {
      if (!isObject(v)) return;
      store.setState(Object.fromEntries(SHARED_STATE.filter((k) => Object.hasOwn(v, k) && fits(k, v[k], first[k])).map((k) => [k, v[k]])));
    },
    notice(from, { k, y }) {
      if (typeof k === 'string' && Object.hasOwn(STRINGS.en, k)) store.getState().addNotification?.(k, NOTICE_KINDS.find((kind) => kind === y) ?? 'info');
    },
    moment(from, { n, a }) {
      const moment = SHARED_MOMENTS.find((m) => m === n);
      if (moment && Array.isArray(a) && a.length < 5 && a.flat().every(isInt)) emit(EVENTS[moment], ...a as Events[typeof moment]);
    },
  });

  const offs = [store.subscribe(heard)];
  // The bus always hands four arguments over, whatever a moment carries, and JSON would make a null of each empty one.
  if (host) for (const n of SHARED_MOMENTS) offs.push(on(EVENTS[n], (...a) => tell({ t: 'moment', n, a: a.filter((v) => v !== undefined) })));

  if (host) net.tell = (k, y) => tell({ t: 'notice', k, y });

  let handlers = forHost;
  return {
    /** A guest's own id, which it learns with the world. */
    as(self: () => PlayerId) { handlers = forGuest(self); if (open) net.common = (x, z, y) => isCommon(x, z) || (y !== undefined && isWhole(x, y, z) && !store.getState().worldBlocks.has(`${x}_${y}_${z}`)); },
    /** What a friend just let in needs beyond the save: the leader's state now. */
    now: () => { settle(); return forFriends(shared(store.getState())); },
    /** Write what waits, for whoever reads the record next. */
    settle,
    /** The cell as it stands, written yet or not. */
    at: (k: string) => standing(k) ?? undefined,
    on: (from: PlayerId, msg: { t: string }) => dispatch(handlers, from, msg),
    /** The state that came with a guest's welcome. */
    hear(v: unknown) { handlers.world?.(0, { v }); },
    /** What the host has not answered in `ms` it never had: the bag is put back as if none of that was asked. */
    giveBack(ms: number) {
      const by = performance.now() - ms;
      for (const { at, d } of [...owedChests.values()].flat()) if (at <= by) repay(d);
      owedChests.clear();
    },
    /** The host's: these cells are as the land was made, chests and all. */
    unmake(keys: readonly string[]) {
      write(keys.map((k) => [k, null]));
      for (const k of keys) news.delete(k);
      for (const k of keys) if (store.getState().chests.has(k)) { writeChest(k, null); tell({ t: 'chest', k, r: null, b: 0 }); }
      for (let i = 0; i < keys.length; i += MAX_CELLS) tell({ t: 'cells', c: keys.slice(i, i + MAX_CELLS).map((k) => [k, null]), b: 0 });
    },
    stop() { if (timer !== null) clearTimeout(timer); settle(); light(store.getState().lanternsWait); for (const off of offs) off(); net.tell = net.common = null; forgetHand(); hushShutIn(); },
  };
}
