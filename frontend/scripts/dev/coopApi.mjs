// Serves /api/coop and /api/relay from `vite dev` and `vite preview` with the rules Vercel runs and a store in this process's memory,
// so two tabs can meet with no network. A build never loads it.
import { Readable } from 'node:stream';
import { createCoopHandler, createRooms } from '../../api/_coop/rooms.js';
import { onUpgrade } from '../../api/_coop/relay.js';

export function memoryStore(now = Date.now) {
  const held = new Map();
  return {
    async get(key) {
      const item = held.get(key);
      if (item && item.until <= now()) held.delete(key);
      return held.has(key) ? JSON.parse(item.json) : null;
    },
    async set(key, value, ttl) { held.set(key, { json: JSON.stringify(value), until: now() + ttl * 1000 }); },
    async delete(key) { held.delete(key); },
  };
}

export function coopApi() {
  const serve = (server) => {
    const rooms = createRooms({ store: memoryStore() });
    const handle = createCoopHandler({
      rooms,
      // Every tab here is the same caller, and a play spec opens rooms as fast as it can.
      limit: () => true,
    });
    const upgrade = onUpgrade({ rooms, limit: () => true });
    server.httpServer?.on('upgrade', (req, socket, head) => { if (/^\/api\/relay(\?|$)/.test(req.url)) upgrade(req, socket, head); });
    server.middlewares.use('/api/coop', async (req, res, next) => {
      try {
        const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
        const answer = await handle(new Request(`http://${req.headers.host}${req.originalUrl}`, {
          method: req.method,
          headers: Object.entries(req.headers).filter(([name, value]) => typeof value === 'string' && !name.startsWith(':')),
          ...(hasBody && { body: Readable.toWeb(req), duplex: 'half' }),
        }));
        res.writeHead(answer.status, Object.fromEntries(answer.headers));
        res.end(await answer.text());
      } catch (err) {
        next(err);
      }
    });
  };
  return { name: 'crafty:coop-api', apply: 'serve', configureServer: serve, configurePreviewServer: serve };
}
