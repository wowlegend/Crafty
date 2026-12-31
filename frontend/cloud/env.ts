import type { Day, Door, Hall, Hero, Pair, Slip, Tally, World } from './worker.ts';

/** What wrangler.jsonc binds. */
export interface Env {
  ASSETS: Fetcher;
  DOORS: DurableObjectNamespace<Door>;
  PAIRS: DurableObjectNamespace<Pair>;
  DAYS: DurableObjectNamespace<Day>;
  HALLS: DurableObjectNamespace<Hall>;
  WORLDS: DurableObjectNamespace<World>;
  HEROES: DurableObjectNamespace<Hero>;
  SLIPS: DurableObjectNamespace<Slip>;
  TALLIES: DurableObjectNamespace<Tally>;
  /** 'yes' keeps heroes on the server, for who asks for it (cloud/keep.ts). */
  HEROES_KEPT: string;
  /** 'yes' lets AI agents into the open worlds (cloud/agents.ts), where those are open. Only Kevin turns it on. */
  AGENTS: string;
  /** 'yes' lets strangers into the open worlds. Only Kevin turns it on. */
  OPEN_WORLDS: string;
  /** 'yes' lets friends make a village of their own, a world that only its link opens (Hall.own). Only Kevin turns it on. */
  VILLAGES: string;
  /** The mark of the hero of who keeps this site (cloud/keep.ts `about`), whose word puts somebody out of an open world at once; '' for nobody. */
  KEEPER: string;
  /** 'yes' where a crowd tries a world, all of it from one address (scripts/cloud/crowd.mjs). Never where people play. */
  CROWD: string;
}
