// world.ts: one world open to whoever comes, in one place of Cloudflare's, awake while somebody is in it. The game itself is
// src/open/leader.ts; this holds the sockets, the clock it is ticked by, and what outlives a sleep.
import { DurableObject } from 'cloudflare:workers';
import newGame, { type Deeds, type KeptChest, type Pipe, type Placed, type State, type World as Game } from 'crafty-game';
import { A_HOUSE, AWAKE_MS, cost, HOUSE_USD, isOwn, PRICE, SEATS, STILL_MS, WORTH_A_ROW, type Use } from './budget.ts';
import { apart, blocksIn, COPY_AT_WAKE_MS, COPY_EVERY_MS, lostSince, pack, unpack, worthKeeping, type Copy, type Kept } from './copies.ts';
import { ENDS } from '../api/_coop/relayEnds.js';
import type { Env } from './env.ts';

const TICK_MS = 50, SAVE_MS = 8000, HELLO_MS = 10_000;
/** What was laid in a chest has left the bag: it is kept this soon, for a new version of the game ends this object without a word. */
const CHEST_MS = 3000;
/** Where everybody stands is written this often, and when they leave: it is a row for each. */
const PLACES_MS = 60_000;
const MAX_STATE = 2048;
/** The longest thing a player's page says: a wide footprint of cells is a fifth of it. */
const LONGEST = 64_000;
/** What one page may say, however it says it: so many words a second and as much again as this many seconds save up, and so many bytes.
 *  A page that plays says fifteen words, in its hardest fight thirty-five. Past it a page is shut. */
const WORDS_A_SECOND = 60, BYTES_A_SECOND = 40_000, SAVED_S = 10;
/** Sockets one world holds, those still at the door too. */
const SOCKETS = SEATS + 8;
/** A page that has not answered for so long no longer reads what it is sent, and it would pile up here. */
const DEAF_MS = 60_000;
/** A page whose hero neither moved nor looked about for so long has nobody at it, and it alone would keep this awake for the day's money. It goes by itself
 *  sooner (src/net/handsOff.ts), unless it is an old one or no page at all. */
const ASLEEP_MS = 20 * 60_000;
/** Whom so many players report within a day is put out for a day; an agent sooner. Only who has played a while here counts, and all
 *  behind one address count once: one person with three pages open puts nobody out. */
const REPORTS = 3, REPORTS_AGENT = 2, RAZED_MS = 60 * 60_000, DAY_MS = 86_400_000, KNOWN_MS = 5 * 60_000;
/** The most who were never here before that may come from one address in a day, and from one net, which phones of strangers may share: a new
 *  name brings new land with it (src/open/rules.ts). */
const NEW_A_HOUSE = 12, NEW_A_NET = 48;
/** An agent that asks nothing for so long has gone. */
const QUIET_MS = 3 * 60_000;
/** While only agents are in it, it is asked for this often, and tells the hall what it used at least this often. */
const UP_MS = 45_000, UNTOLD_MS = 30_000;
/** What a call of an agent's costs beside a page's words: a request is twenty of them. */
const A_CALL = 20;
/** When the hall has not heard for so long what is used here, nobody counts it: the world closes until it does. */
const UNHEARD_MS = 10 * 60_000;
/** A page that is told goodbye hangs up at once. One that says so many words more is cut off, which only the end of the whole object does, and
 *  whoever pays for it has had their part of the day: the others come in again a moment later. The count is written down so many at a time
 *  and before they are said, so that each time such a line wakes this object it counts for as many. While others play it is awake anyway, and such
 *  words are cheap and paid for: they are let go on with for longer than anybody would bother, or one line would be a way to send all others out. */
const LAST_WORDS = 500, LAST_WORDS_AMONG_OTHERS = 20_000, AT_A_TIME = 50;
/** Lines there may be, those told goodbye too: Cloudflare gives an object no more than 32,768, and then nobody could come in. */
const MOST_LINES = 1000;
/** Beats a page may still have to answer: one that answers what it was not asked has not read a word. */
const BEATS = 90;
/** A hole nobody built by closes again after this long. */
const HEALS_MS = 3 * 86_400_000;
/** A world this full lets go of what those built who have not been back for so long; of who hardly played, sooner. */
const CROWDED_CELLS = 40_000, FORGOTTEN_MS = 30 * 86_400_000, UNKNOWN_MS = 550 * 86_400_000, PASSED_BY_MS = 86_400_000, PLAYED_MS = 10 * 60_000;

/** Whom the starter of a village put out stays out; and how often in a day they may go back to a copy of it, for all of it is written anew. */
const FOR_GOOD = Date.UTC(9999, 0), BACKS_A_DAY = 4;
/** When each copy was taken, and under which name it lies; the newest first. */

/** Who sends an agent: what its body goes by here, its key's name, who pays for it, and the home of who owns it. */
export interface Player { key: string; card: unknown; slip: string; payer?: string; deeds?: Deeds; home?: string }
/** Somebody as the table has them. */
type Row = { id: number; x: number | null; y: number; z: number; out: number; played: number };
/** What a socket keeps while this object is away: who pays for it, and how much it has said since its goodbye, at most. */
interface Line { payer: string; said: number }
/** One page's socket. */
interface Caller { /** The link they came by, to a village. */ by: string | null; safe: Pipe; fast: Pipe; link: { close(): void }; house: string; payer: string; keeper: boolean; key: string | null; came: number; words: number; bytes: number; at: number; beats: Set<string>; answered: number; /** How their hero stands, and since when. */ pose: string; since: number }

export class World extends DurableObject<Env> {
  #game: ReturnType<typeof newGame> | null = null;
  #world: Game | null = null;
  #clock: ReturnType<typeof setInterval> | null = null;
  #callers = new Map<WebSocket, Caller>();
  /** The agents in it: when each last asked for something, the name of its key, who pays for it, and what it does here. */
  #agents = new Map<string, { at: number; slip: string; payer: string; home: string; body: ReturnType<Game['body']> }>();
  #savedAt = 0;
  #placedAt = 0;
  #name = '';
  /** Used since the hall was last told, when that was, and when it last heard. */
  #use = { ms: 0, words: 0, rows: 0, reads: 0, asks: 0 };
  #toldAt = 0;
  #heardAt = 0;
  /** What the hall was told and did not hear; who owes it is known already. */
  #unheard: { use: Use; byAgents: number } = { use: {}, byAgents: 0 };
  /** Awake, which costs, world or no world: a socket that says nothing keeps this up too. */
  #up = false;
  /** Of that, dollars, what each payer did by itself (cloud/hall.ts purseOf); the seats each had since; and what each owes that was not worth a row yet. */
  #did: Record<string, number> = {};
  #sat: Record<string, number> = {};
  /** The agents that were here since. */
  #ran = new Set<string>();
  #owes: Record<string, number> = {};
  #calls = new Map<string, { left: number; at: number }>();
  /** What each line said that had been told goodbye. */
  #after = new Map<WebSocket, number>();
  #soon: ReturnType<typeof setTimeout> | null = null;
  #lookedAt = 0;
  #failed = 0;
  /** It did not open with what is kept beside its land and its houses: the next time it opens without. */
  #bare = false;
  /** Friends' own (Hall.own): all of it is everybody's who comes. */
  get #own() { return isOwn(this.#name); }
  /** Not known till it has counted. */
  #crowded: boolean | undefined;
  /** A copy is being packed, or gone back to. */
  #copying = false;
  /** Everybody was told goodbye. */
  #ending = false;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS world (id INTEGER PRIMARY KEY CHECK (id = 1), seed INTEGER, state TEXT);
      CREATE TABLE IF NOT EXISTS people (id INTEGER PRIMARY KEY, key TEXT UNIQUE, x REAL, y REAL, z REAL, seen INTEGER, played INTEGER DEFAULT 0, out INTEGER DEFAULT 0);
      CREATE TABLE IF NOT EXISTS cells (x INTEGER, y INTEGER, z INTEGER, v INTEGER, who INTEGER, at INTEGER, PRIMARY KEY (x, y, z)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS chests (cell TEXT PRIMARY KEY, who INTEGER, body TEXT) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS owners (who INTEGER PRIMARY KEY, home TEXT);
      CREATE TABLE IF NOT EXISTS reports (by INTEGER, house INTEGER, of INTEGER, at INTEGER, PRIMARY KEY (by, of)) WITHOUT ROWID;
    `);
  }

  /** Every question to the storage goes by here: a row is paid for, written or read. */
  #sql<T extends Record<string, SqlStorageValue>>(sql: string, ...values: (string | number | null)[]): T[] {
    const cursor = this.ctx.storage.sql.exec<T>(sql, ...values), rows = cursor.toArray();
    this.#use.rows += cursor.rowsWritten;
    this.#use.reads += cursor.rowsRead;
    return rows;
  }
  /** What is kept beside the tables, counted too. */
  #keep(key: string, value: unknown) { this.#use.rows += 1; this.ctx.storage.kv.put(key, value); }
  /** What `act` uses is this payer's own doing. */
  #by<T>(payer: string | undefined, act: () => T): T {
    const was = cost(this.#use), result = act();
    if (payer !== undefined) this.#does(payer, cost(this.#use) - was);
    return result;
  }
  #does(payer: string, usd: number) { this.#did[payer] = (this.#did[payer] ?? 0) + usd; }
  async #alarmAt(at: number) { this.#use.rows += 1; await this.ctx.storage.setAlarm(at); }

  /* ---------- the sockets ---------- */

  override async fetch(request: Request): Promise<Response> {
    const { searchParams: asked } = new URL(request.url);
    this.#rise(asked.get('world') ?? '');
    if (this.#own && this.ctx.storage.kv.get('starter') === undefined) this.ctx.waitUntil(this.#alarmBy(Date.now() + DAY_MS));
    const house = request.headers.get('x-house') ?? '', same = [...this.#callers.values()].filter((c) => c.house === house).length;
    if (this.#ending || this.#callers.size >= SOCKETS || (same >= A_HOUSE && this.env.CROWD !== 'yes')) {
      this.#tell(); // the hall counted them as here
      return new Response(null, { status: 503 });
    }
    const lines = this.ctx.getWebSockets();
    if (lines.length > MOST_LINES) { void this.#cut(mostOf(lines)); return new Response(null, { status: 503 }); }
    const { 0: theirs, 1: ws } = new WebSocketPair();
    this.ctx.acceptWebSocket(ws); // so that the object may be put away once nobody is here
    const payer = request.headers.get('x-payer') ?? '';
    ws.serializeAttachment({ payer, said: 0 } satisfies Line);
    this.#greet(ws, house, payer, request.headers.get('x-keeper') === 'yes', asked.get('link'));
    return new Response(null, { status: 101, webSocket: theirs });
  }

  #rise(name: string) {
    this.#use.asks += 1;
    this.#name = name;
    if (this.ctx.storage.kv.get('name') !== name) this.#keep('name', name); // an alarm says nothing of whose it is
    if (this.#up) return;
    this.#up = true;
    this.#toldAt = this.#heardAt = Date.now();
    const left = this.ctx.storage.kv.get<{ owes: Record<string, number>; unheard: { use: Use; byAgents: number } }>('unpaid'); // from before this object was cut
    if (left) { this.#owes = left.owes; this.#unheard = left.unheard; this.#use.rows += 1; this.ctx.storage.kv.delete('unpaid'); }
  }

  /** The first word says who they are; then the game has them. The world wakes for nobody before. */
  #greet(ws: WebSocket, house: string, payer: string, keeper: boolean, by: string | null) {
    const game = this.#game ??= newGame(), now = Date.now(), beats = new Set<string>();
    const pipe = (): Pipe => ({ readyState: 'open', bufferedAmount: 0, binaryType: 'arraybuffer', onmessage: null, onclose: null, onopen: null, send: (data) => {
      if (typeof data === 'string' && data[0] === 'p') {
        // Ten decimals more, which nobody guesses who has not read them.
        data = `${data.slice(0, 20)}${data.includes('.') ? '' : '.'}${String(crypto.getRandomValues(new Uint32Array(1))[0]).padStart(10, '0')}`;
        beats.add(data.slice(1)); for (const b of beats) if (beats.size > BEATS) beats.delete(b); else break;
      }
      ws.send(data);
    } });
    const safe = pipe(), fast = pipe();
    const link = game.makeLink({ safe, fast, end: () => this.#gone(ws), wired: () => true, longest: LONGEST });
    link.every = 100;
    const caller: Caller = { by, safe, fast, link, house, payer, keeper, key: null, came: now, words: WORDS_A_SECOND * SAVED_S, bytes: BYTES_A_SECOND * SAVED_S, at: now, beats, answered: now, pose: '', since: now };
    this.#callers.set(ws, caller);
    this.#sat[payer] = Math.max(this.#sat[payer] ?? 0, this.#seats('payer', true)[payer]);
    setTimeout(() => { if (!caller.key) link.close(); }, HELLO_MS);
    link.onMessage = (hello) => {
      link.onMessage = null;
      const { who, card } = hello as { who?: unknown; card?: unknown };
      const mine = typeof who === 'string' && /^(?!agent-|gone-)[\w-]{16,64}$/.test(who) ? who : null;
      const was = mine === null ? undefined : this.#sql<Row>('SELECT id, x, y, z, out, played FROM people WHERE key = ?', mine)[0];
      // A village's newest link is good for all, an older one for who started it and who has played there: not for a second device whose one look in it was for the day its
      // player is put out.
      const known = !!was && (was.played >= PLAYED_MS || this.ctx.storage.kv.get('starter') === String(was.id)), stale = this.#own && !known && by !== this.#link(), out = this.#own && !!was && was.out > now;
      const may = mine !== null && !stale && (was ? was.out <= Date.now() : this.#mayBeNew(caller, now));
      // They are here now: to wake a crowded world takes away what those built who have not been back.
      const world = may ? this.#by(payer, () => { if (was) this.#sql('UPDATE people SET seen = ? WHERE id = ?', now, was.id); return this.#wakes(); }) : null;
      const no = world ? world.refuses(hello, was && String(was.id)) : out ? 'removed' : stale ? 'gone' : 'full';
      if (no || mine === null || !world) {
        link.send({ t: 'no', why: no, ...(!this.#own && { name: this.#name }) }); // a village's name is the way into it, and this one may be somebody else's yet
        setTimeout(() => link.close(), 500);
        return;
      }
      if (!was) { this.#sql('INSERT INTO people (key, seen) VALUES (?, ?)', mine, now); this.#isNew(caller, now); }
      caller.key = String(was?.id ?? this.#sql<{ id: number }>('SELECT id FROM people WHERE key = ?', mine)[0].id);
      if (this.#own && !was && this.ctx.storage.kv.get('starter') === undefined) this.#keep('starter', caller.key);
      world.join(link, { key: caller.key, card, at: was && was.x !== null ? { x: was.x, y: was.y, z: was.z } : null, world: (this.#own && this.#link()) || this.#name, played: was?.played ?? 0, home: payer, keeper, ...(this.#own && this.ctx.storage.kv.get('starter') === caller.key && { copies: this.#copyList() }) });
      if (this.#own && !this.#link()) this.ctx.waitUntil(this.#newLink(null)); // there was none to be had
      this.#mark(payer, now); // a mark of a household is kept for a day, and from now something sees to that
      this.#tell();
    };
  }

  override webSocketMessage(ws: WebSocket, data: string | ArrayBuffer) {
    const c = this.#callers.get(ws);
    if (!c) { this.#deaf(ws); return; }
    const now = Date.now(), word = typeof data === 'string', size = word ? data.length : data.byteLength, s = Math.max(0, now - c.at) / 1000;
    this.#use.words += 1;
    this.#does(c.payer, PRICE.words);
    c.at = now;
    c.words = Math.min(WORDS_A_SECOND * SAVED_S, c.words + s * WORDS_A_SECOND) - 1;
    c.bytes = Math.min(BYTES_A_SECOND * SAVED_S, c.bytes + s * BYTES_A_SECOND) - size;
    if (c.words < 0 || c.bytes < 0 || size > (word ? LONGEST : MAX_STATE)) { c.link.close(); return; }
    if (word && data[0] === 'q' && c.beats.delete(data.slice(1))) c.answered = now; // the echo of a beat (net/link.ts)
    try { (word ? c.safe : c.fast).onmessage?.({ data }); } catch (err) { console.warn('a page was let go', err); c.link.close(); }
  }
  override webSocketClose(ws: WebSocket) { this.#after.delete(ws); this.#callers.get(ws)?.link.close(); }
  override webSocketError(ws: WebSocket) { this.#after.delete(ws); this.#callers.get(ws)?.link.close(); }

  /** A word on a line that is done with, or that is from before this object was moved or renewed: such a page comes in again. */
  #deaf(ws: WebSocket) {
    if (!this.#up) this.#rise(this.ctx.storage.kv.get<string>('name') ?? '');
    const { payer, said } = lineOf(ws), n = (this.#after.get(ws) ?? said) + 1;
    this.#use.words += 1;
    this.#does(payer, PRICE.words);
    this.#sat[payer] ||= 1; // it keeps this up like anybody who is here
    if (n > said) { shut(ws); ws.serializeAttachment({ payer, said: n - 1 + AT_A_TIME } satisfies Line); }
    this.#after.set(ws, n);
    if (n >= LAST_WORDS_AMONG_OTHERS || (n >= LAST_WORDS && ![...this.#callers.values()].some((c) => c.key))) void this.#cut(payer);
    if (!this.#soon) this.#soon = setTimeout(() => { this.#soon = null; this.#rest(); }, 1000);
  }
  /** The end of this object, which cuts every line there is to it. `payer`, who held one, has had their part of the day by that, so one
   * household does it to a world once a day; the others are told to come again. */
  async #cut(payer = '') {
    if (this.#ending) return;
    this.#ending = true;
    console.warn('a line was held after its goodbye', { world: this.#name });
    if (payer) this.#owes[payer] = this.#own ? HOUSE_USD.villages : HOUSE_USD.worlds;
    try {
      this.#agentsOut();
      for (const [ws, c] of [...this.#callers]) { shut(ws, ENDS.again); c.link.close(); }
      await this.#rest();
    } finally {
      if (Object.keys(this.#owes).length || this.#unheard.byAgents || Object.keys(this.#unheard.use).length) this.ctx.storage.kv.put('unpaid', { owes: this.#owes, unheard: this.#unheard }); // the hall did not hear it
      this.ctx.abort('a line was held after its goodbye');
    }
  }

  /** A socket is done with, whoever ended it and whatever its page still says. */
  #gone(ws: WebSocket) {
    const c = this.#callers.get(ws);
    if (!c) return;
    this.#callers.delete(ws);
    c.safe.readyState = c.fast.readyState = 'closed';
    if (c.key) this.#place([c.key]);
    shut(ws);
    // After the game has let them go, which it does when this returns.
    queueMicrotask(() => { if (this.#here()) this.#tell(); else this.#rest(); });
  }

  /** One household as a number that says nothing of its address. What the number is made with is drawn anew after a day, and what was
   * counted by it goes with it. */
  #mark(house: string, now: number) {
    let salt = this.ctx.storage.kv.get<{ at: number; text: string }>('salt');
    if (!salt || now - salt.at >= DAY_MS) {
      this.#unsalt();
      this.#keep('salt', salt = { at: now, text: crypto.randomUUID() });
      this.ctx.waitUntil(this.#alarmBy(now + DAY_MS));
    }
    let n = 0x811c9dc5;
    for (const c of salt.text + house) n = Math.imul(n ^ c.charCodeAt(0), 0x01000193);
    return n >>> 0;
  }
  /** Nothing is left that was made from an address. */
  #unsalt() {
    for (const key of ['salt', 'barred', 'new']) { this.#use.rows += 1; this.ctx.storage.kv.delete(key); }
    if (!this.#world) this.#sql("UPDATE world SET state = json_set(state, '$.book.took', json('{}')) WHERE state LIKE '%\"took\"%'"); // while it is up #save sees to it
    this.#sql('DELETE FROM reports');
  }
  /** Whether somebody who was never here may come from there. A new name costs nothing: so many in a day, and none until the day is over
   * once somebody was put out who came from that net. Who was here before comes and goes. */
  #mayBeNew({ house, payer }: Caller, now: number) {
    if (this.env.CROWD === 'yes') return true;
    const its = this.#mark(house, now), net = this.#mark(payer, now), { kv } = this.ctx.storage, all = kv.get<Record<number, number>>('new') ?? {};
    return !(kv.get<number[]>('barred') ?? []).includes(net) && (all[its] ?? 0) < NEW_A_HOUSE && (all[net] ?? 0) < NEW_A_NET;
  }
  #isNew({ house, payer }: Caller, now: number) {
    if (this.env.CROWD === 'yes') return;
    const marks = [...new Set([this.#mark(house, now), this.#mark(payer, now)])], all = this.ctx.storage.kv.get<Record<number, number>>('new') ?? {};
    this.#keep('new', { ...all, ...Object.fromEntries(marks.map((n) => [n, (all[n] ?? 0) + 1])) });
  }
  /* ---------- a village's own ---------- */

  /** The link by which somebody new comes in; '' while there is none. */
  #link() { return this.ctx.storage.kv.get<string>('link') ?? this.#name; }
  #copies() { return this.ctx.storage.kv.get<Kept[]>('copies') ?? []; }
  #copyList() { return this.#copies().map(({ at, n }): [number, number] => [at, n]); }
  /** What whoever started this village asked for. */
  async #wish({ by, y, of, n = 0 }: ReturnType<Game['wished']>[number], now: number) {
    if (!this.#own || this.ctx.storage.kv.get('starter') !== by) return;
    if (y === 'back') { await this.#goBack(by, n, now); return; }
    if (y === 'end') { await this.#goes(); return; }
    if (y === 'out' && of) {
      this.#place([of]);
      this.#sql('UPDATE people SET out = ? WHERE id = ?', FOR_GOOD, Number(of));
      this.#world?.remove(of);
    } else {
      // Whoever is not here now needs the new link too: one who took something down and left is in nobody's sight.
      const here = [by, ...(this.#world?.places() ?? []).map((p) => p.key)].map(Number);
      this.#sql(`UPDATE people SET key = 'gone-' || id, x = NULL WHERE out <= ? AND key NOT LIKE 'gone-%' AND id NOT IN (${here.join()})`, now);
    }
    this.#keep('link', ''); // first of all the old one: whom they put out does not come in by another name either
    await this.#newLink(by);
  }
  async #newLink(by: string | null) {
    const { kv } = this.ctx.storage, day = Math.floor(Date.now() / DAY_MS), payer = [...this.#callers.values()].find((c) => c.key === by)?.payer ?? '';
    let name: string | null = null;
    if (kv.get<number>('noLinks') !== day) {
      this.#use.asks += 1;
      try {
        name = await this.env.HALLS.get(this.env.HALLS.idFromName('open')).link(this.#name, payer);
        if (!name) this.#keep('noLinks', day);
      } catch (err) { console.error('the hall gave no link', err); }
    }
    if (!name) { if (by) this.#world?.say(by, 'coop.village.noLink', 'warn'); return; }
    this.#keep('link', name);
    this.#world?.renamed(name);
  }
  #stands(): Copy {
    return { cells: this.#sql<{ x: number; y: number; z: number; v: number; who: number; at: number }>('SELECT * FROM cells').map((c) => [c.x, c.y, c.z, c.v, c.who, c.at]),
      chests: this.#sql<{ cell: string; who: number; body: string }>('SELECT * FROM chests').map((c) => [c.cell, c.who, c.body]) };
  }
  /** `copy` is the newest from now on. The one they went back to last stays, whatever goes. */
  async #keepCopy(copy: Copy, at: number) {
    const { kv } = this.ctx.storage, before = this.#copies()[0], old = before && kv.get<Uint8Array>(before.key), packed = await pack(copy), lost = old ? await unpack(old).then((o) => lostSince(o, copy), () => 0) : 0;
    const was = this.#copies().map((c) => (c.key === before?.key ? { ...c, lost } : c)), key = `copy-${at}`;
    this.#keep(key, packed);
    const kept = worthKeeping([{ at, key, n: blocksIn(copy) }, ...was], kv.get<string>('good'));
    this.#keep('copies', kept);
    for (const c of was) if (!kept.some((k) => k.key === c.key)) { this.#use.rows += 1; kv.delete(c.key); }
    kv.delete('copying');
    this.#world?.copied(kv.get<string>('starter') ?? '', this.#copyList());
  }
  /** Nothing is copied that nobody changed: a few visits to what somebody took down must not push out how it stood before. */
  #copyWhenDue(now: number, after: number) {
    const { kv } = this.ctx.storage;
    if (!this.#own || this.#copying || now - (this.#copies()[0]?.at ?? 0) < after || !(kv.get('changed') || kv.get('copying'))) return;
    const copy = this.#stands();
    this.#copying = true;
    this.#use.rows += 1;
    kv.delete('changed');
    this.#keep('copying', true); // this place may end before the copy is written, and then it is still to be made
    this.ctx.waitUntil(this.#keepCopy(copy, now).catch((err) => { console.error('no copy was made', err); }).finally(() => { this.#copying = false; }));
  }
  /** All of it stands as in the copy of the hour `at` again. As it stood until now is a copy first, so that this can be taken back. Every page comes in anew. */
  async #goBack(by: string, at: number, now: number) {
    const { kv } = this.ctx.storage, copy = this.#copies().find((c) => c.at === at), day = Math.floor(now / DAY_MS), backs = kv.get<{ day: number; n: number }>('backs'), today = backs?.day === day ? backs.n : 0;
    const packed = copy && today < BACKS_A_DAY && !this.#copying ? kv.get<Uint8Array>(copy.key) : null;
    if (!packed) { this.#world?.say(by, 'coop.village.noBack', 'warn'); return; }
    this.#copying = true;
    try {
      const then = await unpack(packed);
      this.#save();
      this.#keep('good', copy!.key);
      await this.#keepCopy(this.#stands(), now);
      const world = this.#world;
      if (this.#ending || !world) return;
      this.#save();
      this.#place(null);
      const { gone, put } = apart(this.#stands().cells, then.cells);
      this.ctx.storage.transactionSync(() => {
        for (const [x, y, z] of gone) this.#sql('DELETE FROM cells WHERE x = ? AND y = ? AND z = ?', x, y, z);
        for (const c of put) this.#sql('INSERT OR REPLACE INTO cells VALUES (?, ?, ?, ?, ?, ?)', ...c);
        this.#sql('DELETE FROM chests');
        for (const c of then.chests) this.#sql('INSERT INTO chests VALUES (?, ?, ?)', ...c);
      });
      this.#keep('backs', { day, n: today + 1 });
      this.#drop(world); // what it still has in hand is of what stood until now: none of it is kept
    } catch (err) {
      console.error('a village did not go back', { world: this.#name }, err);
      this.#world?.say(by, 'coop.village.noBack', 'warn');
    } finally { this.#copying = false; }
  }
  /** The world ends here without another word to the storage; its pages come again, or are told that it is gone. */
  #drop(world: Game, gone = false) {
    if (this.#clock) clearInterval(this.#clock);
    this.#clock = this.#world = this.#game = null;
    if (gone) world.stop('gone');
    for (const [ws, c] of [...this.#callers]) { if (!gone) shut(ws, ENDS.again); c.link.close(); }
    if (!gone) world.stop('closed');
  }
  /** Nothing is left of this village: its links, its copies and all that stood there. The object ends with it, for its tables are made as one begins. */
  async #goes() {
    this.#ending = true;
    if (this.#world) this.#drop(this.#world, true);
    await this.#tell();
    try {
      await this.env.HALLS.get(this.env.HALLS.idFromName('open')).wentAway(this.#name);
      await this.ctx.storage.deleteAll();
    } catch (err) { this.#ending = false; throw err; }
    this.ctx.abort('a village went', { retryAlarm: false });
  }

  #report(by: string, of: string, now: number) {
    if (this.#own) return; // friends' own: who started it puts somebody out
    const caller = [...this.#callers.values()].find((c) => c.key === by), home = this.#homeOf(of);
    if (!caller) return;
    if (caller.keeper) { this.#putOut(of, now, true); return; }
    const played = this.#sql<{ played: number }>('SELECT played FROM people WHERE id = ?', Number(by))[0]?.played ?? 0;
    if (played + now - Math.max(this.#placedAt, caller.came) < KNOWN_MS && this.env.CROWD !== 'yes') return;
    const house = this.#mark(this.env.CROWD === 'yes' ? by : caller.payer, now);
    this.#sql('INSERT OR IGNORE INTO reports VALUES (?, ?, ?, ?)', Number(by), house, Number(of), now);
    this.#sql('DELETE FROM reports WHERE at < ?', now - DAY_MS);
    this.ctx.waitUntil(this.#alarmBy(now + DAY_MS + 1000));
    // Of an agent all that is said of its owner's others counts too: a key is made in a moment.
    const n = this.#sql<{ n: number }>('SELECT min(count(DISTINCT by), count(DISTINCT house)) AS n FROM reports WHERE of = ? OR of IN (SELECT who FROM owners WHERE home = ?)', Number(of), home)[0].n;
    if (n >= (home === null ? REPORTS : REPORTS_AGENT)) this.#putOut(of, now);
  }
  /** The mark of the home an agent is of, whether it is here or gone; null for a person. */
  #homeOf(key: string) { return this.#sql<{ home: string }>('SELECT home FROM owners WHERE who = ?', Number(key))[0]?.home ?? null; }
  /** Out for a day. By the word of who keeps this site (env KEEPER) all goes that they built. By three homes' (two, of an agent) only the blocks that
   * came in the hour before the first of them spoke, or since, and no more than three hours back: a word written in blocks goes with its writer, and three
   * phones can't take the house that a child has had since yesterday. Of an agent all goes, and all of its owner's others with it, in every world for the day. */
  #putOut(key: string, now: number, byKeeper = false) {
    const home = this.#homeOf(key);
    if (home !== null) { this.#agentsOfOut(home, key, now); return; }
    this.#place([key]);
    const caller = [...this.#callers.values()].find((c) => c.key === key);
    console.warn('somebody was put out', { world: this.#name, keeper: byKeeper });
    this.#sql('UPDATE people SET out = ? WHERE id = ?', now + DAY_MS, Number(key));
    const first = this.#sql<{ at: number | null }>('SELECT min(at) AS at FROM reports WHERE of = ?', Number(key))[0].at ?? now;
    this.#sql('DELETE FROM reports WHERE of = ?', Number(key));
    if (caller) {
      const net = this.#mark(caller.payer, now), all = this.ctx.storage.kv.get<number[]>('barred') ?? [];
      if (!all.includes(net)) this.#keep('barred', [...all, net].slice(-500));
    }
    this.#world?.remove(key);
    const world = this.#world;
    if (!world || byKeeper) { world?.raze(key); return; }
    const kept = new Map(this.#sql<{ x: number; y: number; z: number; at: number }>('SELECT x, y, z, at FROM cells WHERE who = ? AND v > 0', Number(key)).map((c) => [`${c.x}_${c.y}_${c.z}`, c.at])), since = Math.max(first - RAZED_MS, now - 3 * RAZED_MS);
    const fresh = world.changes().cells.filter(([k, v, who]) => who === key && v && !kept.has(k)).map(([k]) => k); // not kept yet
    world.raze(key, new Set([...fresh, ...[...kept].filter(([, at]) => at > since).map(([k]) => k)]));
  }

  #agentsOfOut(home: string, key: string, now: number) {
    const all = this.#sql<{ who: number }>('SELECT who FROM owners WHERE home = ?', home).map((r) => String(r.who));
    console.warn('an agent was put out', { world: this.#name, of: all.length });
    for (const k of new Set([key, ...all])) {
      this.#sql('UPDATE people SET out = ? WHERE id = ?', now + DAY_MS, Number(k));
      this.#sql('DELETE FROM reports WHERE of = ?', Number(k));
      this.#agentGone(k);
      this.#world?.raze(k);
    }
    this.#use.asks += 1;
    this.ctx.waitUntil(this.env.HALLS.get(this.env.HALLS.idFromName('open')).agentsOut(home).catch((err) => { console.error('the hall was not told', err); }));
  }

  /* ---------- an agent ---------- */

  /** An agent's hero does `order` here, coming in for it when it is not in yet, and the agent is told what is round it once that is done,
   * or after `ms`. `full`: there is no room for it here. */
  async agent(name: string, who: Player, order: { do?: string; owner?: boolean; forget?: boolean } | null, ms: number): Promise<object> {
    if (this.#ending) return { error: 'this world is closing: try again in a moment' };
    this.#rise(name);
    try { return await this.#agent(name, who, order, ms); } finally { this.#rest(); }
  }
  /** A key's calls, however many servers they come by: one and a half a second, and thirty saved up. */
  #mayCall(slip: string) {
    const now = Date.now(), was = this.#calls.get(slip), left = Math.min(30, (was?.left ?? 30) + (now - (was?.at ?? now)) / 1000 * 1.5);
    if (this.#calls.size > 200) this.#calls.clear();
    this.#calls.set(slip, { left: left < 1 ? left : left - 1, at: now });
    return left >= 1;
  }
  async #agent(name: string, { key: theirs, card, slip, payer = slip, deeds, home = `~${slip}` }: Player, order: { do?: string; owner?: boolean; forget?: boolean } | null, ms: number): Promise<object> {
    this.#ran.add(payer); // what this costs is an agent's to pay, whatever comes of it
    this.#use.words += A_CALL;
    this.#does(payer, A_CALL * PRICE.words);
    const was = this.#sql<Row>('SELECT id, x, y, z, out, played FROM people WHERE key = ?', `agent-${theirs}`)[0];
    const key = was && String(was.id);
    // Its owner's word waits for nothing.
    if (!order?.owner && was && was.out > Date.now()) return { error: 'people here had you sent out of the open worlds: not before tomorrow' };
    if (!order?.owner && !this.#mayCall(slip)) return { error: 'too fast: about one call a second' };
    if (order?.do === 'leave') {
      const story = key && this.#agents.get(key)?.body.story();
      if (key) this.#agentGone(key);
      if (was && order.forget) this.#sql("UPDATE people SET key = 'gone-' || id, x = NULL WHERE id = ?", was.id); // its player deleted the hero
      return { left: true, ...(story && { story }) };
    }
    if (!key || !this.#agents.has(key)) {
      // It comes in: is there room in the day for it, and does its key still stand?
      this.#by(payer, () => { this.#use.asks += 3; this.#use.rows += 3; }); // with what the hall writes of it
      const [may, stands] = await Promise.all([this.env.HALLS.get(this.env.HALLS.idFromName('open')).agentMay(name, payer, home), this.env.SLIPS.get(this.env.SLIPS.idFromName(slip)).read()]);
      if (!stands) return { error: 'this key is no longer good' };
      if (!may || this.#ending) return { full: true };
    }
    const world = this.#by(payer, () => { if (was) this.#sql('UPDATE people SET seen = ? WHERE id = ?', Date.now(), was.id); return this.#wakes(); });
    if (!world?.room(key, true) || ([...this.#agents].some(([k, a]) => a.home === home && k !== key))) return { full: true };
    if (!was) this.#sql('INSERT OR IGNORE INTO people (key, seen) VALUES (?, ?)', `agent-${theirs}`, Date.now()); // an assistant may call two tools at once
    const mine = key ?? String(this.#sql<{ id: number }>('SELECT id FROM people WHERE key = ?', `agent-${theirs}`)[0].id);
    if (this.#homeOf(mine) !== home) this.#sql('INSERT OR REPLACE INTO owners VALUES (?, ?)', Number(mine), home);
    const body = world.body({ key: mine, owner: home, card, deeds, at: was && was.x !== null ? { x: was.x, y: was.y, z: was.z } : null, played: was?.played ?? 0, home: '' });
    const came = !this.#agents.has(mine);
    this.#agents.set(mine, { at: Date.now(), slip, payer, home, body });
    if (came || Date.now() - this.#toldAt > UNTOLD_MS) this.#tell();
    if (came) await this.#by(payer, () => this.#alarmAt(Date.now() + UP_MS));
    const result = order ? body.take(order) : null, until = Date.now() + ms;
    const here = () => this.#agents.has(mine) && this.#world === world;
    while (result && 'started' in result && !body.idle() && Date.now() < until && here()) await new Promise((done) => { setTimeout(done, 100); });
    if (!here()) return { error: 'you left the world' };
    this.#agents.set(mine, { at: Date.now(), slip, payer, home, body });
    return { ...(result && { result }), ...body.look(), deeds: body.deeds() };
  }
  /** No later than `at`. */
  async #alarmBy(at: number) { const is = await this.ctx.storage.getAlarm(); if (is === null || is > at) await this.#alarmAt(at); }
  /** An agent asks minutes apart, and what nobody asks anything of may be put away with all that is in it: this asks. And nothing is kept
   * for longer than it says: a report for its day, somebody who came once for a month. */
  override async alarm() {
    const now = Date.now(), { kv } = this.ctx.storage, name = kv.get<string>('name');
    if (name) this.#rise(name);
    const salt = kv.get<{ at: number }>('salt');
    if (salt && now - salt.at >= DAY_MS) this.#unsalt();
    if (await this.#passes(now)) return;
    const up = !!this.#world; // it shows what it has, whatever goes from the tables: that waits until it sleeps
    if (!up) this.#forget(now);
    if (this.#agents.size) { await this.#alarmAt(now + UP_MS); return; }
    const next = Math.min(salt && now - salt.at < DAY_MS ? salt.at + DAY_MS : Infinity, this.#next());
    if (next < Infinity) await this.#alarmBy(Math.max(next, now + (up ? 60 * 60_000 : 1000)));
    this.#rest();
  }
  /** When the next of who was here is to be forgotten: who built something that stands, much later. A look at them all, once a day at most. */
  #next() {
    if (this.#own) return (this.#lastSeen() ?? Date.now() + DAY_MS - UNKNOWN_MS) + UNKNOWN_MS + 1000;
    const { gone, unknown } = this.#sql<{ gone: number | null; unknown: number | null }>("SELECT min(CASE WHEN id IN (SELECT who FROM cells UNION SELECT who FROM chests) THEN NULL ELSE seen END) AS gone, min(seen) AS unknown FROM people WHERE key NOT LIKE 'gone-%'")[0];
    if (unknown === null) return Infinity;
    return Math.max((this.ctx.storage.kv.get<number>('forgot') ?? 0) + DAY_MS, Math.min((gone ?? Infinity) + FORGOTTEN_MS, unknown + UNKNOWN_MS)) + 1000;
  }
  #lastSeen() { return this.#sql<{ at: number | null }>('SELECT max(seen) AS at FROM people')[0].at; }
  /** A village that nobody came to for a year and a half goes, with all that is in it; one that nobody ever got into, after a day. */
  async #passes(now: number) {
    if (!this.#own || this.#here() || now - (this.#lastSeen() ?? 0) < UNKNOWN_MS) return false;
    await this.#goes();
    return true;
  }
  /** All of them at once; the world hears nothing of it, for it ends. */
  #agentsOut() { this.#place([...this.#agents.keys()]); for (const a of this.#agents.values()) this.#deedsOf(a); this.#agents.clear(); }
  /** What it did since it was last told goes with it. */
  #deedsOf({ slip, payer, body }: { slip: string; payer: string; body: ReturnType<Game['body']> }) {
    this.#use.asks += 1;
    this.#use.rows += 1;
    this.#does(payer, PRICE.asks + PRICE.rows);
    this.ctx.waitUntil(this.env.SLIPS.get(this.env.SLIPS.idFromName(slip)).mend({ deeds: body.deeds() }).catch(() => {}));
  }
  #agentGone(key: string) {
    const was = this.#agents.get(key);
    if (!was) return;
    this.#deedsOf(was);
    this.#agents.delete(key);
    this.#place([key]);
    this.#world?.remove(key);
    if (!this.#here()) this.#rest();
  }

  /* ---------- the world ---------- */

  /** Who has not been here for long is forgotten, once a day; what they built, if it stands, is then nobody's. */
  #forget(now: number) {
    if (now - (this.ctx.storage.kv.get<number>('forgot') ?? 0) < DAY_MS) return false;
    this.#keep('forgot', now);
    if (!this.#own) this.#sql('DELETE FROM people WHERE seen < ? AND id NOT IN (SELECT who FROM cells) AND id NOT IN (SELECT who FROM chests)', now - FORGOTTEN_MS);
    this.#sql("UPDATE people SET key = 'gone-' || id, x = NULL WHERE seen < ? AND key NOT LIKE 'gone-%'", now - UNKNOWN_MS);
    this.#sql("DELETE FROM owners WHERE who NOT IN (SELECT id FROM people WHERE key LIKE 'agent-%')");
    // Nobody new could build in a world that is full of what others left.
    const count = () => this.#sql<{ n: number }>('SELECT count(*) AS n FROM cells')[0].n > CROWDED_CELLS;
    if ((this.#crowded = count()) && !this.#own) { this.#sql('DELETE FROM cells WHERE who IN (SELECT id FROM people WHERE seen < ? OR (seen < ? AND played < ?))', now - FORGOTTEN_MS, now - PASSED_BY_MS, PLAYED_MS); this.#crowded = count(); }
    return true;
  }

  /** The world, or null when it can not open: whoever asks is sent to another then, as if it were full. */
  #wakes() {
    try { return this.#wake().world; } catch (err) {
      console.error('a world did not open', { world: this.#name, bare: this.#bare }, err);
      if (this.#clock) clearInterval(this.#clock);
      this.#clock = this.#world = this.#game = null;
      return null;
    }
  }
  /** The world, up and ticking. */
  #wake() {
    if (this.#world && this.#game) return { world: this.#world, game: this.#game };
    const now = Date.now();
    this.#savedAt = this.#placedAt = now;
    const kept = this.#sql<{ seed: number; state: string }>('SELECT seed, state FROM world')[0];
    const game = this.#game ??= newGame(), seed = kept?.seed ?? game.mintWorldSeed(); // as a page draws one: carved mountains, and the whole story in reach
    if (!kept) this.#sql('INSERT INTO world (id, seed, state) VALUES (1, ?, ?)', seed, '');
    let cells: Placed[] = [], chests: KeptChest[] = [];
    if (kept) {
      this.#copyWhenDue(now, COPY_AT_WAKE_MS); // before anybody changes anything more
      const swept = this.#forget(now), all = this.#sql<{ x: number; y: number; z: number; v: number; who: number; at: number }>('SELECT * FROM cells');
      // A hole in the wild closes; one by something that stands, a cellar or a mine under a house, is somebody's.
      const built = new Set(all.filter((c) => c.v > 0).map((c) => `${c.x >> 3}_${c.z >> 3}`));
      const healed = all.filter((c) => !this.#own && c.v === 0 && now - c.at > HEALS_MS && ![-1, 0, 1].some((i) => [-1, 0, 1].some((j) => built.has(`${(c.x >> 3) + i}_${(c.z >> 3) + j}`))));
      for (const { x, y, z } of healed) this.#sql('DELETE FROM cells WHERE x = ? AND y = ? AND z = ?', x, y, z);
      const closed = new Set(healed);
      cells = all.filter((c) => !closed.has(c)).map((c) => [`${c.x}_${c.y}_${c.z}`, c.v, String(c.who)]);
      let rows = this.#sql<{ cell: string; who: number; body: string }>('SELECT * FROM chests');
      if (swept) { // a chest goes with its cell
        const stands = new Set(cells.map(([k]) => k));
        for (const { cell } of rows) if (!stands.has(cell)) this.#sql('DELETE FROM chests WHERE cell = ?', cell);
        rows = rows.filter(({ cell }) => stands.has(cell));
      }
      chests = rows.flatMap((c): KeptChest[] => { try { return [[c.cell, JSON.parse(c.body) as object, String(c.who)]]; } catch (err) { console.error('a chest is not to be read', { world: this.#name, cell: c.cell }, err); return []; } });
    }
    this.#crowded = cells.length > CROWDED_CELLS;
    let state: State | null = null;
    try { state = kept?.state ? (this.#bare ? {} : JSON.parse(kept.state)) as State : null; } catch (err) { console.error('its state is not to be read', { world: this.#name }, err); this.#bare = true; state = {} as State; }
    if (this.#bare && kept) this.#keep('spoilt', kept.state); // for who looks into it: the next save writes over it
    if (state?.unseen?.length || state?.hides?.length) { // somebody new may have the number of one who was forgotten
      const known = new Set(this.#sql<{ id: number }>('SELECT id FROM people').map((p) => String(p.id)));
      for (const what of ['unseen', 'hides'] as const) state[what] = (state[what] ?? []).filter(([by]) => known.has(by)).map(([by, of]) => [by, of.filter((o) => o[0] === '~' || known.has(o))]);
    }
    let world;
    try { world = this.#world = game.openWorld(state && { seed, cells, chests, owners: this.#sql<{ who: number; home: string }>('SELECT who, home FROM owners').map((o): [string, string] => [String(o.who), o.home]), ...state }, seed, this.#own); } catch (err) { this.#bare = true; throw err; }
    this.#bare = false;
    this.#clock = setInterval(() => this.#beat(), TICK_MS);
    return { world, game };
  }

  #beat() {
    const now = Date.now();
    try { this.#world?.tick(); this.#failed = 0; } catch (err) {
      if (!this.#failed) console.error('a tick failed', err);
      if ((this.#failed += 1) > 100) { this.#end('closed'); return; } // five seconds of nothing else: it starts again from what is kept
    }
    if (now - this.#savedAt >= (this.#world?.stowed() ? CHEST_MS : SAVE_MS)) this.#save(now);
    if (now - this.#toldAt >= AWAKE_MS) this.#tell();
    if (now - this.#lookedAt < 1000) return;
    this.#lookedAt = now;
    for (const r of this.#world?.reported() ?? []) this.#report(r.by, r.of, now);
    for (const w of this.#world?.wished() ?? []) this.ctx.waitUntil(this.#wish(w, now));
    for (const [key, { at }] of this.#agents) if (now - at > QUIET_MS) this.#agentGone(key);
    const poses = new Map(this.#world?.places().map((p) => [p.key, [p.x, p.y, p.z, p.looks].map((v) => v.toFixed(1)).join()]));
    for (const c of [...this.#callers.values()]) {
      if (now - c.answered > DEAF_MS) { c.link.close(); continue; }
      const pose = poses.get(c.key ?? '') ?? '';
      if (pose !== c.pose) { c.pose = pose; c.since = now; } else if (c.key && now - c.since > ASLEEP_MS) this.#world?.remove(c.key, 'idle');
    }
  }

  #save(now = Date.now()) {
    const world = this.#world;
    this.#savedAt = now;
    if (!world) return;
    try {
      const { cells, chests, state } = world.changes();
      this.ctx.storage.transactionSync(() => {
        const payers = new Map([...this.#callers.values()].map((c) => [c.key, c.payer]));
        for (const [key, v, who] of cells) this.#by(this.#agents.get(who)?.payer ?? payers.get(who), () => {
          const [x, y, z] = key.split('_').map(Number);
          if (v === null) this.#sql('DELETE FROM cells WHERE x = ? AND y = ? AND z = ?', x, y, z);
          // A block that its own builder changes for another stays as old as it is (#putOut).
          else this.#sql('INSERT INTO cells VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (x, y, z) DO UPDATE SET v = excluded.v, who = excluded.who, at = CASE WHEN who = excluded.who AND v > 0 AND excluded.v > 0 THEN at ELSE excluded.at END', x, y, z, v, Number(who), now);
        });
        for (const [cell, body, who] of chests) this.#by(this.#agents.get(who)?.payer ?? payers.get(who), () => {
          if (!body) this.#sql('DELETE FROM chests WHERE cell = ?', cell);
          else this.#sql('INSERT OR REPLACE INTO chests VALUES (?, ?, ?)', cell, Number(who), JSON.stringify(body));
        });
        // The book holds marks of households. They are written down only while something sees to it that they go (#mark).
        const salted = this.ctx.storage.kv.get('salt') !== undefined;
        if (this.#own && cells.length + chests.length && !this.ctx.storage.kv.get('changed')) this.#keep('changed', true);
        this.#sql('UPDATE world SET state = ?', JSON.stringify(state, (k, v: unknown) => (k === 'took' && !salted ? {} : v)));
      });
      world.kept(); // else all of it is tried again
      this.#crowded = world.size() > CROWDED_CELLS;
      if (now - this.#placedAt >= PLACES_MS) { this.#place(null, now); this.#placedAt = now; this.#copyWhenDue(now, COPY_EVERY_MS); }
    } catch (err) { console.error('a save failed', err); }
  }
  /** Where they stand, of `keys` or of everybody. */
  #place(keys: string[] | null, now = Date.now()) {
    for (const { key, x, y, z } of this.#world?.places() ?? []) {
      if (keys && !keys.includes(key)) continue;
      const since = Math.max(this.#placedAt, [...this.#callers.values()].find((c) => c.key === key)?.came ?? this.#placedAt);
      this.#sql('UPDATE people SET x = ?, y = ?, z = ?, seen = ?, played = played + ? WHERE id = ?', x, y, z, now, Math.max(0, now - since), Number(key));
    }
  }

  #here() { return this.#callers.size > 0 || this.#agents.size > 0; }
  /** Put away, when nobody is here. */
  #rest(): Promise<void> {
    if (this.#here()) return Promise.resolve();
    this.#sleep();
    if (!this.#up) return Promise.resolve();
    const heard = this.#tell(STILL_MS);
    this.#up = false;
    return heard;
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
    this.ctx.waitUntil(this.#alarmBy(Date.now() + FORGOTTEN_MS));
  }
  /** Everybody out. */
  #end(why: 'spent' | 'closed') {
    this.#ending = true;
    this.#save();
    this.#world?.stop(why); // the word gets out first
    this.#agentsOut();
    setTimeout(() => { for (const c of [...this.#callers.values()]) c.link.close(); this.#rest(); this.#ending = false; }, 300);
  }

  /** How many seats each household, or payer, has here; `all`: those at the door too. */
  #seats(by: 'house' | 'payer' = 'house', all = false) { const out: Record<string, number> = {}; for (const c of this.#callers.values()) if (c.key || all) out[c[by]] = (out[c[by]] ?? 0) + 1; if (by === 'house') for (const { home } of this.#agents.values()) out[home] = (out[home] ?? 0) + 1; return out; }
  /** The open worlds are shut. */
  async close() { this.#use.asks += 1; if (this.#here() && !this.#ending) this.#end('closed'); }
  /** For the hall, which asks when this world looks full and has said nothing for a while. */
  async here() { this.#use.asks += 1; return { people: this.#world?.people() ?? 0, seats: this.#seats() }; }

  /** The hall hears who is here and what was used; when the day is used up, it is over for all, or for the address that used its part. */
  #tell(more = 0): Promise<void> {
    if (!this.#name) return Promise.resolve();
    const now = Date.now(), people = this.#world?.people() ?? 0, seats = this.#seats(), here = this.#seats('payer');
    this.#use.ms += (this.#up ? now - this.#toldAt : 0) + more;
    // Being here is shared by the people who were, or by the agents when none was; what somebody did is theirs.
    if (!Object.keys(this.#sat).length) for (const p of this.#ran) this.#sat[p] = 1;
    const mine = this.#use, did = this.#did, rest = Math.max(0, cost(mine) - Object.values(did).reduce((a, b) => a + b, 0)), sat = Object.values(this.#sat).reduce((a, b) => a + b, 0), paid: Record<string, number> = {};
    const use = sum(mine, this.#unheard.use);
    let { byAgents } = this.#unheard;
    this.#unheard = { use: {}, byAgents: 0 };
    for (const p of new Set([...Object.keys(did), ...Object.keys(this.#sat)])) {
      const usd = (did[p] ?? 0) + (sat ? rest * (this.#sat[p] ?? 0) / sat : 0);
      if (p) this.#owes[p] = (this.#owes[p] ?? 0) + usd;
      if (p.startsWith('agent ')) byAgents += usd;
    }
    for (const a of this.#agents.values()) here[a.payer] = 1;
    for (const [p, usd] of Object.entries(this.#owes)) if (usd >= WORTH_A_ROW || !here[p]) { paid[p] = usd; delete this.#owes[p]; }
    const told = { people, agents: this.#agents.size, ...(this.#crowded !== undefined && { crowded: this.#crowded }), alone: byAgents > 0 && Object.keys(this.#sat).every((p) => p.startsWith('agent ')), use, byAgents, seats, paid };
    this.#use = { ms: 0, words: 0, rows: 0, reads: 0, asks: 0 };
    this.#did = {};
    this.#sat = this.#seats('payer', true);
    this.#ran = new Set([...this.#agents.values()].map((a) => a.payer));
    this.#toldAt = now;
    const heard = this.env.HALLS.get(this.env.HALLS.idFromName('open')).heard(this.#name, told).then(({ on, over, out }) => {
      this.#heardAt = Date.now();
      if (!this.#here()) {
        // A line that wakes this place for nothing, when nobody pays for it any more. While others play it costs nothing but its words, and is counted.
        if ([...this.#after.keys()].some((ws) => !on || over.includes(lineOf(ws).payer))) void this.#cut();
        return;
      }
      if (!on) { this.#end('spent'); return; }
      if (on === 'people' && this.#agents.size === people) for (const key of [...this.#agents.keys()]) this.#agentGone(key);
      for (const c of [...this.#callers.values()]) if (c.key && over.includes(c.payer)) this.#world?.remove(c.key, 'used');
      for (const [key, a] of [...this.#agents]) if (over.includes(a.payer) || out.includes(a.home)) this.#agentGone(key);
    }, (err) => { // it hears it the next time
      console.error('the hall did not hear', err);
      this.#unheard = { use: sum(this.#unheard.use, use), byAgents: this.#unheard.byAgents + byAgents };
      for (const [p, usd] of Object.entries(paid)) this.#owes[p] = (this.#owes[p] ?? 0) + usd;
      if (Date.now() - this.#heardAt > UNHEARD_MS && this.#here()) this.#end('closed');
    });
    this.ctx.waitUntil(heard);
    return heard;
  }
}

const sum = (a: Use, b: Use): Use => Object.fromEntries((Object.keys(PRICE) as (keyof Use)[]).map((k) => [k, (a[k] ?? 0) + (b[k] ?? 0)]));
const shut = (ws: WebSocket, why = 1000) => { try { ws.close(why); } catch { /* closed already */ } };
const lineOf = (ws: WebSocket) => ws.deserializeAttachment() as Line;
/** Who pays for the most of them. */
function mostOf(lines: WebSocket[]) {
  const n = new Map<string, number>();
  for (const ws of lines) { const { payer } = lineOf(ws); n.set(payer, (n.get(payer) ?? 0) + 1); }
  return [...n].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
}
