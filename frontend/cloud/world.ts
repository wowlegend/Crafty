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
/** Whom so many players report within a day is put out for a day; an agent sooner. Only who has played a while here counts, and all
 *  behind one address count once: one person with three pages open puts nobody out. */
const REPORTS = 3, REPORTS_AGENT = 2, DAY_MS = 86_400_000, KNOWN_MS = 5 * 60_000;
/** An agent that asks nothing for so long has gone. */
const QUIET_MS = 3 * 60_000;
/** While only agents are in it, it is asked for this often, and tells the hall what it used at least this often. */
const UP_MS = 45_000, UNTOLD_MS = 30_000;
/** What a call of an agent's costs beside a page's words: a request is twenty of them. */
const A_CALL = 20;
/** A hole nobody built by closes again after this long. */
const HEALS_MS = 3 * 86_400_000;
/** A world this full lets go of what those built who have not been back for so long; of who hardly played, sooner. */
const CROWDED_CELLS = 40_000, FORGOTTEN_MS = 30 * 86_400_000, UNKNOWN_MS = 550 * 86_400_000, PASSED_BY_MS = 86_400_000, PLAYED_MS = 10 * 60_000;

/** One page's socket. */
interface Caller { safe: Pipe; fast: Pipe; link: { close(): void }; address: string; key: string | null; came: number; second: number; n: number; over: number; answered: number }

export class World extends DurableObject<Env> {
  #game: ReturnType<typeof newGame> | null = null;
  #world: Game | null = null;
  #clock: ReturnType<typeof setInterval> | null = null;
  #callers = new Map<WebSocket, Caller>();
  /** The agents in it: when each last asked for something. */
  #agents = new Map<string, number>();
  #savedAt = 0;
  #placedAt = 0;
  #name = '';
  /** Used since the hall was last told, and when that was. */
  #use = { words: 0, rows: 0 };
  #toldAt = 0;
  #lookedAt = 0;
  #failed = 0;
  /** Everybody was told goodbye. */
  #ending = false;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS world (id INTEGER PRIMARY KEY CHECK (id = 1), seed INTEGER, state TEXT);
      CREATE TABLE IF NOT EXISTS people (id INTEGER PRIMARY KEY, key TEXT UNIQUE, x REAL, y REAL, z REAL, seen INTEGER, played INTEGER DEFAULT 0, out INTEGER DEFAULT 0);
      CREATE TABLE IF NOT EXISTS cells (x INTEGER, y INTEGER, z INTEGER, v INTEGER, who INTEGER, at INTEGER, PRIMARY KEY (x, y, z)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS chests (cell TEXT PRIMARY KEY, who INTEGER, body TEXT) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS reports (by INTEGER, house INTEGER, of INTEGER, at INTEGER, PRIMARY KEY (by, of)) WITHOUT ROWID;
    `);
  }

  /** Everything written goes by here: a row is paid for. */
  #write(sql: string, ...values: (string | number | null)[]) { this.#use.rows += this.ctx.storage.sql.exec(sql, ...values).rowsWritten; }

  /* ---------- the sockets ---------- */

  override async fetch(request: Request): Promise<Response> {
    this.#name = new URL(request.url).searchParams.get('world') ?? '';
    const address = request.headers.get('cf-connecting-ip') ?? '', same = [...this.#callers.values()].filter((c) => c.address === address).length;
    if (this.#ending || this.#callers.size >= SOCKETS || (same >= AN_ADDRESS && this.env.CROWD !== 'yes')) return new Response(null, { status: 503 });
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
      const no = mine === null || (was && was.out > Date.now()) ? 'full' : world.refuses(hello, was && String(was.id));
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
    queueMicrotask(() => { this.#rest(); if (c.key && this.#world) this.#tell(); });
  }

  /** One household as a number that says nothing of its address. What the number is made with is drawn anew after a day, and what was
   * counted by it goes with it. */
  #house({ key, address }: Caller, now: number) {
    if (this.env.CROWD === 'yes') return Number(key);
    const { kv } = this.ctx.storage;
    let salt = kv.get<{ at: number; text: string }>('salt');
    if (!salt || now - salt.at > DAY_MS) {
      kv.put('salt', salt = { at: now, text: crypto.randomUUID() });
      this.#write('DELETE FROM reports');
    }
    const net = address.includes(':') ? [...address.split('::')[0].split(':'), 0, 0, 0, 0].slice(0, 4).join(':') : address;
    let n = 0x811c9dc5;
    for (const c of salt.text + net) n = Math.imul(n ^ c.charCodeAt(0), 0x01000193);
    return n >>> 0;
  }
  #report(by: string, of: string, now: number) {
    const { sql } = this.ctx.storage, caller = [...this.#callers.values()].find((c) => c.key === by);
    if (!caller) return;
    const played = sql.exec<{ played: number }>('SELECT played FROM people WHERE id = ?', Number(by)).toArray()[0]?.played ?? 0;
    if (played + now - Math.max(this.#placedAt, caller.came) < KNOWN_MS && this.env.CROWD !== 'yes') return;
    const house = this.#house(caller, now);
    this.#write('INSERT OR REPLACE INTO reports VALUES (?, ?, ?, ?)', Number(by), house, Number(of), now);
    this.#write('DELETE FROM reports WHERE at < ?', now - DAY_MS);
    this.ctx.waitUntil(this.ctx.storage.getAlarm().then((at) => (at === null ? this.ctx.storage.setAlarm(now + DAY_MS + 1000) : undefined)));
    const n = sql.exec<{ n: number }>('SELECT min(count(DISTINCT by), count(DISTINCT house)) AS n FROM reports WHERE of = ?', Number(of)).one().n, agent = this.#agents.has(of);
    if (n < (agent ? REPORTS_AGENT : REPORTS)) return;
    console.warn('somebody was put out', { world: this.#name, agent });
    this.#write('UPDATE people SET out = ? WHERE id = ?', now + DAY_MS, Number(of));
    this.#write('DELETE FROM reports WHERE of = ?', Number(of));
    if (agent) this.#agentGone(of); else this.#world?.remove(of);
  }

  /* ---------- an agent ---------- */

  /** An agent's hero does `order` here, coming in for it when it is not in yet, and the agent is told what is round it once that is done,
   * or after `ms`. `full`: there is no room for it here. */
  async agent(name: string, { key: theirs, card, slip }: { key: string; card: unknown; slip: string }, order: { do?: string } | null, ms: number): Promise<object> {
    this.#name = name;
    if (this.#ending) return { error: 'this world is closing: try again in a moment' };
    this.#use.words += A_CALL;
    const was = this.ctx.storage.sql.exec<{ id: number; x: number | null; y: number; z: number; out: number }>('SELECT id, x, y, z, out FROM people WHERE key = ?', `agent-${theirs}`).toArray()[0];
    if (was && was.out > Date.now()) return { error: 'you were sent out of this world' };
    const key = was && String(was.id);
    if (order?.do === 'leave') { if (key) this.#agentGone(key); return { left: true }; }
    if (!key || !this.#agents.has(key)) {
      // It comes in: is there room in the day for it, and does its key still stand?
      const [may, stands] = await Promise.all([this.env.HALLS.get(this.env.HALLS.idFromName('open')).agentMay(name), this.env.SLIPS.get(this.env.SLIPS.idFromName(slip)).read()]);
      if (!stands) return { error: 'this key is no longer good' };
      if (!may || this.#ending) return { full: true };
    }
    const { world } = this.#wake();
    if (!world.room(key, true)) { this.#rest(); return { full: true }; }
    if (!was) this.#write('INSERT INTO people (key, seen) VALUES (?, ?)', `agent-${theirs}`, Date.now());
    const mine = key ?? String(this.ctx.storage.sql.exec<{ id: number }>('SELECT id FROM people WHERE key = ?', `agent-${theirs}`).one().id);
    const body = world.body({ key: mine, card, at: was && was.x !== null ? { x: was.x, y: was.y, z: was.z } : null });
    const came = !this.#agents.has(mine);
    this.#agents.set(mine, Date.now());
    if (came || Date.now() - this.#toldAt > UNTOLD_MS) this.#tell();
    if (came) await this.ctx.storage.setAlarm(Date.now() + UP_MS);
    const result = order ? body.take(order) : null, until = Date.now() + ms;
    const here = () => this.#agents.has(mine) && this.#world === world;
    while (order && !body.idle() && Date.now() < until && here()) await new Promise((done) => { setTimeout(done, 100); });
    if (!here()) return { error: 'you left the world' };
    this.#agents.set(mine, Date.now());
    return { ...(result && { result }), ...body.look() };
  }
  /** An agent asks minutes apart, and what nobody asks anything of may be put away with all that is in it: this asks. And no report is kept
   * for more than its day. */
  override async alarm() {
    const { storage } = this.ctx, now = Date.now();
    this.#write('DELETE FROM reports WHERE at < ?', now - DAY_MS);
    const first = storage.sql.exec<{ at: number | null }>('SELECT min(at) AS at FROM reports').one().at;
    if (this.#agents.size) await storage.setAlarm(now + UP_MS); else if (first !== null) await storage.setAlarm(first + DAY_MS + 1000);
  }
  #agentGone(key: string) {
    if (!this.#agents.delete(key)) return;
    this.#place([key]);
    this.#world?.remove(key);
    this.#rest();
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
      // Who has not been here for long is forgotten; what they built, if it stands, is then nobody's.
      this.#write('DELETE FROM people WHERE seen < ? AND id NOT IN (SELECT who FROM cells) AND id NOT IN (SELECT who FROM chests)', now - FORGOTTEN_MS);
      this.#write("UPDATE people SET key = 'gone-' || id, x = NULL WHERE seen < ? AND key NOT LIKE 'gone-%'", now - UNKNOWN_MS);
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
    for (const r of this.#world?.reported() ?? []) this.#report(r.by, r.of, now);
    for (const [key, at] of this.#agents) if (now - at > QUIET_MS) this.#agentGone(key);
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

  /** Put away, when nobody is here. */
  #rest() { if (!this.#callers.size && !this.#agents.size) this.#sleep(); }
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
    this.#ending = true;
    this.#save();
    this.#world?.stop(why); // the word gets out first
    this.#agents.clear();
    setTimeout(() => { for (const c of [...this.#callers.values()]) c.link.close(); this.#rest(); this.#ending = false; }, 300);
  }

  /** The hall hears how many are here and what was used; when the day is used up, it is over for all. */
  #tell(more = 0) {
    if (!this.#name) return;
    const now = Date.now(), use = { ...this.#use, ms: now - this.#toldAt + more }, people = this.#world?.people() ?? 0;
    this.#use = { words: 0, rows: 0 };
    this.#toldAt = now;
    this.ctx.waitUntil(this.env.HALLS.get(this.env.HALLS.idFromName('open')).heard(this.#name, people, this.#agents.size, use)
      .then((on) => { if (!on) this.#end('spent'); else if (on === 'people' && this.#agents.size === people) for (const key of [...this.#agents.keys()]) this.#agentGone(key); }, (err) => { console.error('the hall did not hear', err); }));
  }
}

const shut = (ws: WebSocket) => { try { ws.close(1000); } catch { /* closed already */ } };
