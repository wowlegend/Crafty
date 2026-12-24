// Where the rooms are kept on Vercel. The cache is per region, so a host and a friend meet only if every instance of every
// function that reads it runs in the same one (`regions` in ../coop.js and ../relay.js).
import { getCache } from '@vercel/functions';

const cache = getCache({ namespace: 'coop' });
/** Outside a request, or on a server set up otherwise, the package hands out a cache of this process's own without a word:
 *  two servers would then count the relay's day each for itself. No cache is better. */
const shared = () => {
  if (!globalThis[Symbol.for('@vercel/request-context')]?.get?.()?.cache && !globalThis.process?.env.RUNTIME_CACHE_ENDPOINT) throw new Error('no shared cache here');
  return cache;
};
export const store = {
  get: async (key) => shared().get(key),
  // Without a name of its own the item is listed in the dashboard under its key, which holds the invite code.
  set: async (key, value, ttl) => shared().set(key, value, { ttl, name: 'coop' }),
  delete: async (key) => shared().delete(key),
};
