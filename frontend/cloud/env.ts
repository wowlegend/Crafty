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
  /** What is sold for money (cloud/till.ts). These five are secrets of the Worker, put there by scripts/shop/setup.mjs from its owner's own computer, so that nothing in this
   *  repository opens the shop or says with what. 'yes' opens it, and with it "Save my hero", for what is bought hangs on a hero that is kept;
   *  'shut' sells nothing more, and keeps what was bought. Only Kevin turns it on. */
  SHOP?: string;
  STRIPE_KEY?: string;
  /** What Stripe signs its own calls with. */
  STRIPE_HOOK?: string;
  /** 'managed' where Stripe is the seller, and answers for tax and refunds; else whoever owns the account is. */
  SHOP_SELLER?: string;
  /** Where a buyer writes to. */
  SHOP_CONTACT?: string;
  /** Another Stripe than the real one: the one that is played here (scripts/shop/pretend.mjs). */
  STRIPE_AT?: string;
}
