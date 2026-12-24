// The relay for friends whose networks let no straight link through (./_coop/relay.js says how). It runs on the free plan's
// own servers: no key, no other service, and nothing that can send a bill.
import { AsyncLocalStorage } from 'node:async_hooks';
import http from 'node:http';
import { createRooms } from './_coop/rooms.js';
import { onUpgrade } from './_coop/relay.js';
import { store } from './_coop/store.js';

export const config = { runtime: 'nodejs', maxDuration: 300, regions: ['iad1'] };

const server = http.createServer((req, res) => { res.writeHead(426, { 'cache-control': 'no-store' }); res.end(); });
// The shared cache is known to a function only inside a request, and what a socket brings later is outside of it.
server.on('upgrade', onUpgrade({ rooms: createRooms({ store }), requestOf: () => AsyncLocalStorage.snapshot() }));

export default server;
