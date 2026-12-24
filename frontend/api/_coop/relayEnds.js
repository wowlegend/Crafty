/** Why the relay's server closed a browser's socket. Both ends read it: relay.js here, and src/net/relay.ts. */
export const ENDS = Object.freeze({
  /** The other side said goodbye. */
  over: 4000,
  /** Come again: nobody else was in this server, its time is up, the other side's socket broke, or the store had a bad moment. */
  again: 4001,
  /** The relay's day is used up, or the part of it that one address may have. */
  spent: 4002,
  /** Not a knock that was let in, or not what a browser of the game sends. */
  no: 4003,
});
