// worldSync.js — the one world every friend stands in: its blocks, its chests, its clock and what net/shared.js names.
//
// The host's copy is the world. A change made there is sent to everyone; a change a friend makes shows on their own
// screen at once, goes to the host, and comes back to everyone in the order the host took it, so two hands on one block
// end the same on every screen. The game's own verbs know nothing of this: it watches the store for what they wrote.
import { useGameStore } from '../store/useGameStore.jsx';
import { BLOCK_ID } from '../world/blockIds.js';
import { friendsWord } from '../world/cellEdits.ts';
import { takenNow, undoTake, type TakeId } from '../world/takes.ts';
import { CHUNK_HEIGHT } from '../world/chunkLayout.js';
import { GameMethods } from '../GameMethods.ts';
import { EVENTS, emit, on } from '../game/eventBus.ts';
import type { Events } from '../game/eventBus.ts';
import { chestHasItems } from '../game/chestState.js';
import { isItemName } from '../data/items.js';
import { STRINGS } from '../i18n/strings.js';
import { NOTICE_KINDS, type Chest, type Counts, type GameState, type Siege } from '../store/gameState.ts';
import type { BagKey } from '../data/items.ts';
import type { Triple } from '../types/place.ts';
import { allowance } from './allowance.ts';
import { isDuel } from './duel.ts';
import { isCount, readChest } from './guestSave.ts';
import { dispatch, isInt, isNumber, isObject, isPlace } from './messages.ts';
import type { CellEntry, Handlers, Message, Messages, PlayerId, SharedState } from './messages.ts';
import type { Player } from './players.ts';
import { act, net } from './role.ts';
import { SHARED_STATE, SHARED_MOMENTS } from './shared.ts';

/** How far from a friend a block they change may be: the build ray's 8 m, the widest footprint, and the way they have run
 *  since. */
const REACH_M = 32;
const MAX_CELLS = 600; // a message's, and what one friend may change in a second
/** Longer than any line holds a friend's word back (net/link.ts BUSY_MS, net/relay.ts BROKEN_MS). */
const TAKEN_MS = 90_000;
/** A cell has one name: under another ('03_52_4') the chest in it, and what the record says of it, would not be found. */
const KEY = /^(0|-?[1-9]\d{0,6})_(0|[1-9]\d{0,2})_(0|-?[1-9]\d{0,6})$/;
const BLOCKS = new Set([0, ...Object.values(BLOCK_ID)]);

const cellOf = (key: unknown) => {
  const m = typeof key === 'string' ? KEY.exec(key) : null;
  return m && Number(m[2]) < CHUNK_HEIGHT ? { x: Number(m[1]), y: Number(m[2]), z: Number(m[3]) } : null;
};

/** Whether `v` could be the store's value for `key`: the kind its first value is, or an object where that is null, whose parts
 *  the game reads without looking are here. */
const SHAPES: { [K in keyof SharedState]?: (v: Record<string, unknown>) => boolean } = {
  siege: (v) => isInt(v.night) && Array.isArray(v.bearings) && Array.isArray(v.halfAngles) && Array.isArray(v.members),
  shrineHold: (v) => typeof v.key === 'string' && isNumber(v.x) && isNumber(v.z) && isNumber(v.startedAt) && isNumber(v.durationMs),
  dawnRush: (v) => isInt(v.night) && isNumber(v.startedAt),
  duel: isDuel,
};
function fits(key: keyof SharedState, v: unknown, first: unknown) {
  if (first === null) return v === null || (isObject(v) && (SHAPES[key]?.(v) ?? true));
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
  /** Whether `from` may make this cell that. */
  dig(from: PlayerId, key: string, block: number | null): boolean;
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
}
export function createWorldSync({ host, send, friends, mends, stands, hands }: Deps) {
  const store = useGameStore;
  let blocks = store.getState().worldBlocks;
  let chests = store.getState().chests;
  let applying = false;
  // A guest's own changes on their way to the host and back, by cell and by chest: until one returns, the host has not
  // yet ordered it, and what it sends about that cell came before. A chest's say what their bag gave for each item or,
  // below 0, took.
  // A cell's say which of this player's takes emptied it, for the one whose block somebody else had first.
  const owedCells = new Map<string, (TakeId | undefined)[]>();
  const owedChests = new Map<string, { at: number; d: Record<string, number> }[]>();
  const spent = new Map<PlayerId, ReturnType<typeof allowance>>();
  // The leader's: by cell, what was taken out of it lately, as the record had it, and whose hand took it last. A friend's word that they struck
  // that very block may still be on its way, and each page has paid its own player by then.
  const taken = new Map<string, { at: number; by: Map<number | null, PlayerId> }>();
  const shared = (s: GameState) => Object.fromEntries(SHARED_STATE.map((k) => [k, s[k]])) as unknown as SharedState;
  const first = shared(store.getInitialState());
  let last = shared(store.getState());
  let clock: number | null = null;

  const tell = (msg: Message, but: PlayerId | null = null) => { for (const f of friends()) if (f.id !== but) send(f.id, msg); };
  const took = (k: string, by: PlayerId, was: number | null) => {
    const at = performance.now(), hands = taken.get(k)?.by ?? new Map<number | null, PlayerId>();
    taken.delete(k);
    taken.set(k, { at, by: hands.set(was, by) });
    for (const [old, t] of taken) if (at - t.at > TAKEN_MS) taken.delete(old); else break;
  };

  /** Every way the store writes its blocks replaces the Map and leaves the old one as it was, so the two can be compared. */
  function changedCells(now: GameState['worldBlocks']) {
    const cells: CellEntry[] = [], was: (number | null)[] = [];
    for (const [k, v] of now) { const old = blocks.get(k); if (old !== v) { cells.push([k, v]); was.push(old ?? null); } }
    return { cells, was };
  }

  function heard(s: GameState) {
    if (applying) return;
    if (s.worldBlocks !== blocks) {
      const { cells, was } = changedCells(s.worldBlocks), hand = takenNow();
      blocks = s.worldBlocks;
      // What nobody took, as where the dragon struck, is in nobody's bag.
      if (host) cells.forEach(([k], i) => { if (hand?.has(k)) took(k, 0, was[i]); else taken.get(k)?.by.delete(was[i]); });
      for (let i = 0; i < cells.length; i += MAX_CELLS) {
        const c = cells.slice(i, i + MAX_CELLS);
        if (host) tell({ t: 'cells', c, b: 0 });
        else {
          for (const [k] of c) owedCells.set(k, [...owedCells.get(k) ?? [], hand?.get(k)]);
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
        if (!old) say(k, { r });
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

  /** Write cells that came over the network: into the record, and into the ground if it is loaded here. */
  function write(cells: CellEntry[]) {
    const s = store.getState();
    const news = cells.filter(([k, v]) => s.worldBlocks.get(k) !== v);
    if (!news.length) return;
    // One copy for them all: a copy for each froze a big world for seconds. The last one written is the last in the record
    // (world/blockRecord.ts), and null is a cell nobody changed: the ground as it was made.
    const next = new Map(s.worldBlocks);
    for (const [k, v] of news) { next.delete(k); if (v !== null) next.set(k, v); }
    applying = true;
    s.setWorldBlocks(next);
    applying = false;
    blocks = store.getState().worldBlocks;
    friendsWord(news.map(([k]) => k));
    // Before the ground's worker is up, the store hands it the whole record when it is (setTerrainWorker).
    s.terrainWorker?.postMessage({ type: 'friend_edits', payload: { cells: news.map(([k, v]) => { const c = cellOf(k)!; return [c.x, c.y, c.z, v]; }) } });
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
  /** Put this player's bag right by what a chest did not take from it or, below 0, did not give. */
  function settle(x: Record<string, unknown>) {
    const { inventory } = store.getState();
    const bag = { ...inventory.blocks };
    for (const [item, n] of Object.entries(x)) if (isCount(n) && isItemName(item) && bag[item] !== undefined) bag[item] = Math.max(0, bag[item] + n);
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
      const cells = readCells(c), by = doer(from, p), heeded = may(from, cells.length), record = store.getState().worldBlocks;
      // What each cell held when they struck it, as their page had it. An older page does not say, and keeps what it was paid.
      const struck = Array.isArray(w) && w.length === cells.length ? w.map((v) => (v === null || BLOCKS.has(v) ? v as number | null : undefined)) : [];
      const ok: CellEntry[] = [], x: string[] = [];
      cells.forEach((cell, i) => {
        const [k, v] = cell, here = record.get(k) ?? null, was = struck[i], first = was === undefined ? from : taken.get(k)?.by.get(was) ?? from;
        // Somebody else took the block they struck, whatever has been put there since.
        const late = v === 0 && first !== from && here !== was;
        const done = !late && heeded && reaches(by, k) && !full(k) && !missionStone(k) && (hands?.dig(from, k, v) ?? true);
        if (done) ok.push(cell);
        if (v !== 0) { if (done) taken.get(k)?.by.delete(here); } // what they built over is in nobody's bag
        else if (done) took(k, from, was === undefined ? here : was);
        else if (late || here === was) x.push(k); // it is in another's bag, or stands here still
      });
      write(ok);
      if (ok.length) hands?.dug(from, ok);
      // An empty chest goes with its cell, not with the word on its record that follows: what another friend puts in between
      // the two would be in no chest.
      for (const [k] of ok) if (store.getState().chests.has(k)) writeChest(k, null);
      // One refused comes back as it stands here, so the friend's screen is put right.
      const now = store.getState().worldBlocks;
      const back = cells.map(([k]): CellEntry => [k, now.get(k) ?? null]);
      if (back.length) send(from, { t: 'cells', c: back, b: from, ...(x.length && { x }) });
      if (ok.length) tell({ t: 'cells', c: ok, b: from }, from);
    },
    stow(from, { k, r, d, p }) {
      if (typeof k !== 'string' || !cellOf(k)) return;
      const have = store.getState().chests.get(k);
      const ok = reaches(doer(from, p), k) && may(from, 1) && (hands?.open(from, k) ?? true);
      const into = ok ? have ?? readChest(r) : null;
      const inventory = { ...have?.inventory };
      // What the friend's bag already gave or took and the chest did not: another hand was quicker, or it is gone.
      const x: Record<string, number> = {};
      const asked = isObject(d) ? d : isObject(r) && isObject(r.inventory) ? r.inventory : {};
      for (const [item, n] of Object.entries(asked).slice(0, 200)) {
        if (!isCount(n)) continue;
        let moved = 0;
        if (into && isItemName(item)) {
          const had = inventory[item] || 0;
          inventory[item] = Math.max(0, had + n);
          moved = inventory[item] - had;
        }
        if (moved !== n) x[item] = n - moved;
      }
      if (into) writeChest(k, { ...into, inventory });
      if (ok && r === null && !full(k)) writeChest(k, null);
      const now = store.getState().chests.get(k) ?? null;
      for (const f of friends()) send(f.id, { t: 'chest', k, r: now, b: from, ...(f.id === from && Object.keys(x).length && { x }) });
    },
    act(from, { n, a, p }) {
      const f = doer(from, p);
      if (f && typeof n === 'string') act(n, a ?? null, { id: f.id, x: f.x, y: f.y, z: f.z });
    },
  };

  const forGuest = (self: () => PlayerId): Handlers => ({
    cells(from, { c, b, x }) {
      const cells = readCells(c), lost = new Set(Array.isArray(x) ? x : []);
      if (b === self()) for (const [k] of cells) {
        const [take, ...owed] = owedCells.get(k) ?? [];
        if (owed.length) owedCells.set(k, owed); else owedCells.delete(k);
        if (take !== undefined && lost.has(k)) undoTake(take);
      }
      write(cells.filter(([k]) => !owedCells.has(k)));
    },
    chest(from, { k, r, b, x }) {
      if (typeof k !== 'string' || !cellOf(k)) return;
      if (b === self()) {
        const owed = owedChests.get(k)?.slice(1);
        if (owed?.length) owedChests.set(k, owed); else owedChests.delete(k);
        if (isObject(x)) settle(x);
      }
      if (!owedChests.has(k)) writeChest(k, readChest(r));
    },
    clock(from, { v }) { if (typeof v === 'number' && Number.isFinite(v) && v >= 0) store.getState().setGameTime(v); },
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
    as(self: () => PlayerId) { handlers = forGuest(self); },
    /** What a friend just let in needs beyond the save: the leader's state now. */
    now: () => forFriends(shared(store.getState())),
    on: (from: PlayerId, msg: { t: string }) => dispatch(handlers, from, msg),
    /** The state that came with a guest's welcome. */
    hear(v: unknown) { handlers.world?.(0, { v }); },
    /** What the host has not answered in `ms` it never had: the bag is put back as if none of that was asked. */
    giveBack(ms: number) {
      const by = performance.now() - ms;
      for (const { at, d } of [...owedChests.values()].flat()) if (at <= by) settle(d);
      owedChests.clear();
    },
    stop() { for (const off of offs) off(); net.tell = null; },
  };
}
