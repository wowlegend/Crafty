// hero.ts: one player's saved hero: its saves, the passkeys and the codes that open it, who is signed in, and what was paid for it. No name, no e-mail, no
// address. What has not been opened for a year and a half is gone, what was played on one day only after three months, and what its player deletes is gone at once.
// One that something was paid for stays for ten years.
import { DurableObject } from 'cloudflare:workers';
import { A_HERO, BLOCK, dayOf } from './budget.ts';
import { BACK_DAYS, type Bought, type Came, type Sold } from '../src/data/shop.ts';
import type { Env } from './env.ts';

const HOUR_MS = 3_600_000, DAY_MS = 24 * HOUR_MS, FORGOTTEN_MS = 550 * DAY_MS;
/** One that was played on a single day and never again goes sooner: what is kept is paid for. */
const TRIED_MS = 90 * DAY_MS;
/** And one that somebody paid for is not forgotten because its player is away. */
const BOUGHT_MS = 3650 * DAY_MS;
/** The most payment pages a hero remembers that came to nothing. */
const TRIES = 20;
/** How long a sign-in lasts from its last use: longer than a school year. */
export const SIGNED_IN_S = 400 * 86_400;
const KEYS = 10, SESSIONS = 20, SHORT_CODES = 5;
/** Room for one that was played on a single day so far: its longest save, and those before it only while they fit beside it. */
const FIRST_DAY = A_HERO + Math.ceil(1_500_000 / BLOCK);
/** The longest save: a row holds two megabytes. */
export const LONGEST_SAVE = 1_500_000;
/** What cannot be taken back wants proof no older than this that whoever asks is the hero's own player: the passkey, or the long code. */
const PROVED_MS = 10 * 60_000;
/** A passkey made by somebody who came by a short code, which a child may have read out to anybody, proves nothing for so long: time
 * for the player to see it and turn it out. */
const NEW_KEY_MS = 7 * DAY_MS;

export interface Passkey { id: string; publicKey: ArrayBuffer; counter: number }
export interface Kept { slot: string; rev: number; at: number; body: string }
type Row = Record<string, SqlStorageValue>;
/** One payment: Stripe's name for its page and for the money, and what came of it. 'twice' is one that was paid when the thing was owned already: its money is on its
 *  way back. */
type Paid = { session: string; item: Sold; state: Came | 'twice'; at: number; url: string; intent: string };

export class Hero extends DurableObject<Env> {
  #sql = this.ctx.storage.sql;
  /** Whether there is a hero here. Nothing is written for whoever only knocks. */
  #is = this.#sql.exec("SELECT 1 FROM sqlite_master WHERE name = 'keys'").toArray().length > 0;

  #rows<T extends Row>(query: string, ...values: SqlStorageValue[]): T[] { return this.#is ? this.#sql.exec<T>(query, ...values).toArray() : []; }
  #opened() {
    const now = Date.now(), { kv } = this.ctx.storage, tried = dayOf(kv.get<number>('made') ?? 0) === dayOf(now);
    kv.put('till', Math.max(kv.get<number>('till') ?? 0, now + (this.#owns().length ? BOUGHT_MS : tried ? TRIED_MS : FORGOTTEN_MS)));
    return this.#tidy();
  }
  /** What is over goes: a short code after its minutes, a sign-in nobody used for its days. Then the next that will be over is waited for. */
  #tidy() {
    const now = Date.now(), over = now - SIGNED_IN_S * 1000;
    this.#sql.exec('DELETE FROM codes WHERE until > 0 AND until <= ?', now);
    this.#sql.exec('DELETE FROM sessions WHERE seen <= ?', over);
    const { code, seen } = this.#rows<{ code: number | null; seen: number | null }>('SELECT (SELECT min(until) FROM codes WHERE until > 0) AS code, (SELECT min(seen) FROM sessions) AS seen')[0];
    return this.ctx.storage.setAlarm(Math.min(this.ctx.storage.kv.get<number>('till') ?? now + FORGOTTEN_MS, code ?? Infinity, seen === null ? Infinity : seen + SIGNED_IN_S * 1000));
  }
  #hall() { return this.env.HALLS.get(this.env.HALLS.idFromName('open')); }

  /** A passkey more, or the first, which makes the hero. `slip` leads here by it; `by` is the sign-in that adds it. */
  async addKey(key: Passkey, slip: string, by: string | null): Promise<boolean> {
    if (!this.#is && (by || !await this.#hall().room(A_HERO))) return false;
    if (!this.#is) {
      this.#sql.exec(`
        CREATE TABLE keys (id TEXT PRIMARY KEY, publicKey BLOB, counter INTEGER, slip TEXT, proves INTEGER, made INTEGER) WITHOUT ROWID;
        CREATE TABLE sessions (hash TEXT PRIMARY KEY, seen INTEGER, proved INTEGER) WITHOUT ROWID;
        CREATE TABLE saves (slot TEXT PRIMARY KEY, rev INTEGER, at INTEGER, body TEXT) WITHOUT ROWID;
        CREATE TABLE codes (slip TEXT PRIMARY KEY, until INTEGER) WITHOUT ROWID;
      `);
      this.#is = true;
      this.ctx.storage.kv.put('blocks', A_HERO);
      this.ctx.storage.kv.put('made', Date.now()); // the first passkey says it no more once it is turned out
    }
    if (this.#rows('SELECT 1 FROM keys').length >= KEYS) return false;
    const now = Date.now();
    this.#sql.exec('INSERT INTO keys VALUES (?, ?, ?, ?, ?, ?)', key.id, key.publicKey, key.counter, slip, !by || await this.proved(by) ? now : now + NEW_KEY_MS, now);
    await this.#opened();
    return true;
  }
  async key(id: string): Promise<Passkey | null> { return this.#rows<{ id: string; publicKey: ArrayBuffer; counter: number }>('SELECT id, publicKey, counter FROM keys WHERE id = ?', id)[0] ?? null; }

  /* ---------- who is signed in ---------- */

  async #signIn(hash: string, proved: number) {
    this.#sql.exec('INSERT OR REPLACE INTO sessions VALUES (?, ?, ?)', hash, Date.now(), proved);
    this.#sql.exec('DELETE FROM sessions WHERE hash NOT IN (SELECT hash FROM sessions ORDER BY seen DESC LIMIT ?)', SESSIONS);
    await this.#opened();
  }
  /** By a passkey whose answer was checked. */
  async byKey(id: string, counter: number, hash: string) {
    const key = this.#rows<{ proves: number }>('SELECT proves FROM keys WHERE id = ?', id)[0], now = Date.now();
    if (!key) return false;
    this.#sql.exec('UPDATE keys SET counter = ? WHERE id = ?', counter, id);
    await this.#signIn(hash, key.proves <= now ? now : 0);
    return true;
  }
  /** By a code whose slip led here: the long one again and again, a short one once. */
  async byCode(slip: string, hash: string) {
    const code = this.#rows<{ until: number }>('SELECT until FROM codes WHERE slip = ?', slip)[0], now = Date.now();
    if (!code || (code.until && code.until < now)) return false;
    if (code.until) this.#sql.exec('DELETE FROM codes WHERE slip = ?', slip);
    await this.#signIn(hash, code.until ? 0 : now);
    return true;
  }
  /** Whether that sign-in stands; 'again' when its page is to be told so, that its cookie last. */
  async knows(hash: string): Promise<'yes' | 'again' | null> {
    const now = Date.now(), s = this.#rows<{ seen: number }>('SELECT seen FROM sessions WHERE hash = ?', hash)[0];
    if (!s || now - s.seen > SIGNED_IN_S * 1000) return null;
    if (now - s.seen < DAY_MS) return 'yes';
    this.#sql.exec('UPDATE sessions SET seen = ? WHERE hash = ?', now, hash);
    await this.#opened();
    return 'again';
  }
  async proved(hash: string) { return Date.now() - (this.#rows<{ proved: number }>('SELECT proved FROM sessions WHERE hash = ?', hash)[0]?.proved ?? 0) < PROVED_MS; }
  async signOut(hash: string) { this.#rows('DELETE FROM sessions WHERE hash = ?', hash); }

  /** A code leads here by `slip`, until `until`, or until the next such when there is no end to it. Answers the slips that no longer do. */
  async code(slip: string, until = 0): Promise<string[]> {
    if (!this.#is) return [];
    const old = until ? this.#rows<{ slip: string }>('SELECT slip FROM codes WHERE until > 0 ORDER BY until DESC LIMIT -1 OFFSET ?', SHORT_CODES - 1) : this.#rows<{ slip: string }>('SELECT slip FROM codes WHERE until = 0');
    for (const o of old) this.#sql.exec('DELETE FROM codes WHERE slip = ?', o.slip);
    this.#sql.exec('INSERT INTO codes VALUES (?, ?)', slip, until);
    if (until) await this.#tidy();
    return old.map((o) => o.slip);
  }
  /** The slip of the one agent that plays for this hero is `slip` from now, or none is. Answers the one it takes the place of. */
  async agent(slip: string | null): Promise<string | null> {
    const { kv } = this.ctx.storage, was = kv.get<string>('agent') ?? null;
    if (slip) kv.put('agent', slip); else kv.delete('agent');
    return was;
  }
  /** Everybody else out: every sign-in but `hash`, every code, its agent, and every passkey but `keep`. */
  async alone(hash: string, keep: string): Promise<string[]> {
    const gone = [...this.#rows<{ slip: string }>('SELECT slip FROM codes'), ...this.#rows<{ slip: string }>('SELECT slip FROM keys WHERE id != ?', keep)].map((r) => r.slip);
    const agent = await this.agent(null);
    if (agent) gone.push(agent);
    this.#sql.exec('DELETE FROM codes');
    this.#sql.exec('DELETE FROM keys WHERE id != ?', keep);
    this.#sql.exec('DELETE FROM sessions WHERE hash != ?', hash);
    return gone;
  }

  /* ---------- its saves ---------- */

  #last() { return this.#rows<{ rev: number; at: number }>("SELECT rev, at FROM saves WHERE slot = 'now'")[0] ?? { rev: 0, at: 0 }; }
  /** Keep `body`, which was played on from save `from`. When another device saved since, nothing is written over: `rev` says which is the
   * last. Beside the last one stay one from within the hour before, one from within the day before, and what a player chose against. */
  async save(from: number, body: string, instead: boolean): Promise<{ ok: boolean; rev: number; at: number; grew: number; none?: boolean }> {
    if (!this.#is) return { ok: false, rev: 0, at: 0, grew: 0 };
    let last = this.#last();
    const now = Date.now(), { kv } = this.ctx.storage;
    if (from === last.rev - 1 && this.#rows("SELECT 1 FROM saves WHERE slot = 'now' AND body = ?", body).length) return { ok: true, ...last, grew: 0 }; // said twice: the answer was lost
    if (from !== last.rev) return { ok: false, ...last, grew: 0 };
    const kept = new Map(this.#rows<{ slot: string; at: number; n: number }>('SELECT slot, at, length(CAST(body AS BLOB)) AS n FROM saves').map((s) => [s.slot, s])), aged = (slot: string, ms: number) => now - (kept.get(slot)?.at ?? 0) > ms;
    // Room for the most it can come to: this one, and beside it each of the others or the last one in its place.
    const n = (slot: string) => kept.get(slot)?.n ?? 0, its = new TextEncoder().encode(body).length, all = its + Math.max(n('hour'), n('now')) + Math.max(n('day'), n('hour')) + (instead ? n('now') : n('other'));
    const alone = dayOf(kv.get<number>('made') ?? 0) === dayOf(now) && A_HERO + Math.ceil(all / BLOCK) > Math.max(FIRST_DAY, kv.get<number>('blocks') ?? 0), most = alone ? its + n('hour') + n('day') + n('other') : all;
    const grew = Math.max(0, A_HERO + Math.ceil(most / BLOCK) - (kv.get<number>('blocks') ?? 0));
    if (grew) {
      if (!await this.#hall().room(grew)) return { ok: false, ...last, grew: 0, none: true };
      if (!this.#is) { await this.#hall().room(-grew); return { ok: false, rev: 0, at: 0, grew: 0 }; } // deleted meanwhile
      kv.put('blocks', (kv.get<number>('blocks') ?? 0) + grew);
      if (from !== (last = this.#last()).rev) return { ok: false, ...last, grew: grew * BLOCK }; // another device was quicker
    }
    const copy = (a: string, b: string) => this.#sql.exec('INSERT OR REPLACE INTO saves SELECT ?, rev, at, body FROM saves WHERE slot = ?', b, a);
    this.ctx.storage.transactionSync(() => {
      if (!alone && aged('hour', HOUR_MS)) { if (aged('day', DAY_MS)) copy('hour', 'day'); copy('now', 'hour'); }
      if (instead && !alone) copy('now', 'other');
      this.#sql.exec("INSERT OR REPLACE INTO saves VALUES ('now', ?, ?, ?)", last.rev + 1, now, body);
    });
    if (!last.at || dayOf(last.at) !== dayOf(now)) await this.#opened(); // played on another day than before
    return { ok: true, rev: last.rev + 1, at: now, grew: grew * BLOCK };
  }
  async load(slot: string): Promise<Kept | null> { return this.#rows<{ slot: string; rev: number; at: number; body: string }>('SELECT * FROM saves WHERE slot = ?', slot)[0] ?? null; }
  async about() {
    return { ...this.#last(), agent: this.#is && this.ctx.storage.kv.get('agent') !== undefined, owns: this.#owns(), due: (await this.pending()).length > 0, older: this.#rows<{ slot: string; rev: number; at: number }>("SELECT slot, rev, at FROM saves WHERE slot != 'now' ORDER BY rev DESC"), keys: this.#rows<{ made: number }>('SELECT made FROM keys ORDER BY made').map((k) => k.made) };
  }

  /* ---------- what was paid for it ---------- */

  #paid(): Paid[] { return this.#is && this.ctx.storage.kv.get('shop') ? this.#rows<Paid>('SELECT * FROM paid ORDER BY at') : []; }
  #owns(): Sold[] { return [...new Set(this.#paid().filter((p) => p.state === 'paid').map((p) => p.item))]; }
  async owns() { return this.#owns(); }
  /** A payment page was opened for this hero: only one that is written down here gives it anything. */
  async begun(session: string, item: Sold, url: string): Promise<boolean> {
    if (!this.#is) return false;
    if (!this.ctx.storage.kv.get('shop')) {
      this.#sql.exec('CREATE TABLE IF NOT EXISTS paid (session TEXT PRIMARY KEY, item TEXT, state TEXT, at INTEGER, url TEXT, intent TEXT) WITHOUT ROWID');
      this.ctx.storage.kv.put('shop', 1);
    }
    this.#sql.exec("INSERT OR IGNORE INTO paid VALUES (?, ?, 'open', ?, ?, '')", session, item, Date.now(), url);
    this.#sql.exec("DELETE FROM paid WHERE state = 'over' AND session NOT IN (SELECT session FROM paid WHERE state = 'over' ORDER BY at DESC LIMIT ?)", TRIES);
    return true;
  }
  /** Payments whose end is not known yet: pages that are open, and money that is to go back. */
  async pending() { return this.#paid().filter((p) => p.state === 'open' || p.state === 'twice').map((p) => p.session); }
  /** Stripe says that `session` came to `state`. Said again, or late, or out of turn, it ends the same. 'none': nobody here asked for it, and money that was paid for it goes
   *  back; 'twice': the thing was this hero's already, and so does that. */
  async settled(session: string, state: Came, intent: string): Promise<'kept' | 'twice' | 'none'> {
    const all = this.#paid(), it = all.find((p) => p.session === session);
    if (!it) return 'none';
    const twice = state === 'paid' && it.state !== 'paid' && all.some((p) => p !== it && p.item === it.item && p.state === 'paid'), now = twice ? 'twice' : state;
    if (now !== it.state) this.#sql.exec('UPDATE paid SET state = ?, intent = ?, at = ? WHERE session = ?', now, intent, state === 'paid' && it.state === 'open' ? Date.now() : it.at, session);
    if (now === 'paid' && it.state !== 'paid') await this.#opened();
    return twice ? 'twice' : 'kept';
  }
  /** What its player is shown of them: what they have or had, and not the pages nobody paid on. */
  async bought(): Promise<Bought[]> {
    return this.#paid().filter((p) => p.state === 'paid' || p.state === 'back').map((p) => ({ id: p.session, item: p.item, at: p.at, state: p.state as Came, ...(p.state === 'paid' && { until: p.at + BACK_DAYS * DAY_MS }) }));
  }

  /** All of it, and every slip that leads here. */
  async forget() {
    const slips = [...this.#rows<{ slip: string }>('SELECT slip FROM keys'), ...this.#rows<{ slip: string }>('SELECT slip FROM codes')], agent = await this.agent(null);
    if (agent) slips.push({ slip: agent });
    await Promise.all(slips.map(({ slip }) => this.env.SLIPS.get(this.env.SLIPS.idFromName(slip)).drop()));
    const blocks = this.ctx.storage.kv.get<number>('blocks') ?? 0;
    this.#is = false;
    await this.ctx.storage.deleteAll();
    if (blocks) await this.#giveBack(blocks);
  }
  /** The room it took is free again, when the hall cannot be told now, then later. */
  async #giveBack(blocks: number) {
    try { await this.#hall().room(-blocks); await this.ctx.storage.deleteAll(); } catch { this.ctx.storage.kv.put('owes', blocks); await this.ctx.storage.setAlarm(Date.now() + HOUR_MS); }
  }
  override async alarm() { const owes = this.ctx.storage.kv.get<number>('owes'); if (owes && !this.#is) await this.#giveBack(owes); else if (this.#is && (this.ctx.storage.kv.get<number>('till') ?? 0) > Date.now()) await this.#tidy(); else await this.forget(); }
}
