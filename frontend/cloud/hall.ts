// hall.ts: which open world a newcomer goes to, and what the whole server has spent today and this month (budget.ts). One object for all.
import { DurableObject } from 'cloudflare:workers';
import { A_HOUSE, AWAKE_MS, aloneSpent, cost, count, fullAgain, houseSpent, pick, PRICE, SEATS, SHARE_USD, spent, takesAgent, today, type Known, type Purse, type Use, type Used } from './budget.ts';
import type { Env } from './env.ts';

/** What each question here costs: itself, and the two rows it writes. A knock is dearer to its address: it may wake a world for nothing. */
const ASKED = PRICE.asks + 2 * PRICE.rows, A_KNOCK = 2e-5;

/** What a world used since it last said so, and by whom: how many seats each address has, and how many words came from it. */
export interface Told { people: number; agents: number; use: Use; seats: Record<string, number>; words: Record<string, number> }

export class Hall extends DurableObject<Env> {
  #worlds() { return new Map(this.ctx.storage.kv.get<[string, Known][]>('worlds') ?? []); }
  #used() { return this.ctx.storage.kv.get<Used>('used'); }

  /** The world for whoever asks, or why there is none: the day is used up, all of it or this address's part, or the house is full. */
  async place({ agent = false, house = '', wants }: { agent?: boolean; house?: string; wants?: string } = {}): Promise<{ world: string } | { none: 'spent' | 'full'; until: number }> {
    const { kv } = this.ctx.storage, now = Date.now(), was = this.#used();
    if (spent(was, 'worlds', now) || (house && houseSpent(was, house, now))) return { none: 'spent', until: fullAgain(was, now) };
    const worlds = this.#worlds(), kept = wants === undefined ? undefined : worlds.get(wants);
    // A new version of the game cuts every line and tells nobody here: a world that looks full is asked before somebody is sent past it.
    if (kept && wants && kept.people >= SEATS && now - kept.at > 1000) {
      const { people, seats } = await this.env.WORLDS.get(this.env.WORLDS.idFromName(wants)).here();
      worlds.set(wants, { ...kept, people, houses: seats, at: now });
    }
    const name = pick(worlds, now, { house, wants, ...(agent && { agent: { mayWake: !aloneSpent(was, now) } }) });
    kv.put('used', count(this.#used(), 'worlds', ASKED, now, { houses: house ? { [house]: A_KNOCK } : {} }));
    if (!name) return { none: 'full', until: 0 };
    const w = worlds.get(name), fresh: Omit<Known, 'at'> = w && now - w.at < AWAKE_MS * 2.5 ? w : { people: 0 };
    // On their way, until the world says how many it has.
    worlds.set(name, { people: fresh.people + 1, at: now, agents: (fresh.agents ?? 0) + Number(agent), houses: { ...fresh.houses, ...(house && { [house]: Math.min(A_HOUSE, (fresh.houses?.[house] ?? 0) + 1) }) } });
    kv.put('worlds', [...worlds]);
    return { world: name };
  }

  /** Why somebody at `house` was not let in just now, or null when nothing stands against it. */
  async why(house: string): Promise<{ until: number } | null> {
    const now = Date.now(), used = this.#used();
    return spent(used, 'worlds', now) || houseSpent(used, house, now) ? { until: fullAgain(used, now) } : null;
  }

  /** Whether an agent may come back into world `name`, where it was before. */
  async agentMay(name: string): Promise<boolean> {
    const now = Date.now(), used = this.#used();
    return !spent(used, 'worlds', now) && takesAgent(this.#worlds(), name, now, !aloneSpent(used, now));
  }

  /** A world says who is in it and what it used. Whether it may stay awake ('people': only for them), and the addresses that had their part. */
  async heard(name: string, { people, agents, use, seats, words }: Told): Promise<{ on: boolean | 'people'; over: string[] }> {
    const { kv } = this.ctx.storage, now = Date.now(), usd = cost(use) + ASKED, said = cost({ words: use.words }), rest = usd - said;
    const there = Object.keys({ ...seats, ...words }), houses: Record<string, number> = {};
    // Being there is shared by all who are; what is said is whose it is.
    for (const h of there) houses[h] = rest / there.length + cost({ words: words[h] });
    const used = count(this.#used(), 'worlds', usd, now, { alone: agents > 0 && agents === people ? use.ms : 0, houses });
    kv.put('used', used);
    const worlds = this.#worlds();
    worlds.set(name, { people, at: now, agents, houses: seats });
    kv.put('worlds', [...worlds]);
    return { on: spent(used, 'worlds', now) ? false : aloneSpent(used, now) ? 'people' : true, over: Object.keys(seats).filter((h) => houseSpent(used, h, now)) };
  }

  /** A share of a purse, for a server to spend; false when the purse is empty. */
  async share(purse: Purse): Promise<boolean> {
    const now = Date.now(), used = this.#used();
    if (spent(used, purse, now)) return false;
    this.ctx.storage.kv.put('used', count(used, purse, SHARE_USD + ASKED, now));
    return true;
  }

  /** What today has cost at most, for who looks after the site (cloud/purse.ts writes a line of it to the log). */
  async bill() { return today(this.#used(), Date.now()); }
}
