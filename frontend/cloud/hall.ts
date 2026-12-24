// hall.ts: which open world a newcomer goes to. One object for all of them. It fills a world before it wakes the next, since a world
// alone is dull and costs as much as a full one, and it is where the bill ends: only so many worlds are awake at once, and only so
// many hours of them a day. Past either, whoever comes plays alone, which costs nothing.
import { DurableObject } from 'cloudflare:workers';
import type { Env } from './env.ts';
import { AWAKE_MS } from './world.ts';

/** A world is full to a newcomer at this many: the last seats are for friends of those inside, and for who comes back. */
const FILLED = 18;
/** The most worlds awake at once: about 700 people. */
const MOST_WORLDS = 40;
/** The most world-hours in a day, all together: at most about 2 dollars past what the paid plan holds. */
const HOURS_A_DAY = 300;

interface Known { people: number; at: number }

export class Hall extends DurableObject<Env> {
  /** The world for whoever asks, or null when the day or the house is full. */
  async place(): Promise<string | null> {
    const { kv } = this.ctx.storage, now = Date.now(), day = new Date(now).toISOString().slice(0, 10);
    if ((kv.get<number>(`spent ${day}`) ?? 0) * AWAKE_MS >= HOURS_A_DAY * 3_600_000) return null;
    const worlds = new Map(kv.get<[string, Known][]>('worlds') ?? []);
    // One that has said nothing for two of its turns is asleep.
    for (const w of worlds.values()) if (now - w.at > AWAKE_MS * 2.5) w.people = 0;
    const open = [...worlds].filter(([, w]) => w.people > 0 && w.people < FILLED).sort((a, b) => b[1].people - a[1].people)[0]?.[0];
    let name = open;
    if (!name) {
      if ([...worlds.values()].filter((w) => w.people > 0).length >= MOST_WORLDS) return null;
      name = [...worlds].find(([, w]) => w.people === 0)?.[0] ?? `open-${worlds.size + 1}`; // an old world wakes before a new one is made
    }
    const w = worlds.get(name) ?? { people: 0, at: now };
    worlds.set(name, { people: w.people + 1, at: now }); // on their way
    kv.put('worlds', [...worlds]);
    return name;
  }

  /** A world says how many are in it: as it fills and empties, and every few minutes while it is awake. */
  async heard(name: string, people: number): Promise<void> {
    const { kv } = this.ctx.storage, now = Date.now(), spent = `spent ${new Date(now).toISOString().slice(0, 10)}`;
    const worlds = new Map(kv.get<[string, Known][]>('worlds') ?? []);
    worlds.set(name, { people, at: now });
    kv.put('worlds', [...worlds]);
    if (kv.get(spent) === undefined) for (const [k] of kv.list({ prefix: 'spent ' })) kv.delete(k);
    kv.put(spent, (kv.get<number>(spent) ?? 0) + 1);
  }
}
