import type { Day, Door, Hall, Pair, World } from './worker.ts';

/** What wrangler.jsonc binds. */
export interface Env {
  ASSETS: Fetcher;
  DOORS: DurableObjectNamespace<Door>;
  PAIRS: DurableObjectNamespace<Pair>;
  DAYS: DurableObjectNamespace<Day>;
  HALLS: DurableObjectNamespace<Hall>;
  WORLDS: DurableObjectNamespace<World>;
  /** 'yes' lets strangers into the open worlds. Only Kevin turns it on. */
  OPEN_WORLDS: string;
  /** What one coming in takes of the 60 an address has, which refill at 2 a second. A crowd that tries a world comes from one address, for 0. */
  JOIN_COST: string;
}
