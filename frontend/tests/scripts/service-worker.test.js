import { afterEach, describe, it, expect, vi } from 'vitest';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';
import { serviceWorker } from '../../vite.config.js';

// The offline copy: src/pwa/sw.js run as the browser runs it (one global scope, its own event listeners), over a Cache
// API that keeps real Response objects in maps, and a network that answers from a table or is down. The build half
// runs the plugin's own generateBundle over a bundle of file names.
//
// Sited in tests/scripts/ although its subject is behaviour, as kill-test-procs.test.js is: it has to read sw.js to run
// it (a worker script cannot be imported as a module), and a gate that reads a file joins the frozen source-grep
// population. No assertion greps the worker's source; each is on what the worker or the plugin does.

const ORIGIN = 'https://crafty.test';
const SOURCE = readFileSync(new URL('../../src/pwa/sw.js', import.meta.url), 'utf8');
const abs = (u) => new URL(typeof u === 'string' ? u : u.url, ORIGIN).href;

function cacheStorage({ full = false } = {}) {
  const stores = new Map();
  const refused = [];
  const open = async (name) => {
    if (!stores.has(name)) {
      const m = new Map();
      stores.set(name, {
        entries: m,
        // A copy that varies by Origin answers only a request with the Origin it was stored under (none: a worker's own).
        match: async (req, opts) => {
          const held = m.get(abs(req));
          const hidden = held?.headers.get('vary') === 'Origin' && !opts?.ignoreVary && req.headers?.get('origin');
          return hidden ? undefined : held?.clone();
        },
        delete: async (req) => m.delete(abs(req)),
        keys: async () => [...m.keys()].map((url) => ({ url })),
        put: async (req, res) => {
          if (storage.full) { refused.push(new URL(abs(req)).pathname); throw new DOMException('quota', 'QuotaExceededError'); }
          m.set(abs(req), res);
        },
      });
    }
    return stores.get(name);
  };
  const storage = {
    full,
    stores,
    refused,
    open,
    keys: async () => [...stores.keys()],
    delete: async (name) => stores.delete(name),
    match: async (req, opts) => {
      for (const s of stores.values()) { const hit = await s.match(req, opts); if (hit) return hit; }
      return undefined;
    },
  };
  return storage;
}

// A worker with the given precache list, and a network that serves `files` (path -> body) while `online.up` is true.
// `online.answers` is how long the network takes, on the test's own clock; `online.status` what a host in trouble says to everything.
function worker({ version = 'v2', precache = ['/'], models = [], files = {}, headers = {}, caches = cacheStorage() } = {}) {
  const listeners = {};
  const online = { up: true, answers: 0, status: 200, fetched: [], modes: {} };
  const fetch = async (req, init) => {
    const path = new URL(abs(req)).pathname;
    online.fetched.push(path);
    online.modes[path] = init?.cache;
    if (online.drops > 0) { online.drops -= 1; throw new TypeError('Failed to fetch'); }
    if (online.early > 0) { online.early -= 1; return new Response('', { status: 404 }); }
    if (!online.up) throw new TypeError('Failed to fetch');
    if (online.answers) await new Promise((go) => { setTimeout(go, online.answers); });
    if (online.status !== 200) return new Response('come back tomorrow', { status: online.status });
    return path in files ? new Response(files[path], { status: 200, headers }) : new Response('missing', { status: 404 });
  };
  const self = {
    __CRAFTY_SW__: { version, precache, models },
    location: { origin: ORIGIN },
    addEventListener: (type, fn) => { listeners[type] = fn; },
  };
  runInNewContext(SOURCE, { self, caches, fetch, URL, Response, Error, TypeError, DOMException, Promise, setTimeout: (go, ms, ...with_) => setTimeout(go, vi.isFakeTimers() ? ms : 0, ...with_) });
  const lifecycle = async (type) => {
    let done;
    listeners[type]({ waitUntil: (p) => { done = p; } });
    await done;
  };
  const request = async (path, { mode = 'cors', method = 'GET', headers = {}, early, cache = 'default', shown } = {}) => {
    let responded = null;
    const later = [];
    listeners.fetch({
      request: { url: abs(path), method, mode, cache, headers: new Headers(headers) },
      preloadResponse: early,
      respondWith: (p) => { responded = p; },
      waitUntil: (p) => { later.push(p); },
    });
    if (!responded) return null;
    const res = await responded;
    shown?.(await res.clone().text()); // before what is done behind the player's back
    // Work the worker hands to waitUntil may hand on more; wait until none is added.
    for (let n = -1; n !== later.length;) { n = later.length; await Promise.all(later); }
    return res;
  };
  return { caches, online, lifecycle, request };
}

const text = async (res) => (res ? res.text() : null);

describe('service worker — install and activate', () => {
  const precache = ['/', '/assets/index-a.js', '/assets/three-b.js', '/icon-192.png'];
  const files = { '/': 'page', '/assets/index-a.js': 'app', '/assets/three-b.js': 'three', '/icon-192.png': 'icon' };

  it('precaches every listed file', async () => {
    const w = worker({ precache, files });
    await w.lifecycle('install');
    const held = w.caches.stores.get('crafty-precache-v2').entries;
    expect([...held.keys()].map((u) => new URL(u).pathname)).toEqual(expect.arrayContaining(precache));
  });

  it('copies a built chunk an older version already holds, and fetches the page and icons fresh', async () => {
    const caches = cacheStorage();
    const old = await caches.open('crafty-precache-v1');
    await old.put('/assets/three-b.js', new Response('three'));
    await old.put('/', new Response('old page'));
    await old.put('/icon-192.png', new Response('old icon'));
    const w = worker({ precache, files, caches });
    await w.lifecycle('install');
    expect(w.online.fetched.sort()).toEqual(['/', '/assets/index-a.js', '/icon-192.png']);
    const held = w.caches.stores.get('crafty-precache-v2');
    expect(await text(await held.match('/'))).toBe('page');
    expect(await text(await held.match('/icon-192.png')), 'a changed icon keeps its name, so the old copy would stick').toBe('icon');
  });

  // The page has just downloaded most chunks into the HTTP cache; 'reload' would download them all a second time.
  it('lets a built chunk come from the HTTP cache, and revalidates the files that keep their names', async () => {
    const w = worker({ precache, files });
    await w.lifecycle('install');
    expect(w.online.modes).toEqual({ '/': 'no-cache', '/assets/index-a.js': 'force-cache', '/assets/three-b.js': 'force-cache', '/icon-192.png': 'no-cache' });
  });

  it('fails the install when a listed file is missing, so no half precache is used', async () => {
    const w = worker({ precache: [...precache, '/assets/gone.js'], files });
    await expect(w.lifecycle('install')).rejects.toThrow(/gone\.js: 404/);
  });

  it("activating drops older versions' precaches and keeps the runtime cache", async () => {
    const caches = cacheStorage();
    await caches.open('crafty-precache-v1');
    await caches.open('crafty-runtime');
    const w = worker({ precache, files, caches });
    await w.lifecycle('install');
    await w.lifecycle('activate');
    expect([...caches.stores.keys()].sort()).toEqual(['crafty-models', 'crafty-precache-v2', 'crafty-runtime']);
  });

  it('a model is kept once it is met, by whichever version, until no version draws it; none is fetched ahead', async () => {
    const caches = cacheStorage();
    const old = await caches.open('crafty-precache-v1'); // a version that fetched every model
    for (const f of ['/assets/husk-a.glb', '/assets/boar-b.glb']) await old.put(f, new Response(f));
    const models = ['/assets/husk-a.glb', '/assets/ox-c.glb'];
    const w = worker({ precache, models, files: { ...files, '/assets/ox-c.glb': 'ox', '/assets/dragon-d.glb': 'dragon' }, caches });
    await w.lifecycle('install');
    await w.lifecycle('activate');
    expect(w.online.fetched.filter((f) => f.endsWith('.glb'))).toEqual([]);
    expect(await text(await w.request('/assets/ox-c.glb'))).toBe('ox');
    const next = worker({ version: 'v3', precache, models: [...models, '/assets/dragon-d.glb'], files, caches });
    await next.lifecycle('install');
    await next.lifecycle('activate');
    next.online.up = false;
    expect([await text(await next.request('/assets/husk-a.glb')), await text(await next.request('/assets/ox-c.glb'))]).toEqual(['/assets/husk-a.glb', 'ox']);
    expect([...caches.stores.get('crafty-models').entries.keys()].map((u) => new URL(u).pathname).sort()).toEqual(models);
  });

  // Under one name for good they were drawn from the last version's copy on the first visit after an update.
  it('a sheet the last version kept is not what this one draws, and those from before their names changed with them are thrown away', async () => {
    const caches = cacheStorage();
    const runtime = await caches.open('crafty-runtime');
    for (const f of ['/ground/colour.avif', '/rift/plates.png', '/fonts/cjk.woff2']) await runtime.put(f, new Response(f));
    const old = worker({ version: 'v1', files: { '/assets/colour-1.avif': 'eight layers' }, caches }); // it knows of no sheets, and keeps one with its chunks
    expect(await text(await old.request('/assets/colour-1.avif'))).toBe('eight layers');
    const sheets = { '/assets/colour-2.avif': 'nine layers' };
    expect(await text(await worker({ version: 'v1', files: sheets, caches }).request('/assets/colour-2.avif')), 'the new page under the old worker').toBe('nine layers');
    const w = worker({ precache, models: Object.keys(sheets), files, caches });
    await w.lifecycle('install');
    await w.lifecycle('activate');
    w.online.up = false;
    expect(await text(await w.request('/assets/colour-2.avif')), 'handed over, not fetched again').toBe('nine layers');
    expect([...runtime.entries.keys()].map((u) => new URL(u).pathname)).toEqual(['/fonts/cjk.woff2']);
    expect(await caches.match('/assets/colour-1.avif')).toBeUndefined();
  });

  it("an older version's runtime copy of a precached icon does not hide the one this version installed", async () => {
    const caches = cacheStorage();
    const runtime = await caches.open('crafty-runtime');
    await runtime.put('/icon-192.png', new Response('old icon'));
    await runtime.put('/fonts/cjk.woff2', new Response('font'));
    const w = worker({ precache, files, caches });
    await w.lifecycle('install');
    await w.lifecycle('activate');
    w.online.up = false;
    expect(await text(await w.request('/icon-192.png'))).toBe('icon');
    expect(await text(await w.request('/fonts/cjk.woff2')), 'a file this version does not precache keeps its runtime copy').toBe('font');
  });
});

describe('service worker — serving', () => {
  const precache = ['/', '/assets/index-a.js', '/icon-192.png'];
  const files = { '/': 'page v2', '/assets/index-a.js': 'app', '/assets/later-b.js': 'later', '/icon-192.png': 'icon', '/fonts/cjk.woff2': 'font', '/music/day.mp3': 'mp3' };
  const installed = async (opts = {}) => { const w = worker({ precache, files, ...opts }); await w.lifecycle('install'); w.online.fetched = []; return w; };

  // A page fetched later may belong to a newer deploy, whose chunks this version does not hold: kept, it would open
  // offline and fail to load them.
  it('the page comes from the network while online; offline it is the page this version installed', async () => {
    const w = await installed();
    files['/'] = 'page v3';
    try {
      expect(await text(await w.request('/', { mode: 'navigate' }))).toBe('page v3');
      w.online.up = false;
      expect(await text(await w.request('/', { mode: 'navigate' }))).toBe('page v2');
    } finally { files['/'] = 'page v2'; }
  });

  it('offline the game opens whatever its address asks, and no other page of the site turns into it', async () => {
    const w = await installed();
    w.online.up = false;
    expect(await text(await w.request('/?speed', { mode: 'navigate' }))).toBe('page v2');
    expect(await w.request('/privacy.html', { mode: 'navigate' }), 'left to the browser').toBeNull();
  });

  describe('a line that is up', () => {
    afterEach(() => { vi.useRealTimers(); });
    /** What the player looks at after so many seconds of waiting for `path`: null is a white page. */
    const after = async (w, seconds, path = '/') => {
      let page = null;
      void w.request(path, { mode: 'navigate', shown: (t) => { page = t; } });
      await vi.advanceTimersByTimeAsync(seconds * 1000);
      return page;
    };

    it('and carries nothing opens the kept game after a few seconds, and the newest once it carries again', async () => {
      const w = await installed();
      files['/'] = 'page v3';
      vi.useFakeTimers();
      try {
        w.online.answers = 60_000;
        expect(await after(w, 5)).toBe('page v2');
        expect(await after(w, 5, '/?join=ABCDEF'), 'a friend is met over the line or not at all').toBeNull();
        w.online.answers = 1500;
        expect(await after(w, 5), 'a slow line is waited for').toBe('page v3');
      } finally { files['/'] = 'page v2'; }
    });

    // It would open the world the newer one saved: whoever played the day's new version once got the one before it at every slow opening.
    it('and is only slow never opens a game older than the last one seen here; one that fails does', async () => {
      const w = await installed();
      files['/'] = 'page v3';
      try {
        expect(await text(await w.request('/', { mode: 'navigate' }))).toBe('page v3');
        vi.useFakeTimers();
        w.online.answers = 3500;
        expect([await after(w, 3.4), await after(w, 3.6)]).toEqual([null, 'page v3']);
        w.online.up = false;
        expect(await after(w, 1)).toBe('page v2');
        // The version that has installed since is the newest again.
        const next = worker({ version: 'v3', precache, files, caches: w.caches });
        await next.lifecycle('install');
        await next.lifecycle('activate');
        next.online.answers = 60_000;
        expect(await after(next, 4)).toBe('page v3');
      } finally { files['/'] = 'page v2'; }
    });

    it('and one that is dead both have a game for a device with no room for the next version', async () => {
      const w = await installed(), next = worker({ version: 'v3', precache, files, caches: w.caches });
      w.caches.full = true;
      files['/'] = 'page v3';
      try {
        await expect(next.lifecycle('install')).rejects.toThrow('quota');
        expect(await text(await w.request('/', { mode: 'navigate' }))).toBe('page v3');
        w.online.up = false;
        expect([await text(await w.request('/', { mode: 'navigate' })), await text(await w.request('/assets/index-a.js'))]).toEqual(['page v2', 'app']);
        Object.assign(w.online, { up: true, answers: 3500 });
        vi.useFakeTimers();
        expect(await after(w, 4)).toBe('page v3');
      } finally { files['/'] = 'page v2'; }
    });

    // scripts/ci/live.mjs stepBack: a new commit with the date of the game it brings back.
    it('brings the good game back to who has a later, broken one here, whatever its date: at once where it answers in time, and at the next opening where not', async () => {
      const page = (build) => `<meta name="build" content="${build}">`, broken = page('b 2026-12-25T10:00:00.000Z'), good = page('c 2026-12-25T09:00:00.000Z');
      const player = async () => { const net = { ...files, '/': broken }, w = await installed({ files: net }); net['/'] = good; return { w, net }; };
      const { w, net } = await player();
      expect(await text(await w.request('/', { mode: 'navigate' }))).toBe(good);
      const slow = (await player()).w;
      vi.useFakeTimers();
      for (const it of [w, slow]) it.online.answers = 3500;
      expect([await after(slow, 3.1), await after(slow, 3.6), await after(w, 3.6)], 'nothing here knows yet that it was taken off').toEqual([broken, good, good]);
      const next = worker({ version: 'v3', precache, files: net, caches: w.caches });
      await next.lifecycle('install');
      await next.lifecycle('activate');
      next.online.up = false;
      expect([await after(next, 1), [...w.caches.stores.keys()].filter((name) => name.includes('precache'))]).toEqual([good, ['crafty-precache-v3']]);
    });

    it.each([['cannot be opened', () => Promise.reject(new Error('UnknownError'))], ['never answers', () => new Promise(() => {})]])('is not lost where the store of the kept files %s', async (_, open) => {
      const w = await installed();
      w.caches.open = open;
      vi.useFakeTimers();
      w.online.answers = 3500;
      expect(await after(w, 4)).toBe('page v2');
      Object.assign(w.online, { answers: 0, status: 503 });
      expect(await after(w, 4), "the host's own words").toBe('come back tomorrow');
    });

    it('and holds nothing here to open is waited for as long as it takes', async () => {
      const w = worker({ precache, files });
      vi.useFakeTimers();
      w.online.answers = 20_000;
      expect(await after(w, 21)).toBe('page v2');
    });
  });

  it('a host that turns visitors away opens the kept game; one that sends them elsewhere, or asks who they are, is heard', async () => {
    const w = await installed();
    for (const status of [402, 429, 500, 503]) {
      w.online.status = status;
      expect(await text(await w.request('/', { mode: 'navigate' })), String(status)).toBe('page v2');
    }
    w.online.status = 403;
    expect((await w.request('/', { mode: 'navigate' })).status).toBe(403);
    const none = worker({ precache, files });
    none.online.status = 503;
    expect(await text(await none.request('/', { mode: 'navigate' })), 'nothing is kept: its own words').toBe('come back tomorrow');
  });

  it('the game asking whether the line answers is not told yes by a kept file', async () => {
    const w = await installed();
    expect(await w.request('/', { cache: 'no-store' })).toBeNull();
  });

  it('takes the page the browser asked for while the worker was starting, and asks itself where there is none', async () => {
    const w = await installed();
    expect(await text(await w.request('/', { mode: 'navigate', early: Promise.resolve(new Response('early')) }))).toBe('early');
    expect(w.online.fetched).toEqual([]);
    expect(await text(await w.request('/', { mode: 'navigate', early: Promise.resolve(undefined) }))).toBe('page v2');
    expect(await text(await w.request('/', { mode: 'navigate', early: Promise.reject(new TypeError('offline')) }))).toBe('page v2');
  });

  it('a built chunk comes from the cache without touching the network', async () => {
    const w = await installed();
    expect(await text(await w.request('/assets/index-a.js'))).toBe('app');
    expect(w.online.fetched).toEqual([]);
  });

  it('a built chunk lost on the way is asked for again before the page hears of it, which would keep it as lost', async () => {
    const w = worker({ files: { '/assets/shared.js': 'both parts' } });
    w.online.drops = 2;
    expect(await text(await w.request('/assets/shared.js'))).toBe('both parts');
    w.online.up = false;
    expect(await text(await w.request('/assets/shared.js')), 'what came was not kept').toBe('both parts');
    await expect(w.request('/assets/other.js')).rejects.toThrow('Failed to fetch');
  });

  it('a page that was there before its files, as a new version went out, gets them once they are', async () => {
    const w = worker({ files: { '/assets/shared.js': 'both parts' } });
    w.online.early = 2;
    expect(await text(await w.request('/assets/shared.js'))).toBe('both parts');
  });

  it('a host that varies its answers by Origin does not hide the kept copies from the page', async () => {
    const w = await installed({ headers: { vary: 'Origin' } });
    w.online.up = false;
    const asPage = { headers: { origin: ORIGIN } };
    expect(await text(await w.request('/assets/index-a.js', asPage))).toBe('app');
    expect(await text(await w.request('/icon-192.png', asPage))).toBe('icon');
    expect(await text(await w.request('/', { mode: 'navigate', ...asPage }))).toBe('page v2');
  });

  it('another file of the site is kept on first use and served offline after', async () => {
    const w = await installed();
    expect(await text(await w.request('/fonts/cjk.woff2'))).toBe('font');
    w.online.up = false;
    expect(await text(await w.request('/fonts/cjk.woff2'))).toBe('font');
  });

  it("the list of the first picture's programs is this build's or none: never the last one's", async () => {
    const w = await installed({ files: { ...files, '/first-programs.bin': '[1]' } });
    expect(await text(await w.request('/first-programs.bin'))).toBe('[1]');
    w.online.up = false;
    expect((await w.request('/first-programs.bin')).status, 'nothing, and no complaint').toBe(204);
  });

  it('a precached icon is served offline on its first request', async () => {
    const w = await installed();
    w.online.up = false;
    expect(await text(await w.request('/icon-192.png'))).toBe('icon');
  });

  it('a file the network delivered still reaches the page when the cache cannot take it', async () => {
    const w = await installed();
    const full = worker({ precache, files, caches: cacheStorage({ full: true }) });
    expect(await text(await full.request('/assets/later-b.js'))).toBe('later');
    expect(await text(await full.request('/fonts/cjk.woff2'))).toBe('font');
    expect(full.caches.refused, 'control: both writes were tried and refused').toEqual(['/assets/later-b.js', '/fonts/cjk.woff2']);
    expect(await text(await w.request('/assets/later-b.js')), 'control: the same request with room in the cache').toBe('later');
  });

  it('range requests, other sites, other methods and the worker itself pass straight through', async () => {
    const w = await installed();
    expect(await w.request('/music/day.mp3', { headers: { range: 'bytes=0-' } })).toBeNull();
    expect(await w.request('https://elsewhere.test/x.js')).toBeNull();
    expect(await w.request('/api', { method: 'POST' })).toBeNull();
    expect(await w.request('/sw.js')).toBeNull();
    expect(await w.request('/assets/index-a.js'), 'control: a chunk is answered').not.toBeNull();
  });
});

describe('service worker — what a build precaches', () => {
  // A bundle as Rolldown hands it to generateBundle: chunks carry `code`, assets `source`.
  const emit = (fileNames, { content = {}, modules = {}, ...opts } = {}) => {
    const emitted = [];
    const bundle = Object.fromEntries(fileNames.map((f) => [f, f.endsWith('.js') ? { fileName: f, code: content[f] ?? f, moduleIds: modules[f] ?? [`/app/src/${f}`] } : { fileName: f, source: content[f] ?? f }]));
    serviceWorker(opts).generateBundle.handler.call({ emitFile: (f) => emitted.push(f) }, {}, bundle);
    const [file] = emitted;
    const header = file.source.slice(0, file.source.indexOf('\n'));
    return { file, ...JSON.parse(header.replace('self.__CRAFTY_SW__ = ', '').replace(/;$/, '')) };
  };
  const BUILT = ['index.html', 'assets/index-a.js', 'assets/three-b.js', 'assets/BossEntity-c.js', 'assets/terrain.worker-d.js', 'assets/index-e.css'];

  // The oracle is the fonts folder, not fonts.css: every font there is loaded at boot except the CJK faces, which load
  // at the first Chinese character drawn, and the storybook's, which load as it is opened.
  it('precaches the fonts loaded at boot, so an offline start has its UI fonts, and not the CJK ones', () => {
    const { precache } = emit(BUILT);
    const cjk = ['theme/cjkFonts.css', 'ui/book/bookFaces.css'].map((f) => readFileSync(new URL(`../../src/${f}`, import.meta.url), 'utf8')).join('\n');
    const all = readdirSync(new URL('../../public/fonts', import.meta.url)).filter((f) => /\.(woff2?|ttf|otf)$/.test(f)).map((f) => `/fonts/${f}`);
    const lazy = all.filter((f) => cjk.includes(`url('${f}')`));
    expect(lazy.length, 'control: the CJK faces are found in the folder').toBeGreaterThan(0);
    expect(precache.filter((f) => f.startsWith('/fonts/')).sort()).toEqual(all.filter((f) => !lazy.includes(f)).sort());
  });

  it('emits /sw.js listing the page, every file under assets/ and the icons, ahead of the worker source', () => {
    const { file, precache } = emit(BUILT);
    expect(file.fileName).toBe('sw.js');
    expect(file.source.endsWith(SOURCE)).toBe(true);
    expect(precache[0]).toBe('/');
    for (const f of BUILT.filter((n) => n.startsWith('assets/'))) expect(precache).toContain(`/${f}`);
    expect(precache).toContain('/manifest.webmanifest');
    expect(precache).not.toContain('/index.html');
  });

  // Every one there is: twelve megabytes of films were one line of a merge away from every phone's first install.
  it("lists the models, the films and the sheets apart from what an install fetches, which the title's picture is", () => {
    const heavy = readdirSync(new URL('../../src', import.meta.url), { recursive: true }).filter((f) => /\.(glb|avif|mp4|webm|mov)$/.test(f)).map((f) => `assets/${f.replace(/^.*\//, '').replace(/\.\w+$/, '-D8Ty$&')}`);
    const { precache, models } = emit([...BUILT, ...new Set(heavy)]);
    for (const kind of [/husk.*\.glb$/, /opening.*\.mp4$/, /colour.*\.avif$/]) expect(models.some((f) => kind.test(f)), `control: ${kind}`).toBe(true);
    expect(precache.filter((f) => heavy.includes(f.slice(1))).sort()).toEqual(['/assets/meadow-tall-D8Ty.avif', '/assets/meadow-wide-D8Ty.avif']);
    expect(precache.filter((f) => models.includes(f))).toEqual([]);
  });

  it('lists what the last giant is made of apart from what an install fetches', () => {
    // The giant's are packed, and its pictures are nobody else's.
    const met = ['assets/giant.glb-CKKZ0KIx.gz', 'assets/gold.bin-D9bTYY4U.gz', 'assets/grain-nSXhfMWH.webp', 'assets/husk-k.glb', 'assets/land.color-s8zPureE.webp'];
    const { precache, models } = emit([...BUILT, ...met, 'assets/grain-1xjC4kKm.js', 'assets/golden-crown-BWwW2tOn.webp']);
    expect(models).toEqual(met.map((f) => `/${f}`));
    expect(precache).toEqual(expect.arrayContaining(['/assets/grain-1xjC4kKm.js', '/assets/golden-crown-BWwW2tOn.webp']));
    expect(precache.filter((f) => models.includes(f))).toEqual([]);
  });

  it("precaches the renderer's code and Rapier's WebAssembly, without which nothing starts offline", () => {
    const needed = ['assets/three.webgpu-f.js', 'assets/rapier_wasm3d_bg-h.wasm'];
    const { precache } = emit([...BUILT, ...needed], { modules: { [needed[0]]: ['/app/node_modules/three/build/three.webgpu.js'] } });
    for (const f of needed) expect(precache).toContain(`/${f}`);
  });

  it('a renamed file gives a new version, and the same files the same one', () => {
    expect(emit(BUILT).version).toBe(emit([...BUILT].reverse()).version);
    const renamed = BUILT.map((f) => f.replace('index-a', 'index-b'));
    expect(emit(renamed, { content: { 'assets/index-b.js': 'assets/index-a.js' } }).version, 'the same bytes under a new name').not.toBe(emit(BUILT).version);
  });

  // The page and the public files keep their names across deploys; a version of names alone would leave the new copy
  // uninstalled behind a byte-identical /sw.js.
  it('a changed page, chunk or public file gives a new version under the same names', () => {
    const base = emit(BUILT).version;
    expect(emit(BUILT, { content: { 'index.html': '<meta name="theme-color" content="#000">' } }).version).not.toBe(base);
    expect(emit(BUILT, { content: { 'assets/index-a.js': 'changed' } }).version).not.toBe(base);
    const dir = mkdtempSync(join(tmpdir(), 'crafty-sw-'));
    try {
      writeFileSync(join(dir, 'icon.png'), 'v1');
      const publicDir = pathToFileURL(`${dir}/`);
      const before = emit(BUILT, { publicDir, publicFiles: ['/icon.png'] });
      expect(before.precache).toContain('/icon.png');
      expect(emit(BUILT, { publicDir, publicFiles: ['/icon.png'] }).version, 'control: the same bytes, the same version').toBe(before.version);
      writeFileSync(join(dir, 'icon.png'), 'v2');
      expect(emit(BUILT, { publicDir, publicFiles: ['/icon.png'] }).version).not.toBe(before.version);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('a changed worker gives a new version, so it never installs into the cache the old one serves', () => {
    const dir = mkdtempSync(join(tmpdir(), 'crafty-sw-'));
    try {
      const workerSource = join(dir, 'sw.js');
      writeFileSync(workerSource, 'one');
      const first = emit(BUILT, { workerSource });
      expect(emit(BUILT, { workerSource }).version, 'control: the same worker, the same version').toBe(first.version);
      writeFileSync(workerSource, 'two');
      expect(emit(BUILT, { workerSource }).version).not.toBe(first.version);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  // In Vite 8.4 / Rolldown, vite:build-import-analysis rewrites each chunk's preload list in a plain generateBundle; only
  // an ordered hook runs after it, so only then is the version a digest of the bytes shipped.
  it('runs after every unordered generateBundle, and watches every file it reads from disk', () => {
    const plugin = serviceWorker();
    expect(plugin.generateBundle.order).toBe('post');
    const watched = new Set();
    plugin.buildStart.call({ addWatchFile: (f) => watched.add(f) });
    const expected = ['src/pwa/sw.js', ...emit(BUILT).precache.filter((f) => f !== '/' && !f.startsWith('/assets/')).map((f) => `public${f}`)]
      .map((f) => fileURLToPath(new URL(`../../${f}`, import.meta.url)));
    expect(expected.length, 'control: the worker and the public files').toBeGreaterThan(5);
    expect([...watched].sort()).toEqual(expected.sort());
  });

  it('takes the worker as a path or a URL', () => {
    const dir = mkdtempSync(join(tmpdir(), 'crafty-sw-'));
    try {
      const workerSource = join(dir, 'sw.js');
      writeFileSync(workerSource, 'one');
      const watched = [];
      expect(() => serviceWorker({ workerSource }).buildStart.call({ addWatchFile: (f) => watched.push(f) })).not.toThrow();
      expect(watched).toContain(workerSource);
      expect(emit(BUILT, { workerSource: pathToFileURL(workerSource) }).version).toBe(emit(BUILT, { workerSource }).version);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('bytes moved from the page into the next file give a new version', () => {
    const files = ['index.html', 'assets/a.js'];
    const seam = '\nassets/a.js\n';
    expect(emit(files, { content: { 'index.html': 'p', 'assets/a.js': `q${seam}r` } }).version)
      .not.toBe(emit(files, { content: { 'index.html': `p${seam}q`, 'assets/a.js': 'r' } }).version);
  });

  it('refuses a public file that is not there, which would fail every install', () => {
    expect(() => emit(BUILT, { publicFiles: ['/warden-192.webp', '/renamed-icon.png'] })).toThrow(/public\/ has no \/renamed-icon\.png/);
    expect(() => emit(BUILT, { publicFiles: ['/warden-192.webp'] }), 'control: a file that is there').not.toThrow();
  });

  it('refuses a bundle with nothing under assets/, or no page yet to version', () => {
    expect(() => emit(['index.html'])).toThrow(/nothing under assets/);
    expect(() => emit(BUILT.filter((f) => f !== 'index.html'))).toThrow(/no index\.html/);
  });
});
