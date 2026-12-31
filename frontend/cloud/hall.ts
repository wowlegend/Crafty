// hall.ts: which open world a newcomer goes to, what the whole server has spent today and this month, and how much room kept heroes take
// (budget.ts). One object for all.
import { DurableObject } from 'cloudflare:workers';
import { A_HOUSE, AWAKE_MS, BLOCKS, cost, count, dayOf, fullAgain, HOUSE_USD, isOwn, MOST_OWN, OWN_A_DAY, OWN_A_HOUSE, pick, PRICE, seemsFull, spent, takesAgent, tooMany, today, type Known, type Purse, type Use, type Used } from './budget.ts';
import type { Env } from './env.ts';
import { drawCode } from '../api/_coop/rooms.js';

/** What a question here costs: itself and the row it writes; and what a household's line in the book does, to write and to take out again. */
const ASKED = PRICE.asks + PRICE.rows, A_LINE = 2 * PRICE.rows;
/** A knock at a world's door is dearer to its household than to the day: it may wake a world for nothing. */
const A_KNOCK = 2e-5;
/** Worlds one household may ask for by name in a day: as many as a big one plays in. */
const NAMED = 8;
/** New links a village gets in a day. */
const LINKS_A_DAY = 12;

/** What a world used since it last said so, and dollars of it that were `byAgents`; how many seats each household has there; and what each payer used. */
export interface Told { people: number; agents: number; /** Not there: it has not counted since it woke. */ crowded?: boolean; /** Since then only agents were there. */ alone?: boolean; use: Use; byAgents: number; seats: Record<string, number>; paid: Record<string, number> }
/** An agent pays by its owner's home (cloud/agents.ts), everybody else by their net's. */
/** So long after it was given out nobody is on the way into a village any more (world.ts HELLO_MS). */
const UNCLAIMED_MS = 15_000;
const purseOf = (payer: string): Purse => (payer.startsWith('agent ') ? 'agents' : 'worlds');

export class Hall extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS houses (house TEXT, purse TEXT, usd REAL, PRIMARY KEY (house, purse)) WITHOUT ROWID');
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS villages (name TEXT PRIMARY KEY, made INTEGER) WITHOUT ROWID');
    // The newer links to a village: it knows by which of them somebody new may come (world.ts).
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS links (name TEXT PRIMARY KEY, world TEXT) WITHOUT ROWID');
  }

  #worlds() { return new Map(this.ctx.storage.kv.get<[string, Known][]>('worlds') ?? []); }
  #used(now: number): Used | undefined {
    const { kv, sql } = this.ctx.storage, was = kv.get<Used>('used');
    if (!was || was.day === dayOf(now)) return was;
    // Another day: nobody has used anything of it, and who used what yesterday is nobody's business.
    sql.exec('DELETE FROM houses');
    const used = this.#newDay(was, now);
    kv.put('used', used);
    return used;
  }
  /** At the end of it the book is thrown away, whether anybody comes or not. */
  #newDay(was: Used | undefined, now: number) { void this.ctx.storage.setAlarm(fullAgain(undefined, now) + 60_000); return today(was, now); }
  /** So much more was used, and by whom. */
  #count(purse: Purse, usd: number, now: number, payers: Record<string, number> = {}): Used {
    const { kv } = this.ctx.storage, before = this.#used(now) ?? this.#newDay(undefined, now), used = count(before, purse, usd + ASKED + Object.keys(payers).length * A_LINE, now);
    kv.put('used', used);
    this.#lines(purse, payers);
    return used;
  }
  #lines(purse: Purse | null, payers: Record<string, number>) { for (const [who, usd] of Object.entries(payers)) this.ctx.storage.sql.exec('INSERT INTO houses VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET usd = usd + excluded.usd', who, purse ?? purseOf(who), usd); }
  #over(purse: Purse, house: string) { return (this.ctx.storage.sql.exec<{ usd: number }>('SELECT usd FROM houses WHERE house = ? AND purse = ?', house, purse).toArray()[0]?.usd ?? 0) >= HOUSE_USD[purse]; }
  override alarm() {
    const { kv, sql } = this.ctx.storage; // and no new day begins until somebody comes
    if (kv.get<Used>('used')?.day !== dayOf(Date.now())) sql.exec('DELETE FROM houses');
  }

  /** The world for whoever asks, or why there is none: the day is used up, `all` of it or this household's part, or the house is full. */
  async place({ agent = false, house = '', payer = '', wants, not }: { agent?: boolean; house?: string; payer?: string; wants?: string; not?: string[] } = {}): Promise<{ world: string } | { none: 'spent' | 'full'; until: number; all: boolean }> {
    const { kv } = this.ctx.storage, now = Date.now(), was = this.#used(now), purse = agent ? 'agents' : 'worlds', all = spent(was, 'worlds', now) || spent(was, purse, now);
    if (agent && this.#isOut(house, now)) return { none: 'full', until: 0, all: false };
    if (all || (payer && this.#over(purse, payer))) return { none: 'spent', until: fullAgain(was, now), all };
    if (wants && payer && !this.#mayName(payer, wants)) wants = undefined;
    // A new version of the game cuts every line and tells nobody here: a world that looks full is asked before somebody is sent past it.
    const said = wants !== undefined && seemsFull(this.#worlds(), wants, house, now) ? await this.env.WORLDS.get(this.env.WORLDS.idFromName(wants)).here() : null;
    const worlds = this.#worlds(), kept = said && worlds.get(wants!);
    if (kept) worlds.set(wants!, { ...kept, people: said.people, houses: said.seats, at: now });
    const name = pick(worlds, now, { house, wants, agent, not });
    this.#count(purse, PRICE.rows + (said ? PRICE.asks : 0), now, payer ? { [payer]: A_KNOCK } : {});
    if (name) {
      const w = worlds.get(name), fresh: Omit<Known, 'at'> = w && now - w.at < AWAKE_MS * 2.5 ? w : { people: 0 };
      // On their way, until the world says how many it has.
      worlds.set(name, { ...(w?.crowded && { crowded: true }), people: fresh.people + 1, at: now, agents: (fresh.agents ?? 0) + Number(agent), houses: { ...fresh.houses, ...(house && { [house]: Math.min(A_HOUSE, (fresh.houses?.[house] ?? 0) + 1) }) } });
    }
    if (name || kept) kv.put('worlds', [...worlds]);
    return name ? { world: name } : { none: 'full', until: 0, all: agent && tooMany(worlds, now) };
  }

  #up(now: number) { return (this.ctx.storage.kv.get<[string, number][]>('up') ?? []).filter(([, at]) => now - at < AWAKE_MS * 2.5); }
  /** The village that this link leads to, whether it is still good for somebody new or not. */
  #village(name: string) { const { sql } = this.ctx.storage; return sql.exec<{ world: string }>('SELECT world FROM links WHERE name = ? UNION ALL SELECT name FROM villages WHERE name = ?', name, name).toArray()[0]?.world ?? null; }
  /** Another link to `world`, a few a day; null when there were enough. */
  async link(world: string, payer: string): Promise<string | null> {
    const { sql } = this.ctx.storage, now = Date.now();
    this.#count('villages', 3 * PRICE.rows, now, payer ? { [payer]: 3 * PRICE.rows } : {});
    if ((sql.exec<{ usd: number }>("SELECT usd FROM houses WHERE house = ? AND purse = 'links'", world).toArray()[0]?.usd ?? 0) >= LINKS_A_DAY) return null;
    sql.exec("INSERT INTO houses VALUES (?, 'links', 1) ON CONFLICT DO UPDATE SET usd = usd + 1", world);
    const name = `own-${drawCode()}${drawCode()}`;
    sql.exec('INSERT INTO links VALUES (?, ?)', name, world);
    return name;
  }
  /** Nobody has come to it for so long that it went. */
  async wentAway(world: string) {
    const { sql } = this.ctx.storage;
    sql.exec('DELETE FROM links WHERE world = ?', world);
    sql.exec('DELETE FROM villages WHERE name = ?', world);
    this.#count('villages', 2 * PRICE.rows, Date.now());
  }
  /** The way into the village `name`, or with none into a new one; or why there is none. A name that nobody was given wakes nothing. */
  async own(payer: string, name?: string): Promise<{ world: string } | { none: 'spent' | 'full' | 'gone'; until: number; all: boolean }> {
    const { sql, kv } = this.ctx.storage, now = Date.now(), was = this.#used(now), all = spent(was, 'villages', now), no = (none: 'full' | 'gone') => ({ none, until: 0, all: false });
    if (all || this.#over('villages', payer)) return { none: 'spent', until: fullAgain(was, now, 'villages'), all };
    this.#count('villages', PRICE.rows, now, { [payer]: A_KNOCK });
    const its = name ? this.#village(name) : null;
    if (name && !its) return no('gone');
    const up = this.#up(now);
    if (up.length >= MOST_OWN && !up.some(([n]) => n === its)) return no('full');
    if (its) return { world: its };
    // One that they asked for and never got into, for the line broke or the page went: that one, and not another of their day's few. Not while somebody may still be on the way into it.
    const idle = sql.exec<{ name: string }>("SELECT name FROM houses JOIN villages ON name = substr(purse, 2) WHERE house = ? AND purse LIKE '+own-%' AND made < ?", payer, now - UNCLAIMED_MS).toArray()[0]?.name;
    if (idle) { sql.exec('UPDATE villages SET made = ? WHERE name = ?', now, idle); return { world: idle }; }
    const made = sql.exec<{ all: number | null; its: number | null }>("SELECT sum(usd) AS 'all', sum(CASE WHEN house = ? THEN usd END) AS its FROM houses WHERE purse = 'made'", payer).one();
    if ((made.all ?? 0) >= OWN_A_DAY || (made.its ?? 0) >= OWN_A_HOUSE) return no('full');
    sql.exec("INSERT INTO houses VALUES (?, 'made', 1) ON CONFLICT DO UPDATE SET usd = usd + 1", payer);
    const world = `own-${drawCode()}${drawCode()}`;
    sql.exec('INSERT INTO villages VALUES (?, ?)', world, now);
    sql.exec('INSERT INTO houses VALUES (?, ?, 0)', payer, `+${world}`);
    kv.put('up', [...up, [world, now]]);
    return { world };
  }

  /** Somebody is in a new village: it is theirs. */
  async began(name: string) { this.ctx.storage.sql.exec('DELETE FROM houses WHERE purse = ?', `+${name}`); this.#count('villages', PRICE.rows, Date.now()); }

  /** Whether a household may ask for this world by name: so many of them in a day, or one address could knock at all of them, one after the other. */
  #mayName(payer: string, name: string) {
    const { sql } = this.ctx.storage, named = sql.exec<{ purse: string }>("SELECT purse FROM houses WHERE house = ? AND purse LIKE '@%'", payer).toArray();
    if (named.some((r) => r.purse === `@${name}`)) return true;
    if (named.length >= NAMED) return false;
    sql.exec('INSERT INTO houses VALUES (?, ?, 0)', payer, `@${name}`);
    return true;
  }

  /** Why somebody was not let in just now, or null when nothing stands against it. */
  async why(payer: string, village = ''): Promise<{ until: number; part: boolean } | 'gone' | null> {
    const now = Date.now(), used = this.#used(now), purse = village ? 'villages' : 'worlds', all = spent(used, purse, now);
    if (all || this.#over(purse, payer)) return { until: fullAgain(used, now, purse), part: !all };
    return isOwn(village) && !this.#village(village) ? 'gone' : null;
  }

  /** Whether an agent may come back into world `name`, where it was before. */
  async agentMay(name: string, payer: string, home: string): Promise<boolean> {
    const now = Date.now(), used = this.#used(now);
    return !spent(used, 'worlds', now) && !spent(used, 'agents', now) && !this.#over('agents', payer) && !this.#isOut(home, now) && takesAgent(this.#worlds(), name, now, home);
  }
  /** Agents of `home` play in no world for a day: people in one of them reported one. */
  async agentsOut(home: string) {
    const { kv } = this.ctx.storage, now = Date.now(), out = Object.fromEntries(Object.entries(kv.get<Record<string, number>>('out') ?? {}).filter(([, until]) => until > now).slice(-2000));
    this.#count('worlds', PRICE.asks + PRICE.rows, now);
    kv.put('out', { ...out, [home]: now + 86_400_000 });
  }
  #isOut(home: string, now: number) { return !!home && (this.ctx.storage.kv.get<Record<string, number>>('out')?.[home] ?? 0) > now; }

  /** A world says who is in it and what it used. Whether it may stay awake ('people': only for them), and which payers had their part. */
  async heard(name: string, { people, agents, crowded, alone, use, byAgents, seats, paid }: Told): Promise<{ on: boolean | 'people'; over: string[]; /** Homes whose agents are to go. */ out: string[] }> {
    // To write this down costs too, which is the agents' where they alone were there.
    const now = Date.now(), lines = (1 + 2 * Object.keys(paid).length) * PRICE.rows;
    if (isOwn(name)) {
      const used = this.#count('villages', cost(use) + lines, now), up = this.#up(now).filter(([n]) => n !== name);
      this.#lines('villages', paid);
      this.ctx.storage.kv.put('up', people ? [...up, [name, now]] : up);
      return { on: !spent(used, 'villages', now), over: Object.keys(paid).filter((p) => this.#over('villages', p)), out: [] };
    }
    const worlds = this.#worlds();
    let used = this.#count(alone ? 'agents' : 'worlds', Math.max(0, cost(use) - byAgents) + lines, now);
    if (byAgents) this.ctx.storage.kv.put('used', used = count(used, 'agents', byAgents + PRICE.rows, now));
    this.#lines(null, paid);
    worlds.set(name, { people, at: now, agents, houses: seats, ...((crowded ?? worlds.get(name)?.crowded) && { crowded: true }) });
    this.ctx.storage.kv.put('worlds', [...worlds]);
    return { on: spent(used, 'worlds', now) ? false : spent(used, 'agents', now) ? 'people' : true, over: Object.keys(paid).filter((p) => this.#over(purseOf(p), p)), out: Object.keys(seats).filter((h) => h[0] === '~' && this.#isOut(h, now)) };
  }

  /** The open worlds are shut: whoever is still in one goes home. How many were awake. */
  async shut(): Promise<number> {
    const now = Date.now(), worlds = this.#worlds(), up = [...[...worlds].filter(([, w]) => w.people + (w.agents ?? 0) > 0 && now - w.at < AWAKE_MS * 2.5), ...this.#up(now)];
    this.#count('worlds', up.length * PRICE.asks, now);
    await Promise.allSettled(up.map(([name]) => this.env.WORLDS.get(this.env.WORLDS.idFromName(name)).close()));
    return up.length;
  }

  /** A share of a purse, for a server to spend; not when the purse is empty. `houses`: who used what of the ones before; `asks`: who asks there now; `over`, who of
   * them all had their part. */
  async share(purse: Purse, usd: number, houses: Record<string, number> = {}, asks: string[] = []): Promise<{ ok: boolean; over: string[] }> {
    const now = Date.now();
    if (spent(this.#used(now), purse, now)) return { ok: false, over: [] };
    this.#count(purse, usd, now, houses);
    return { ok: true, over: [...new Set([...Object.keys(houses), ...asks])].filter((h) => this.#over(purse, h)) };
  }

  /** So many blocks more for a kept hero, or fewer; false when there is no room for them. */
  async room(blocks: number): Promise<boolean> {
    const { kv } = this.ctx.storage, taken = (kv.get<number>('blocks') ?? 0) + blocks;
    if (blocks > 0 && taken > BLOCKS) return false;
    if (blocks > 0 && taken >= BLOCKS / 2 && taken - blocks < BLOCKS / 2) console.warn('half of the room for kept heroes is taken');
    kv.put('blocks', Math.max(0, taken));
    return true;
  }

  /** What today has cost at most, for who looks after the site. */
  async bill() { const now = Date.now(); return { ...today(this.#used(now), now), blocks: this.ctx.storage.kv.get<number>('blocks') ?? 0 }; }
}
