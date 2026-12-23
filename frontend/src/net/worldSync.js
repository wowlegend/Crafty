// worldSync.js — the one world every friend stands in: its blocks, its chests, its clock and what net/shared.js names.
//
// The host's copy is the world. A change made there is sent to everyone; a change a friend makes shows on their own
// screen at once, goes to the host, and comes back to everyone in the order the host took it, so two hands on one block
// end the same on every screen. The game's own verbs know nothing of this: it watches the store for what they wrote.
import { useGameStore } from '../store/useGameStore';
import { BLOCK_ID } from '../world/blockIds.js';
import { recordPlaced } from '../world/blockRecord.js';
import { CHUNK_HEIGHT } from '../world/chunkLayout.js';
import { EVENTS, emit, on } from '../game/eventBus.js';
import { act, net } from './role.js';
import { STRINGS } from '../i18n/strings.js';
import { isDuel } from './duel.js';
import { SHARED_STATE, SHARED_MOMENTS } from './shared.js';

/** How far from a friend a block they change may be: the build ray's 8 m, the widest footprint, and the way they have run
 *  since. */
const REACH_M = 32;
const MAX_CELLS = 600; // a message's, and what one friend may change in a second
const KEY = /^(-?\d{1,7})_(\d{1,3})_(-?\d{1,7})$/;
const ITEM = /^[a-z][a-z0-9_]{0,40}$/i;
const BLOCKS = new Set([0, ...Object.values(BLOCK_ID)]);

const cellOf = (key) => {
  const m = typeof key === 'string' && KEY.exec(key);
  return m && Number(m[2]) < CHUNK_HEIGHT ? { x: Number(m[1]), y: Number(m[2]), z: Number(m[3]) } : null;
};
const isItem = (v) => ITEM.test(v) && !(v in Object.prototype);
const isCount = (n) => Number.isInteger(n) && Math.abs(n) < 1e6;

/** Whether `v` could be the store's value for `key`: the kind its first value is, or an object where that is null. */
function fits(v, first) {
  if (first === null) return v === null || (typeof v === 'object' && !Array.isArray(v));
  if (Array.isArray(first)) return Array.isArray(v) && v.length < 2000 && v.every((x) => typeof x === 'string' && x.length < 40);
  return typeof v === typeof first && (typeof v !== 'number' || Number.isFinite(v));
}

/** A chest as it arrived: { inventory: { item: count }, name }. */
function readChest(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const inventory = {};
  for (const [item, n] of Object.entries(raw.inventory ?? {}).slice(0, 200)) if (isItem(item) && isCount(n) && n >= 0) inventory[item] = n;
  return { inventory, name: 'Wooden Chest' };
}

/** What each item of a chest changed by between two of its records, or null for nothing. */
function chestDelta(from, to) {
  const d = {};
  const a = from?.inventory ?? {}, b = to.inventory ?? {};
  for (const item of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const n = (b[item] || 0) - (a[item] || 0);
    if (n) d[item] = n;
  }
  return Object.keys(d).length ? d : null;
}

/**
 * @param {object} deps
 * @param {boolean} deps.host
 * @param {(to: number, msg: object) => void} deps.send to one player
 * @param {() => object[]} deps.friends the friends' records, for the host's reach check and its broadcasts
 */
export function createWorldSync({ host, send, friends }) {
  const store = useGameStore;
  let blocks = store.getState().worldBlocks;
  let chests = store.getState().chests;
  let applying = false;
  // A guest's own changes on their way to the host and back, by cell and by chest: until one returns, the host has not
  // yet ordered it, and what it sends about that cell came before.
  const owedCells = new Map();
  const owedChests = new Map();
  const spent = new Map();
  const first = Object.fromEntries(SHARED_STATE.map((k) => [k, store.getInitialState()[k]]));
  const last = Object.fromEntries(SHARED_STATE.map((k) => [k, store.getState()[k]]));

  const tell = (msg, but = null) => { for (const f of friends()) if (f.id !== but) send(f.id, msg); };
  const owe = (map, k, n) => {
    const v = (map.get(k) || 0) + n;
    if (v > 0) map.set(k, v); else map.delete(k);
  };

  /** Every way the store writes its blocks replaces the Map and leaves the old one as it was, so the two can be compared. */
  function changedCells(now) {
    const out = [];
    for (const [k, v] of now) if (blocks.get(k) !== v) out.push([k, v]);
    return out;
  }

  function heard(s) {
    if (applying) return;
    if (s.worldBlocks !== blocks) {
      const cells = changedCells(s.worldBlocks);
      blocks = s.worldBlocks;
      for (let i = 0; i < cells.length; i += MAX_CELLS) {
        const c = cells.slice(i, i + MAX_CELLS);
        if (host) tell({ t: 'cells', c, b: 0 });
        else {
          for (const [k] of c) owe(owedCells, k, 1);
          send(0, { t: 'dig', c });
        }
      }
    }
    if (s.chests !== chests) {
      const was = chests;
      chests = s.chests;
      const say = (k, body) => {
        if (host) tell({ t: 'chest', k, r: chests.get(k) ?? null, b: 0 });
        else { owe(owedChests, k, 1); send(0, { t: 'stow', k, ...body }); }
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
    if (s.gameTime !== last.gameTime) { last.gameTime = s.gameTime; tell({ t: 'clock', v: s.gameTime }); }
    let v = null;
    for (const k of SHARED_STATE) if (s[k] !== last[k]) { last[k] = s[k]; (v ??= {})[k] = s[k]; }
    if (v) tell({ t: 'world', v });
  }

  /** Write cells that came over the network: into the record, and into the ground if it is loaded here. */
  function write(cells) {
    const s = store.getState();
    const news = cells.filter(([k, v]) => s.worldBlocks.get(k) !== v);
    if (!news.length) return;
    let next = s.worldBlocks;
    for (const [k, v] of news) if (v !== null) next = recordPlaced(next, [k], v);
    // Null is a cell nobody changed: the ground as it was made.
    if (news.some(([, v]) => v === null)) { next = new Map(next); for (const [k, v] of news) if (v === null) next.delete(k); }
    applying = true;
    s.setWorldBlocks(next);
    applying = false;
    blocks = store.getState().worldBlocks;
    // Before the ground's worker is up, the store hands it the whole record when it is (setTerrainWorker).
    s.terrainWorker?.postMessage({ type: 'friend_edits', payload: { cells: news.map(([k, v]) => { const c = cellOf(k); return [c.x, c.y, c.z, v]; }) } });
  }
  function writeChest(k, r) {
    const next = new Map(store.getState().chests);
    if (r) next.set(k, r); else next.delete(k);
    applying = true;
    store.setState({ chests: next });
    applying = false;
    chests = next;
  }

  const readCells = (c) => (Array.isArray(c) ? c.slice(0, MAX_CELLS).filter((e) => Array.isArray(e) && cellOf(e[0]) && (BLOCKS.has(e[1]) || (e[1] === null && !host))).map(([k, v]) => [k, v]) : []);
  const reaches = (from, k) => {
    const c = cellOf(k), f = friends().find((p) => p.id === from);
    return !!c && !!f && Math.hypot(c.x - f.x, c.z - f.z) < REACH_M && Math.abs(c.y - f.y) < REACH_M;
  };
  const may = (from, n) => {
    const t = performance.now();
    let b = spent.get(from);
    if (!b || t - b.at > 1000) spent.set(from, (b = { at: t, n: 0 }));
    b.n += n;
    return b.n <= MAX_CELLS;
  };

  const forHost = {
    dig(from, { c }) {
      const cells = readCells(c);
      const ok = may(from, cells.length) ? cells.filter(([k]) => reaches(from, k)) : [];
      write(ok);
      // One refused comes back as it stands here, so the friend's screen is put right.
      const now = store.getState().worldBlocks;
      const back = cells.map(([k]) => [k, now.get(k) ?? null]);
      if (back.length) send(from, { t: 'cells', c: back, b: from });
      if (ok.length) tell({ t: 'cells', c: ok, b: from }, from);
    },
    stow(from, { k, r, d }) {
      if (!cellOf(k)) return;
      const have = store.getState().chests.get(k);
      if (reaches(from, k) && may(from, 1)) {
        if (d && typeof d === 'object' && have) {
          const inventory = { ...have.inventory };
          for (const [item, n] of Object.entries(d).slice(0, 200)) if (isItem(item) && isCount(n)) inventory[item] = Math.max(0, (inventory[item] || 0) + n);
          writeChest(k, { ...have, inventory });
        } else if (r === null) writeChest(k, null);
        else if (r && !have) writeChest(k, readChest(r));
      }
      const now = store.getState().chests.get(k) ?? null;
      for (const f of friends()) send(f.id, { t: 'chest', k, r: now, b: from });
    },
    act(from, { n, a }) {
      const f = friends().find((p) => p.id === from);
      if (f && typeof n === 'string') act(n, a ?? null, { id: f.id, x: f.x, y: f.y, z: f.z });
    },
  };

  const forGuest = (self) => ({
    cells(from, { c, b }) {
      const cells = readCells(c);
      if (b === self()) for (const [k] of cells) owe(owedCells, k, -1);
      write(cells.filter(([k]) => !owedCells.has(k)));
    },
    chest(from, { k, r, b }) {
      if (!cellOf(k)) return;
      if (b === self()) owe(owedChests, k, -1);
      if (!owedChests.has(k)) writeChest(k, readChest(r));
    },
    clock(from, { v }) { if (Number.isFinite(v) && v >= 0) store.getState().setGameTime(v); },
    world(from, { v }) {
      if (!v || typeof v !== 'object') return;
      const next = {};
      for (const k of SHARED_STATE) if (Object.hasOwn(v, k) && fits(v[k], first[k]) && (k !== 'duel' || isDuel(v[k]))) next[k] = v[k];
      store.setState(next);
    },
    notice(from, { k, y }) {
      if (typeof k === 'string' && Object.hasOwn(STRINGS.en, k)) store.getState().addNotification?.(k, typeof y === 'string' ? y.slice(0, 12) : 'info');
    },
    moment(from, { n, a }) {
      if (SHARED_MOMENTS.includes(n) && Array.isArray(a)) emit(EVENTS[n], a[0], a[1], a[2], a[3]);
    },
  });

  const offs = [store.subscribe(heard)];
  if (host) for (const n of SHARED_MOMENTS) offs.push(on(EVENTS[n], (...a) => tell({ t: 'moment', n, a: a.filter((v) => v !== undefined) })));

  if (host) net.tell = (k, y) => tell({ t: 'notice', k, y });

  let handlers = forHost;
  return {
    /** A guest's own id, which it learns with the world. */
    as(self) { handlers = forGuest(self); },
    /** What a friend just let in needs beyond the save: the leader's state now. */
    now: () => Object.fromEntries(SHARED_STATE.map((k) => [k, store.getState()[k]])),
    on(from, msg) {
      if (!Object.hasOwn(handlers, msg.t)) return false;
      handlers[msg.t](from, msg);
      return true;
    },
    stop() { for (const off of offs) off(); net.tell = null; },
  };
}
