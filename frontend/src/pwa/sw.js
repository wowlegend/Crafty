// The service worker, so a returning player can start the game offline. vite.config.js (`crafty:service-worker`) emits
// it as /sw.js in a production build, behind one line that sets `self.__CRAFTY_SW__` to this build's version and the
// files to precache: the page, every built chunk and stylesheet (the lazy ones too, so a panel opened offline still
// loads), and the manifest and icons.
//
// The page is network-first, so a deploy reaches the player on their next load whenever they are online; the copy kept
// here is only for when the network fails. Built chunks have the hash of their content in their name and never change,
// so they are served from the cache first. Any other file of this site (the latin fonts, the CJK fonts once a player
// has picked that language) is served from the cache and refreshed in the background. Range requests (the music, which
// an <audio> element streams in parts) and other sites pass straight through: a partial response cannot be cached.
const { version, precache } = self.__CRAFTY_SW__;
const PRECACHE = `crafty-precache-${version}`;
const RUNTIME = 'crafty-runtime';
const PAGE = '/';

// A file an earlier version already holds is copied across rather than downloaded again: a deploy that changed only the
// app code leaves three, rapier and r3f where they were. The page is always fetched fresh.
async function install() {
  const cache = await caches.open(PRECACHE);
  await Promise.all(precache.map(async (url) => {
    const held = url === PAGE ? undefined : await caches.match(url);
    if (held) return cache.put(url, held);
    const res = await fetch(url, { cache: 'reload' });
    if (!res.ok) throw new Error(`precache ${url}: ${res.status}`);
    return cache.put(url, res);
  }));
}

// The new version takes over once no page of the old one is open (no skipWaiting), so a running game never meets a
// cache that has lost the chunks it still lazy-loads. Older versions' precaches go then.
async function activate() {
  for (const name of await caches.keys()) {
    if (name.startsWith('crafty-precache-') && name !== PRECACHE) await caches.delete(name);
  }
}

async function page(request, waitUntil) {
  try {
    const res = await fetch(request);
    if (res.ok && new URL(request.url).pathname === PAGE) {
      const copy = res.clone();
      waitUntil(caches.open(PRECACHE).then((cache) => cache.put(PAGE, copy)));
    }
    return res;
  } catch (err) {
    const held = await caches.match(PAGE);
    if (held) return held;
    throw err;
  }
}

async function chunk(request) {
  const held = await caches.match(request);
  if (held) return held;
  const res = await fetch(request);
  if (res.ok) await (await caches.open(PRECACHE)).put(request, res.clone());
  return res;
}

async function staleWhileRevalidate(request, waitUntil) {
  const cache = await caches.open(RUNTIME);
  const held = await cache.match(request);
  const fresh = fetch(request).then(async (res) => {
    if (res.ok && res.status === 200) await cache.put(request, res.clone());
    return res;
  });
  if (held) {
    waitUntil(fresh.catch(() => {}));
    return held;
  }
  return fresh;
}

self.addEventListener('install', (event) => event.waitUntil(install()));
self.addEventListener('activate', (event) => event.waitUntil(activate()));
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const waitUntil = (p) => event.waitUntil(p);
  if (request.method !== 'GET' || request.headers.has('range')) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname === '/sw.js') return;
  if (request.mode === 'navigate') event.respondWith(page(request, waitUntil));
  else if (url.pathname.startsWith('/assets/')) event.respondWith(chunk(request));
  else event.respondWith(staleWhileRevalidate(request, waitUntil));
});
