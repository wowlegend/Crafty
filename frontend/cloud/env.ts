import type { Day, Door, Pair } from './worker.ts';

/** What wrangler.jsonc binds. */
export interface Env {
  ASSETS: Fetcher;
  DOORS: DurableObjectNamespace<Door>;
  PAIRS: DurableObjectNamespace<Pair>;
  DAYS: DurableObjectNamespace<Day>;
}
