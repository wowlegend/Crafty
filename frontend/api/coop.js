// Introduces friends' browsers to each other (./_coop/rooms.js says how).
import { createCoopHandler, createRooms } from './_coop/rooms.js';
import { store } from './_coop/store.js';

export const config = { runtime: 'nodejs', maxDuration: 15, regions: ['iad1'] };

const handle = createCoopHandler({ rooms: createRooms({ store }) });

export const GET = handle;
export const POST = handle;
