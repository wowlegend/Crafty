// world.ts: one world open to whoever comes, in one place of Cloudflare's, awake while somebody is in it. The game itself is
// src/open/leader.ts; this holds the sockets, the clock it is ticked by, and what outlives a sleep.
import { DurableObject } from 'cloudflare:workers';
import newGame, { type KeptChest, type Pipe, type Placed, type State, type World as Game } from 'crafty-game';
import { AWAKE_MS, STILL_MS } from './budget.ts';
import type { Env } from './env.ts';

const TICK_MS = 50, SAVE_MS = 10_000, HELLO_MS = 10_000;
/** Where everybody stands is written this often, and when they leave: it is a row for each. */
const PLACES_MS = 60_000;
const MAX_STATE = 2048;
/** The longest thing a player's page says: a wide footprint of cells is a fifth of it. */
const LONGEST = 64_000;
/** What one page may say in a second, however it says it: over this for two seconds running and it is shut. A page that plays says 15. */
const MOST_A_SECOND = 90;
/** Sockets one world holds, those still at the door too, and those from one address: a class in one school, not a crowd of one. */
const SOCKETS = 32, AN_ADDRESS = 8;
/** A page that has not answered for so long no longer reads what it is sent, and it would pile up here. */
const DEAF_MS = 60_000;
/** A hole nobody built by closes again after this long. */
const HEALS_MS = 3 * 86_400_000;
/** A world this full lets go of what those built who have not been back for so long; of who hardly played, sooner. */
const CROWDED_CELLS = 40_000, FORGOTTEN_MS = 30 * 86_400_000, PASSED_BY_MS = 86_400_000, PLAYED_MS = 10 * 60_000;

/** One page's socket. */
interface Caller { safe: Pipe; fast: Pipe; link: { close(): void }; address: string; key: string | null; came: number; second: number; n: number; over: number; answered: number }

export class World extends DurableObject<Env> {
  #game: ReturnType<typeof newGame> | null = null;
  #world: Game | null = null;
  #clock: ReturnType<typeof setInterval> | null = null;
  #callers = new Map<WebSocket, Caller>();
  #savedAt = 0;
  #placedAt = 0;
  #name = '';
  /** Used since the hall was last told, and when that was. */
  #use = { words: 0, rows: 0 };
  #toldAt = 0;
  #lookedAt = 0;
  #failed = 0;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS world (id INTEGER PRIMARY KEY CHECK (id = 1), seed INTEGER, state TEXT);
      CREATE TABLE IF NOT EXISTS people (id INTEGER PRIMARY KEY, key TEXT UNIQUE, x REAL, y REAL, z REAL, seen INTEGER, played INTEGER DEFAULT 0, out INTEGER DEFAULT 0);
      CREATE TABLE IF NOT EXISTS cells (x INTEGER, y INTEGER, z INTEGER, v INTEGER, who INTEGER, at INTEGER, PRIMARY KEY (x, y, z)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS chests (cell TEXT PRIMARY KEY, who INTEGER, body TEXT) WITHOUT ROWID;
    `);
  }

  /** Everything written goes by here: a row is paid for. */
  #write(sql: string, ...values: (string | number | null)[]) { this.#use.rows += this.ctx.storage.sql.exec(sql, ...values).rowsWritten; }

  /* ---------- the sockets ---------- */

  override async fetch(request: Request): Promise<Response> {
    this.#name = new URL(request.url).searchParams.get('world') ?? '';
    const address = request.headers.get('cf-connecting-ip') ?? '', same = [...this.#callers.values()].filter((c) => c.address === address).length;
    if (this.#callers.size >= SOCKETS || (same >= AN_ADDRESS && this.env.CROWD !== 'yes')) return new Response(null, { status: 503 });
    const { 0: theirs, 1: ws } = new WebSocketPair();
    this.ctx.acceptWebSocket(ws); // so that the object may be put away once nobody is here
    this.#greet(ws, address);
    return new Response(null, { status: 101, webSocket: theirs });
  }

  /** The first word says who they are; then the game has them. */
  #greet(ws: WebSocket, address: string) {
    const { world, game } = this.#wake(), now = Date.now();
    const pipe = (): Pipe => ({ readyState: 'open', bufferedAmount: 0, binaryType: 'arraybuffer', onmessage: null, onclose: null, onopen: null, send: (data) => ws.send(data) });
    const safe = pipe(), fast = pipe();
    const link = game.makeLink({ safe, fast, end: () => this.#gone(ws), wired: () => true, longest: LONGEST });
    link.every = 100;
    const caller: Caller = { safe, fast, link, address, key: null, came: now, second: 0, n: 0, over: 0, answered: now };
    this.#callers.set(ws, caller);
    link.onMessage = (hello) => {
      link.onMessage = null;
      const { who, card } = hello as { who?: unknown; card?: unknown };
      const mine = typeof who === 'string' && /^[\w-]{16,64}$/.test(who) ? who : null;
      const was = mine === null ? undefined : this.ctx.storage.sql.exec<{ id: number; x: number | null; y: number; z: number; out: number }>('SELECT id, x, y, z, out FROM people WHERE key = ?', mine).toArray()[0];
      const no = mine === null || (was && was.out > Date.now()) ? 'full' : world.refuses(hello, { key: was && String(was.id) });
      if (no || mine === null) {
        link.send({ t: 'no', why: no });
        setTimeout(() => link.close(), 500);
        return;
      }
      if (!was) this.#write('INSERT INTO people (key, seen) VALUES (?, ?)', mine, now);
      caller.key = String(was?.id ?? this.ctx.storage.sql.exec<{ id: number }>('SELECT id FROM people WHERE key = ?', mine).one().id);
      world.join(link, { key: caller.key, card, at: was && was.x !== null ? { x: was.x, y: was.y, z: was.z } : null });
      this.#tell();
    };
  }

  override webSocketMessage(ws: WebSocket, data: string | ArrayBuffer) {
    const c = this.#callers.get(ws);
    if (!c) { shut(ws); return; } // from before this object was moved or renewed: the page comes in again
    const now = Date.now(), word = typeof data === 'string';
    this.#use.words += 1;
    if (now - c.second > 1000) { c.over = c.n > MOST_A_SECOND ? c.over + 1 : 0; c.second = now; c.n = 0; }
    c.n += 1;
    if (c.over > 1 || c.n > MOST_A_SECOND * 6 || (word ? data.length > LONGEST : data.byteLength > MAX_STATE)) { c.link.close(); return; }
    if (word && data[0] === 'q') c.answered = now; // the echo of a beat (net/link.ts)
    if (c.n > MOST_A_SECOND && !word) return;
    try { (word ? c.safe : c.fast).onmessage?.({ data }); } catch (err) { console.warn('a page was let go', err); c.link.close(); }
  }
  override webSocketClose(ws: WebSocket) { this.#callers.get(ws)?.link.close(); }
  override webSocketError(ws: WebSocket) { this.#callers.get(ws)?.link.close(); }

  /** A socket is done with, whoever ended it and whatever its page still says. */
  #gone(ws: WebSocket) {
    const c = this.#callers.get(ws);
    if (!c) return;
    this.#callers.delete(ws);
    c.safe.readyState = c.fast.readyState = 'closed';
    if (c.key) this.#place([c.key]);
    shut(ws);
    // After the game has let them go, which it does when this returns.
    queueMicrotask(() => { if (!this.#callers.size) this.#sleep(); else if (c.key) this.#tell(); });
  }

  /* ---------- the world ---------- */

  /** The world, up and ticking. */
  #wake() {
    if (this.#world && this.#game) return { world: this.#world, game: this.#game };
    const { sql } = this.ctx.storage, now = Date.now();
    this.#savedAt = this.#placedAt = this.#toldAt = now;
    const kept = sql.exec<{ seed: number; state: string }>('SELECT seed, state FROM world').toArray()[0];
    const seed = kept?.seed ?? crypto.getRandomValues(new Uint32Array(1))[0] >>> 1;
    if (!kept) this.#write('INSERT INTO world (id, seed, state) VALUES (1, ?, ?)', seed, '');
    let cells: Placed[] = [], chests: KeptChest[] = [];
    if (kept) {
      // Nobody new could build in a world that is full of what others left.
      if (sql.exec<{ n: number }>('SELECT count(*) AS n FROM cells').one().n > CROWDED_CELLS) {
        this.#write('DELETE FROM cells WHERE who IN (SELECT id FROM people WHERE seen < ? OR (seen < ? AND played < ?))', now - FORGOTTEN_MS, now - PASSED_BY_MS, PLAYED_MS);
        this.#write("DELETE FROM chests WHERE NOT EXISTS (SELECT 1 FROM cells WHERE cells.x || '_' || cells.y || '_' || cells.z = chests.cell)");
      }
      const all = sql.exec<{ x: number; y: number; z: number; v: number; who: number; at: number }>('SELECT * FROM cells').toArray();
      // A hole in the wild closes; one by something that stands, a cellar or a mine under a house, is somebody's.
      const built = new Set(all.filter((c) => c.v > 0).map((c) => `${c.x >> 3}_${c.z >> 3}`));
      const healed = all.filter((c) => c.v === 0 && now - c.at > HEALS_MS && ![-1, 0, 1].some((i) => [-1, 0, 1].some((j) => built.has(`${(c.x >> 3) + i}_${(c.z >> 3) + j}`))));
      for (const { x, y, z } of healed) this.#write('DELETE FROM cells WHERE x = ? AND y = ? AND z = ?', x, y, z);
      const closed = new Set(healed);
      cells = all.filter((c) => !closed.has(c)).map((c) => [`${c.x}_${c.y}_${c.z}`, c.v, String(c.who)]);
      chests = sql.exec<{ cell: string; who: number; body: string }>('SELECT * FROM chests').toArray().map((c) => [c.cell, JSON.parse(c.body) as object, String(c.who)]);
    }
    const game = this.#game = newGame();
    const world = this.#world = game.openWorld(kept?.state ? { seed, cells, chests, ...JSON.parse(kept.state) as State } : null, seed);
    this.#clock = setInterval(() => this.#beat(), TICK_MS);
    return { world, game };
  }

  #beat() {
    const now = Date.now();
    try { this.#world?.tick(); this.#failed = 0; } catch (err) {
      if (!this.#failed) console.error('a tick failed', err);
      if ((this.#failed += 1) > 100) { this.#end('closed'); return; } // five seconds of nothing else: it starts again from what is kept
    }
    if (now - this.#savedAt >= SAVE_MS) this.#save(now);
    if (now - this.#toldAt >= AWAKE_MS) this.#tell();
    if (now - this.#lookedAt < 1000) return;
    this.#lookedAt = now;
    for (const c of [...this.#callers.values()]) if (now - c.answered > DEAF_MS || (!c.key && now - c.came > HELLO_MS)) c.link.close();
  }

  #save(now = Date.now()) {
    const world = this.#world;
    this.#savedAt = now;
    if (!world) return;
    try {
      const { cells, chests, state } = world.changes();
      this.ctx.storage.transactionSync(() => {
        for (const [key, v, who] of cells) {
          const [x, y, z] = key.split('_').map(Number);
          if (v === null) this.#write('DELETE FROM cells WHERE x = ? AND y = ? AND z = ?', x, y, z);
          else this.#write('INSERT OR REPLACE INTO cells VALUES (?, ?, ?, ?, ?, ?)', x, y, z, v, Number(who), now);
        }
        for (const [cell, body, who] of chests) {
          if (!body) this.#write('DELETE FROM chests WHERE cell = ?', cell);
          else this.#write('INSERT OR REPLACE INTO chests VALUES (?, ?, ?)', cell, Number(who), JSON.stringify(body));
        }
        this.#write('UPDATE world SET state = ?', JSON.stringify(state));
      });
      world.kept(); // else all of it is tried again
      if (now - this.#placedAt >= PLACES_MS) { this.#place(null, now); this.#placedAt = now; }
    } catch (err) { console.error('a save failed', err); }
  }
  /** Where they stand, of `keys` or of everybody. */
  #place(keys: string[] | null, now = Date.now()) {
    for (const { key, x, y, z } of this.#world?.places() ?? []) {
      if (keys && !keys.includes(key)) continue;
      const since = Math.max(this.#placedAt, [...this.#callers.values()].find((c) => c.key === key)?.came ?? this.#placedAt);
      this.#write('UPDATE people SET x = ?, y = ?, z = ?, seen = ?, played = played + ? WHERE id = ?', x, y, z, now, Math.max(0, now - since), Number(key));
    }
  }

  /** Nobody is here: what changed is kept, and the world stops until somebody comes. */
  #sleep() {
    const world = this.#world;
    if (!world) return;
    this.#save();
    if (this.#clock) clearInterval(this.#clock);
    this.#clock = null;
    this.#world = this.#game = null;
    world.stop('closed');
    this.#tell(STILL_MS);
  }
  /** Everybody out. */
  #end(why: 'spent' | 'closed') {
    this.#save();
    this.#world?.stop(why); // the word gets out first
    setTimeout(() => { for (const c of [...this.#callers.values()]) c.link.close(); }, 300);
  }

  /** The hall hears how many are here and what was used; when the day is used up, it is over for all. */
  #tell(more = 0) {
    if (!this.#name) return;
    const now = Date.now(), use = { ...this.#use, ms: now - this.#toldAt + more }, people = this.#world?.people() ?? 0;
    this.#use = { words: 0, rows: 0 };
    this.#toldAt = now;
    this.ctx.waitUntil(this.env.HALLS.get(this.env.HALLS.idFromName('open')).heard(this.#name, people, use)
      .then((on) => { if (!on) this.#end('spent'); }, (err) => { console.error('the hall did not hear', err); }));
  }
}

const shut = (ws: WebSocket) => { try { ws.close(1000); } catch { /* closed already */ } };
