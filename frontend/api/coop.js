// The one server function of the game: it introduces friends' browsers to each other (./_coop/rooms.js says how).
import { getCache } from '@vercel/functions';
import { cloudflareTurn, createCoopHandler, createRooms } from './_coop/rooms.js';

// The cache is per region, so a host and a friend meet only if every instance runs in the same one.
export const config = { runtime: 'nodejs', maxDuration: 15, regions: ['iad1'] };

const cache = getCache({ namespace: 'coop' });
const handle = createCoopHandler({
  rooms: createRooms({
    store: {
      get: (key) => cache.get(key),
      // Without a name of its own the item is listed in the dashboard under its key, which holds the invite code.
      set: (key, value, ttl) => cache.set(key, value, { ttl, name: 'coop' }),
      delete: (key) => cache.delete(key),
    },
    mintTurn: cloudflareTurn(process.env),
    salt: process.env.TURN_KEY_API_TOKEN,
  }),
});

export const GET = handle;
export const POST = handle;
