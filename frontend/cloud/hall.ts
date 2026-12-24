// hall.ts: which open world a newcomer goes to, what the whole server has spent today and this month, and how much room kept heroes take
// (budget.ts). One object for all.
import { DurableObject } from 'cloudflare:workers';
import { A_HOUSE, AWAKE_MS, aloneSpent, BLOCKS, cost, count, dayOf, fullAgain, HOUSE_USD, pick, PRICE, seemsFull, spent, takesAgent, today, type Known, type Purse, type Use, type Used } from './budget.ts';
import type { Env } from './env.ts';

/** What a question here costs: itself and the row it writes; and what a household's line in the book does, to write and to take out again. */
const ASKED = PRICE.asks + PRICE.rows, A_LINE = 2 * PRICE.rows;
/** A knock at a world's door is dearer to its household than to the day: it may wake a world for nothing. */
const A_KNOCK = 2e-5;

/** What a world used since it last said so, how many seats each household has there, and what each used, dollars. */
export interface Told { people: number; agents: number; use: Use; seats: Record<string, number>; houses: Record<string, number> }

export class Hall extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS houses (house TEXT, purse TEXT, usd REAL, PRIMARY KEY (house, purse)) WITHOUT ROWID');
  }

  #worlds() { return new Map(this.ctx.storage.kv.get<[string, Known][]>('worlds') ?? []); }
  #used(now: number): Used | undefined {
    const { kv, sql } = this.ctx.storage, was = kv.get<Used>('used');
    if (!was || was.day === dayOf(now)) return was;
    // Another day: nobody has used anything of it, and who used what yesterday is nobody's business.
    sql.exec('DELETE FROM houses');
    const used = today(was, now);
    kv.put('used', used);
    return used;
  }
  /** So much more was used, and by whom. */
  #count(purse: Purse, usd: number, now: number, houses: Record<string, number> = {}, alone = 0): Used {
    const { kv, sql } = this.ctx.storage, lines = Object.entries(houses), before = this.#used(now);
    if (before?.day !== dayOf(now)) void this.ctx.storage.setAlarm(fullAgain(undefined, now) + 60_000);
    const used = count(before, purse, usd + ASKED + lines.length * A_LINE, now, alone);
    kv.put('used', used);
    for (const [house, more] of lines) sql.exec('INSERT INTO houses VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET usd = usd + excluded.usd', house, purse, more);
    return used;
  }
  #over(purse: Purse, house: string) { return (this.ctx.storage.sql.exec<{ usd: number }>('SELECT usd FROM houses WHERE house = ? AND purse = ?', house, purse).toArray()[0]?.usd ?? 0) >= HOUSE_USD[purse]; }
  /** Yesterday's book is not kept until somebody comes. */
  override async alarm() { const now = Date.now(); this.#used(now); if (this.ctx.storage.sql.exec('SELECT 1 FROM houses LIMIT 1').toArray().length) await this.ctx.storage.setAlarm(fullAgain(undefined, now) + 60_000); }

  /** The world for whoever asks, or why there is none: the day is used up, `all` of it or this household's part, or the house is full. */
  async place({ agent = false, house = '', wants }: { agent?: boolean; house?: string; wants?: string } = {}): Promise<{ world: string } | { none: 'spent' | 'full'; until: number; all: boolean }> {
    const { kv } = this.ctx.storage, now = Date.now(), was = this.#used(now), all = spent(was, 'worlds', now);
    if (all || (house && this.#over('worlds', house))) return { none: 'spent', until: fullAgain(was, now), all };
    // A new version of the game cuts every line and tells nobody here: a world that looks full is asked before somebody is sent past it.
    const said = wants !== undefined && seemsFull(this.#worlds(), wants, house, now) ? await this.env.WORLDS.get(this.env.WORLDS.idFromName(wants)).here() : null;
    const worlds = this.#worlds(), kept = said && worlds.get(wants!);
    if (kept) worlds.set(wants!, { ...kept, people: said.people, houses: said.seats, at: now });
    const name = pick(worlds, now, { house, wants, ...(agent && { agent: { mayWake: !aloneSpent(was, now) } }) });
    this.#count('worlds', PRICE.rows + (said ? PRICE.asks : 0), now, house ? { [house]: A_KNOCK } : {});
    if (name) {
      const w = worlds.get(name), fresh: Omit<Known, 'at'> = w && now - w.at < AWAKE_MS * 2.5 ? w : { people: 0 };
      // On their way, until the world says how many it has.
      worlds.set(name, { people: fresh.people + 1, at: now, agents: (fresh.agents ?? 0) + Number(agent), houses: { ...fresh.houses, ...(house && { [house]: Math.min(A_HOUSE, (fresh.houses?.[house] ?? 0) + 1) }) } });
    }
    if (name || kept) kv.put('worlds', [...worlds]);
    return name ? { world: name } : { none: 'full', until: 0, all: false };
  }

  /** Why somebody at `house` was not let in just now, or null when nothing stands against it. */
  async why(house: string): Promise<{ until: number } | null> {
    const now = Date.now(), used = this.#used(now);
    return spent(used, 'worlds', now) || this.#over('worlds', house) ? { until: fullAgain(used, now) } : null;
  }

  /** Whether an agent may come back into world `name`, where it was before. */
  async agentMay(name: string): Promise<boolean> {
    const now = Date.now(), used = this.#used(now);
    return !spent(used, 'worlds', now) && takesAgent(this.#worlds(), name, now, !aloneSpent(used, now));
  }

  /** A world says who is in it and what it used. Whether it may stay awake ('people': only for them), and the households that had their part. */
  async heard(name: string, { people, agents, use, seats, houses }: Told): Promise<{ on: boolean | 'people'; over: string[] }> {
    const now = Date.now(), used = this.#count('worlds', cost(use) + PRICE.rows, now, houses, agents > 0 && agents === people ? use.ms : 0), worlds = this.#worlds();
    worlds.set(name, { people, at: now, agents, houses: seats });
    this.ctx.storage.kv.put('worlds', [...worlds]);
    return { on: spent(used, 'worlds', now) ? false : aloneSpent(used, now) ? 'people' : true, over: Object.keys(seats).filter((h) => this.#over('worlds', h)) };
  }

  /** A share of a purse, for a server to spend; not when the purse is empty. `houses`: who used what of the ones before; `over`, who of them had their part. */
  async share(purse: Purse, usd: number, houses: Record<string, number> = {}): Promise<{ ok: boolean; over: string[] }> {
    const now = Date.now();
    if (spent(this.#used(now), purse, now)) return { ok: false, over: [] };
    this.#count(purse, usd, now, houses);
    return { ok: true, over: Object.keys(houses).filter((h) => this.#over(purse, h)) };
  }

  /** So many blocks more for a kept hero, or fewer; false when there is no room for them. */
  async room(blocks: number): Promise<boolean> {
    const { kv } = this.ctx.storage, taken = (kv.get<number>('blocks') ?? 0) + blocks;
    if (blocks > 0 && taken > BLOCKS) return false;
    kv.put('blocks', Math.max(0, taken));
    return true;
  }

  /** What today has cost at most, for who looks after the site. */
  async bill() { const now = Date.now(); return { ...today(this.#used(now), now), blocks: this.ctx.storage.kv.get<number>('blocks') ?? 0 }; }
}
