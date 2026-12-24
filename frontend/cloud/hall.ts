// hall.ts: which open world a newcomer goes to, and what they all have used today (budget.ts). One object for all of them.
import { DurableObject } from 'cloudflare:workers';
import { aloneSpent, count, pick, spent, takesAgent, type Known, type Use, type Used } from './budget.ts';
import type { Env } from './env.ts';

export class Hall extends DurableObject<Env> {
  #worlds() { return new Map(this.ctx.storage.kv.get<[string, Known][]>('worlds') ?? []); }

  /** The world for whoever asks, or null when the day is used up or the house is full. */
  async place(agent = false): Promise<string | null> {
    const { kv } = this.ctx.storage, now = Date.now();
    if (spent(kv.get<Used>('used'), now)) return null;
    const worlds = this.#worlds(), name = pick(worlds, now, agent ? { mayWake: !aloneSpent(kv.get<Used>('used'), now) } : null);
    if (!name) return null;
    worlds.set(name, { people: (worlds.get(name)?.people ?? 0) + 1, at: now, agents: (worlds.get(name)?.agents ?? 0) + Number(agent) }); // on their way, until the world says how many it has
    kv.put('worlds', [...worlds]);
    return name;
  }

  /** Whether an agent may come back into world `name`, where it was before. */
  async agentMay(name: string): Promise<boolean> {
    const { kv } = this.ctx.storage, now = Date.now(), used = kv.get<Used>('used');
    return !spent(used, now) && takesAgent(this.#worlds(), name, now, !aloneSpent(used, now));
  }

  /** A world says how many are in it, agents too, and what it used since it last said so. Whether it may stay awake; 'people', only for them. */
  async heard(name: string, people: number, agents: number, use: Use): Promise<boolean | 'people'> {
    const { kv } = this.ctx.storage, now = Date.now(), used = count(kv.get<Used>('used'), use, now, agents > 0 && agents === people);
    kv.put('used', used);
    const worlds = this.#worlds();
    worlds.set(name, { people, at: now, agents });
    kv.put('worlds', [...worlds]);
    return spent(used, now) ? false : aloneSpent(used, now) ? 'people' : true;
  }
}
