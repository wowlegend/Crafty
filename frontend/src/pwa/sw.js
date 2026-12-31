// The service worker, so a returning player can start the game offline. vite.config.js (`crafty:service-worker`) emits
// it as /sw.js in a production build, behind one line that sets `self.__CRAFTY_SW__` to this build's version and the
// files to precache: the page, everything built (the lazy chunks too, so a panel opened offline still loads), the latin
// fonts the page loads at boot, and the manifest and icons.
//
// The page is network-first, so a deploy reaches the player on their next load whenever they are online. Offline, on a line
// that carries nothing and while the host turns visitors away they get the page this version installed, never one fetched
// later: a later page may belong to a newer deploy whose chunks this version does not hold. Built chunks have the hash of
// their content in their name and never change, so they are served from the cache first. Any other file of this site (the
// CJK fonts once a player has picked that language, and the precached fonts and icons) is served from the cache and
// refreshed in the background, so none of those may be a file that the code of one version reads differently from the next.
// The models, sixty megabytes of the game's seventy, and the sheets the land is cut from are kept as they are met and not
// fetched ahead: a first visit on a phone paid for every monster and weapon of the game while its land streamed in. A stand-in
// body is drawn offline for one never met. Range requests (the music, which an <audio> element streams in parts) and other sites
// pass straight through: a partial response cannot be cached.
const { version, precache, models = [] } = self.__CRAFTY_SW__;
const PRECACHE = `crafty-precache-${version}`;
const RUNTIME = 'crafty-runtime';
const MODELS = 'crafty-models';
const PAGE = '/';
// A file is the same whoever asks: a host that answers with `Vary: Origin` must not hide a kept copy from a request that
// carries another Origin than the install's did (the page's own scripts are asked for in cors mode).
const ANYONE = { ignoreVary: true };
const hashed = (url) => url.startsWith('/assets/');

// A failed write leaves the file uncached; the response the network gave still reaches the page.
const keep = (cacheName, request, res) => caches.open(cacheName).then((cache) => cache.put(request, res)).catch(() => {});

// A built chunk an earlier version already holds is copied across rather than downloaded again: a deploy that changed
// only the app code leaves three, rapier and r3f where they were. Chunks may come from the HTTP cache, which the page has
// just filled with most of them; their names change with their content, so no copy there can be stale. The page, the
// fonts and the icons keep their names across deploys, so they are fetched again, revalidated against the server.
// Two at a time and behind all else: a browser installs a new version by itself as the page opens, and the four hundred files asked for together
// took the line and the disk from the world that was coming in.
async function install() {
  const cache = await caches.open(PRECACHE), left = precache.slice();
  await cache.put(NEWEST, new Response(''));
  const one = async (url) => {
    const held = hashed(url) ? await caches.match(url, ANYONE) : undefined;
    if (held) return cache.put(url, held);
    // The host would have the page ask about each again (public/_headers); under its name a chunk is the same for good. What it was told while the chunk was not there yet it asks again.
    let res = await fetch(url, { cache: hashed(url) ? 'force-cache' : 'no-cache', priority: 'low' });
    if (!res.ok && hashed(url)) res = await fetch(url, { cache: 'reload', priority: 'low' });
    if (!res.ok) throw new Error(`precache ${url}: ${res.status}`);
    return cache.put(url, res);
  };
  const lane = async () => { for (let url = left.shift(); url !== undefined; url = left.shift()) await one(url); };
  await Promise.all([lane(), lane()]);
}

// The new version takes over once no page of the old one is open (no skipWaiting), so a running game never meets a
// cache that has lost the chunks it still lazy-loads. Older versions' precaches go then, and so do the runtime copies
// of the files this version precached: the runtime copy is looked at first, and one fetched under an older version
// would hide the icon or manifest this version installed.
// The models this version still draws stay, whichever version met them.
async function activate() {
  const met = await caches.open(MODELS);
  for (const url of models) {
    const held = !(await met.match(url, ANYONE)) && await caches.match(url, ANYONE);
    if (held) await met.put(url, held).catch(() => {});
  }
  for (const { url } of await met.keys()) if (!models.includes(new URL(url).pathname)) await met.delete(url);
  for (const name of await caches.keys()) {
    if (name.startsWith('crafty-precache-') && name !== PRECACHE) await caches.delete(name);
  }
  const runtime = await caches.open(RUNTIME);
  await Promise.all(precache.map((url) => runtime.delete(url)));
  // Until 2026-12-24 the land's sheets lay here, under one name for good.
  for (const { url } of await runtime.keys()) if (/^\/(foliage|ground|range|rift|surfaces)\//.test(new URL(url).pathname)) await runtime.delete(url);
  // The browser asks for the page while this worker is still starting, rather than after.
  await self.registration?.navigationPreload?.enable();
}

// A line that is up and carries nothing (a train, one bar) does not fail: the browser gives it about a minute, and the player looks
// at a white page. After this long the kept game opens. The newer version still comes: the browser asks for /sw.js with every
// opening, this one too, and the next page over a line that answers is the newest.
const PATIENCE_MS = 3000;
// What a host says when it turns everybody away: too many have come, its month is used up, or what stands there is broken.
const turnsAway = (res) => res.status >= 500 || res.status === 402 || res.status === 429;

// The kept page is the newest this browser has seen: a mark beside it says so while that is true. On the first visit after a deploy the line's page
// runs under the last version's worker, whose own page is then the older game, and it stays that where the new version's install broke off or found no
// room. An older game is not opened because a line is slow, only where it fails; what it may do with a world the newer one saved is
// src/game/newerSave.ts's. The mark is taken away and not made at that moment, for a full disk still takes away.
const NEWEST = '/the-kept-page-is-the-newest';
const buildOf = (html) => /<meta name="build" content="([^"]*)/.exec(html)?.[1] ?? html;
async function seen(res) {
  const now = buildOf(await res.text());
  for (const name of await caches.keys()) {
    if (!name.startsWith('crafty-precache-')) continue;
    const cache = await caches.open(name), held = await cache.match(PAGE, ANYONE);
    if (held && buildOf(await held.text()) !== now) await cache.delete(NEWEST);
  }
}

// A store that is broken, or never answers, holds nothing up.
const kept = (path) => Promise.race([
  caches.open(PRECACHE).then((cache) => cache.match(path, ANYONE)).catch(() => undefined),
  new Promise((go) => { setTimeout(go, PATIENCE_MS); }),
]);

/** `patient`: a friend's invitation, or worlds on their way from another address, want the line anyway, and the newest game. */
async function page(request, { early, patient, waitUntil }) {
  const asked = (async () => (await early) ?? fetch(request))();
  waitUntil(asked.then((res) => (res.ok ? seen(res.clone()) : undefined)).catch(() => {})); // the browser's own request is let go only once it has ended
  const came = asked.then((res) => !turnsAway(res), () => false);
  const late = new Promise((go) => { if (!patient) setTimeout(async () => { if (await kept(NEWEST)) go(false); }, PATIENCE_MS); });
  return (await Promise.race([came, late]) ? undefined : await kept(PAGE)) ?? asked;
}

// A file lost on the way is asked for again here, before the page hears of it. Chrome and Firefox keep a lost module as lost
// for as long as the page is open: the page asks for the chunk itself under another name (vite.config.js __again), but one that
// two chunks share is imported by its plain name, and every later ask for either would meet the same loss.
async function fetchAgain(request) {
  for (const ms of [500, 1500, 4000]) {
    // While a new version goes out a page of it can be there before its files are: such a "not found" is asked again too, for two seconds. A longer wait is
    // the page's own (index.html, vite.config.js __again).
    try { const res = await fetch(request); if (res.status !== 404 || ms === 4000) return res; } catch (err) { if (self.navigator?.onLine === false || request.signal?.aborted) throw err; }
    await new Promise((go) => { setTimeout(go, ms); });
  }
  return fetch(request);
}

async function chunk(request, waitUntil) {
  const held = await caches.match(request, ANYONE);
  if (held) return held;
  const res = await fetchAgain(request);
  if (res.ok) waitUntil(keep(models.includes(new URL(request.url).pathname) ? MODELS : PRECACHE, request, res.clone()));
  return res;
}

// The runtime copy is looked at first because it is the one refreshed on every use; the precache's copy of a font or
// icon is the one this version installed.
async function staleWhileRevalidate(request, waitUntil) {
  const held = (await (await caches.open(RUNTIME)).match(request, ANYONE)) ?? (await caches.match(request, ANYONE));
  const fresh = fetch(request).then((res) => {
    if (res.ok && res.status === 200) waitUntil(keep(RUNTIME, request, res.clone()));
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
self.addEventListener('fetch', (/** @type {any} */ event) => {
  const { request } = event;
  const waitUntil = (p) => event.waitUntil(p);
  if (request.method !== 'GET' || request.headers.has('range')) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname === '/sw.js') return;
  if (request.mode === 'navigate') {
    if (url.pathname === PAGE) event.respondWith(page(request, { early: event.preloadResponse, patient: url.search !== '', waitUntil }));
  } else if (request.cache === 'no-store') return; // the game asks whether the line answers (src/utils/openAgain.ts), and a kept file would say yes
  else if (hashed(url.pathname)) event.respondWith(chunk(request, waitUntil));
  // This build's own list or none (src/render/askAhead.ts): the last one's asks for what is no longer drawn.
  else if (url.pathname.endsWith('-programs.bin')) event.respondWith(fetch(request).catch(() => new Response(null, { status: 204 })));
  else event.respondWith(staleWhileRevalidate(request, waitUntil));
});
