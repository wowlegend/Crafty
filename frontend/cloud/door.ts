// door.ts: the door of one private world, by its invite code. The rules are the ones Vercel runs (api/_coop/rooms.js); what is kept,
// is kept here in one place that is never late, so nothing is read twice. Each thing goes when its time is up: what two browsers said of
// where they are after two minutes, and the invite twelve hours after the host's last word.
import { DurableObject } from 'cloudflare:workers';
import { createRooms, Refusal } from '../api/_coop/rooms.js';
import type { Env } from './env.ts';

type Rooms = ReturnType<typeof createRooms>;
export type Op = 'open' | 'renew' | 'poll' | 'answer' | 'close' | 'knock' | 'leave' | 'wait';
export type Said = { ok: object } | { error: string; status: number };
interface Kept { v: unknown; exp: number }

export class Door extends DurableObject<Env> {
  #code = '';
  #rooms: Rooms;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const { storage } = ctx;
    this.#rooms = createRooms({
      sleep: async () => {},
      draw: () => this.#code,
      store: {
        get: async (key) => {
          const kept = storage.kv.get<Kept>(key);
          return kept && kept.exp > Date.now() ? kept.v : null;
        },
        set: async (key, v, seconds) => {
          const exp = Date.now() + seconds * 1000;
          storage.kv.put(key, { v, exp } satisfies Kept);
          if ((await storage.getAlarm() ?? Infinity) > exp) await storage.setAlarm(exp);
        },
        delete: async (key) => { storage.kv.delete(key); },
      },
    });
  }

  async ask(code: string, op: Op, args: object): Promise<Said> {
    this.#code = code;
    try {
      return { ok: await (this.#rooms[op] as (args: object) => Promise<object>)(args) };
    } catch (err) {
      if (err instanceof Refusal) return { error: err.message, status: err.status };
      throw err;
    }
  }

  /** Whether the host has let knock `id` in, so the relay carries it (pair.ts). */
  mayMeet(code: string, id: string): Promise<boolean> { return this.#rooms.mayMeet({ code, id }); }
  met(code: string, id: string): Promise<void> { return this.#rooms.met({ code, id }); }

  override async alarm() {
    const now = Date.now();
    let next = Infinity;
    for (const [key, { exp }] of this.ctx.storage.kv.list<Kept>()) if (exp <= now) this.ctx.storage.kv.delete(key); else next = Math.min(next, exp);
    if (next < Infinity) await this.ctx.storage.setAlarm(next); else await this.ctx.storage.deleteAll();
  }
}
