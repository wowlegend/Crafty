// hall.ts: which open world a newcomer goes to, and what they all have used today (budget.ts). One object for all of them.
import { DurableObject } from 'cloudflare:workers';
import { count, pick, spent, type Known, type Use, type Used } from './budget.ts';
import type { Env } from './env.ts';

export class Hall extends DurableObject<Env> {
  #worlds() { return new Map(this.ctx.storage.kv.get<[string, Known][]>('worlds') ?? []); }

  /** The world for whoever asks, or null when the day is used up or the house is full. */
  async place(): Promise<string | null> {
    const { kv } = this.ctx.storage, now = Date.now();
    if (spent(kv.get<Used>('used'), now)) return null;
    const worlds = this.#worlds(), name = pick(worlds, now);
    if (!name) return null;
    worlds.set(name, { people: (worlds.get(name)?.people ?? 0) + 1, at: now }); // on their way, until the world says how many it has
    kv.put('worlds', [...worlds]);
    return name;
  }

  /** A world says how many are in it and what it used since it last said so. Whether it may stay awake. */
  async heard(name: string, people: number, use: Use): Promise<boolean> {
    const { kv } = this.ctx.storage, now = Date.now(), used = count(kv.get<Used>('used'), use, now);
    kv.put('used', used);
    const worlds = this.#worlds();
    worlds.set(name, { people, at: now });
    kv.put('worlds', [...worlds]);
    return !spent(used, now);
  }
}
