// world.ts: one world open to whoever comes, in one place of Cloudflare's, awake while somebody is in it. The game itself is
// src/open/leader.ts; this holds the sockets, the clock it is ticked by, and what outlives a sleep.
import { DurableObject } from 'cloudflare:workers';
import newGame, { type KeptChest, type Pipe, type Placed, type State, type World as Game } from 'crafty-game';
import { AWAKE_MS } from './budget.ts';
import type { Env } from './env.ts';

const TICK_MS = 50, SAVE_MS = 10_000, HELLO_MS = 10_000;
const MAX_WORD = 65536, MAX_STATE = 2048;
/** What one page may say in a second, however it says it: over this for two seconds running and it is shut. A page that plays says 15. */
const MOST_A_SECOND = 90;
/** A hole nobody built by closes again after this long. */
const HEALS_MS = 3 * 86_400_000;
/** A world this full lets go of what those built who have not been back for so long. */
const CROWDED_CELLS = 40_000, FORGOTTEN_MS = 30 * 86_400_000;

export class World extends DurableObject<Env> {
  #game: ReturnType<typeof newGame> | null = null;
  #world: Game | null = null;
  #clock: ReturnType<typeof setInterval> | null = null;
  #savedAt = 0;
  #toldAt = 0;
  /** Heard since the hall was last told. */
  #words = 0;
  #name = '';

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS world (id INTEGER PRIMARY KEY CHECK (id = 1), seed INTEGER, state TEXT);
      CREATE TABLE IF NOT EXISTS people (id INTEGER PRIMARY KEY, key TEXT UNIQUE, x REAL, y REAL, z REAL, seen INTEGER, out INTEGER DEFAULT 0);
      CREATE TABLE IF NOT EXISTS cells (x INTEGER, y INTEGER, z INTEGER, v INTEGER, who INTEGER, at INTEGER, PRIMARY KEY (x, y, z)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS chests (cell TEXT PRIMARY KEY, who INTEGER, body TEXT) WITHOUT ROWID;
    `);
  }

  override async fetch(request: Request): Promise<Response> {
    this.#name = new URL(request.url).searchParams.get('world') ?? '';
    const { 0: theirs, 1: ws } = new WebSocketPair();
    ws.accept();
    ws.binaryType = 'arraybuffer';
    this.#greet(ws);
    return new Response(null, { status: 101, webSocket: theirs });
  }

  /** The first word says who they are; then the game has them. */
  #greet(ws: WebSocket) {
    const { world, game } = this.#wake();
    const pipe = (): Pipe => ({ readyState: 'open', bufferedAmount: 0, binaryType: 'arraybuffer', onmessage: null, onclose: null, onopen: null, send: (data) => ws.send(data) });
    const safe = pipe(), fast = pipe();
    const link = game.makeLink({ safe, fast, end: () => { try { ws.close(1000); } catch { /* closed already */ } }, wired: () => true });
    link.every = 100;
    const late = setTimeout(() => link.close(), HELLO_MS);
    let second = 0, n = 0, over = 0;
    ws.addEventListener('message', ({ data }: MessageEvent) => {
      const now = Date.now();
      if (now - second > 1000) { over = n > MOST_A_SECOND ? over + 1 : 0; second = now; n = 0; }
      n += 1;
      this.#words += 1;
      const word = typeof data === 'string';
      if (over > 1 || n > MOST_A_SECOND * 6 || (word ? data.length > MAX_WORD : data.byteLength > MAX_STATE)) { link.close(); return; }
      if (n <= MOST_A_SECOND || word) (word ? safe : fast).onmessage?.({ data });
    });
    const gone = () => { clearTimeout(late); safe.readyState = fast.readyState = 'closed'; safe.onclose?.({}); if (!world.people()) this.#sleep(); };
    ws.addEventListener('close', gone);
    ws.addEventListener('error', gone);
    link.onMessage = (hello) => {
      link.onMessage = null;
      clearTimeout(late);
      const { who, card } = hello as { who?: unknown; card?: unknown };
      const person = typeof who === 'string' && /^[\w-]{16,64}$/.test(who) ? this.#person(who) : null;
      const no = !person || person.out > Date.now() ? 'full' : world.join(link, hello, { key: String(person.id), card, at: person.y === null ? null : { x: person.x!, y: person.y, z: person.z! } });
      if (!no) return;
      link.send({ t: 'no', why: no });
      setTimeout(() => link.close(), 500);
    };
  }

  #person(key: string) {
    const { sql } = this.ctx.storage;
    sql.exec('INSERT INTO people (key, seen) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET seen = excluded.seen', key, Date.now());
    return sql.exec<{ id: number; x: number | null; y: number | null; z: number | null; out: number }>('SELECT id, x, y, z, out FROM people WHERE key = ?', key).one();
  }

  /** The world, up and ticking. */
  #wake() {
    if (this.#world && this.#game) return { world: this.#world, game: this.#game };
    const { sql } = this.ctx.storage, now = Date.now();
    const kept = sql.exec<{ seed: number; state: string }>('SELECT seed, state FROM world').toArray()[0];
    const seed = kept?.seed ?? crypto.getRandomValues(new Uint32Array(1))[0] >>> 1;
    if (!kept) sql.exec('INSERT INTO world (id, seed, state) VALUES (1, ?, ?)', seed, '');
    let cells: Placed[] = [], chests: KeptChest[] = [];
    if (kept) {
      // Nobody new could build in a world that is full of what others left.
      if (sql.exec<{ n: number }>('SELECT count(*) AS n FROM cells').one().n > CROWDED_CELLS) sql.exec('DELETE FROM cells WHERE who IN (SELECT id FROM people WHERE seen < ?)', now - FORGOTTEN_MS);
      const all = sql.exec<{ x: number; y: number; z: number; v: number; who: number; at: number }>('SELECT * FROM cells').toArray();
      // A hole in the wild closes; one by something that stands, a cellar or a mine under a house, is somebody's.
      const built = new Set(all.filter((c) => c.v > 0).map((c) => `${c.x >> 3}_${c.z >> 3}`));
      const healed = all.filter((c) => c.v === 0 && now - c.at > HEALS_MS && ![-1, 0, 1].some((i) => [-1, 0, 1].some((j) => built.has(`${(c.x >> 3) + i}_${(c.z >> 3) + j}`))));
      for (const { x, y, z } of healed) sql.exec('DELETE FROM cells WHERE x = ? AND y = ? AND z = ?', x, y, z);
      const closed = new Set(healed);
      cells = all.filter((c) => !closed.has(c)).map((c) => [`${c.x}_${c.y}_${c.z}`, c.v, String(c.who)]);
      chests = sql.exec<{ cell: string; who: number; body: string }>('SELECT * FROM chests').toArray().map((c) => [c.cell, JSON.parse(c.body) as object, String(c.who)]);
    }
    const game = this.#game = newGame();
    const world = this.#world = game.openWorld(kept?.state ? { seed, cells, chests, ...JSON.parse(kept.state) as State } : null, seed);
    this.#savedAt = this.#toldAt = now;
    this.#clock = setInterval(() => {
      world.tick();
      const t = Date.now();
      if (t - this.#savedAt >= SAVE_MS) this.#save(t);
      if (t - this.#toldAt >= AWAKE_MS) { this.#toldAt = t; this.ctx.waitUntil(this.#tell(world.people())); }
    }, TICK_MS);
    return { world, game };
  }

  #save(now = Date.now()) {
    const world = this.#world, { sql } = this.ctx.storage;
    this.#savedAt = now;
    if (!world) return;
    const { cells, chests, state } = world.changes();
    this.ctx.storage.transactionSync(() => {
      for (const [key, v, who] of cells) {
        const [x, y, z] = key.split('_').map(Number);
        if (v === null) sql.exec('DELETE FROM cells WHERE x = ? AND y = ? AND z = ?', x, y, z);
        else sql.exec('INSERT OR REPLACE INTO cells VALUES (?, ?, ?, ?, ?, ?)', x, y, z, v, Number(who), now);
      }
      if (chests) {
        sql.exec('DELETE FROM chests');
        for (const [cell, body, who] of chests) sql.exec('INSERT INTO chests VALUES (?, ?, ?)', cell, Number(who), JSON.stringify(body));
      }
      for (const { key, x, y, z } of world.places()) sql.exec('UPDATE people SET x = ?, y = ?, z = ?, seen = ? WHERE id = ?', x, y, z, now, Number(key));
      sql.exec('UPDATE world SET state = ?', JSON.stringify(state));
    });
  }

  /** Nobody is here: what changed is kept, and the world stops until somebody comes. */
  #sleep() {
    if (!this.#world) return;
    this.#save();
    clearInterval(this.#clock);
    this.#clock = null;
    this.#world = this.#game = null;
    this.ctx.waitUntil(this.#tell(0));
  }

  /** The hall hears that this world was awake; when the day is used up, it says goodbye to all. */
  async #tell(people: number) {
    if (!this.#name) return;
    const words = this.#words;
    this.#words = 0;
    if (!await this.env.HALLS.get(this.env.HALLS.idFromName('open')).heard(this.#name, people, words)) this.#world?.close('spent');
  }
}
