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
  /** 'yes' where a crowd tries a world, all of it from one address (scripts/cloud/crowd.mjs). Never where people play. */
  CROWD: string;
}
