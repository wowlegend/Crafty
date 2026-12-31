// browserPage.js — a browser's tab without a browser: its own copy of every module of the game, its own window, storage,
// timers, workers and WebRTC, on a clock the test steps. Two of them in one process are two players' computers.
//
// WHY THE MODULES ARE REALLY SEPARATE. Each page is its own vite ModuleRunner over one dev server, so the server transforms
// a file once and every page evaluates it for itself: its own store, ecs, net/role, missions. An import() that the game makes
// later stays inside its page, which `vi.resetModules()` between two imports does not promise. Packages (three, React,
// zustand) are shared: they hold nothing of a player's.
//
// WHAT THE GAME SEES AS GLOBAL (`GLOBALS`) is handed to each module as an argument, so `window`, `localStorage` or
// `performance.now()` is that page's own. `performance.now()` starts again with each page, as it does in a browser: two
// players' clocks never read the same.
import { createServer } from 'vite';
import {
  ModuleRunner, createNodeImportMeta, ssrDynamicImportKey, ssrExportAllKey, ssrExportNameKey, ssrImportKey, ssrImportMetaKey, ssrModuleExportsKey,
} from 'vite/module-runner';
import { fileURLToPath } from 'node:url';
import { Script, constants } from 'node:vm';
import { createCoopHandler, createRooms } from '../../api/_coop/rooms.js';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const ORIGIN = 'https://game.test';
const EPOCH = Date.UTC(2026, 0, 5, 12);
export const FRAME_MS = 1000 / 30;

/* ---------- the modules ---------- */

const GLOBALS = ['globalThis', 'window', 'self', 'document', 'location', 'history', 'navigator', 'localStorage', 'sessionStorage', 'performance', 'Date', 'Math',
  'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'requestAnimationFrame', 'cancelAnimationFrame', 'fetch', 'crypto', 'Worker', 'RTCPeerConnection', 'BroadcastChannel', 'console'];
const KEYS = [ssrModuleExportsKey, ssrImportMetaKey, ssrImportKey, ssrDynamicImportKey, ssrExportAllKey, ssrExportNameKey];
const AsyncFunction = (async () => {}).constructor;

let serving = null;
/** The one server that turns the game's files into modules node can run. */
const server = () => (serving ??= createServer({
  root: ROOT, configFile: false, envFile: false, logLevel: 'error', appType: 'custom', cacheDir: 'node_modules/.vite-two-players',
  server: { middlewareMode: true, hmr: false, watch: null, ws: false }, optimizeDeps: { noDiscovery: true, include: [] },
}));
export const closeServer = async () => { await (await serving)?.close(); serving = null; };

/** Node's own import(), which vitest would otherwise take for its own and give a package's file a second copy. */
export const native = new Script('(file) => import(file)', { importModuleDynamically: constants.USE_MAIN_CONTEXT_DEFAULT_LOADER }).runInThisContext();
export const R3F = new URL('../../node_modules/@react-three/fiber/dist/react-three-fiber.esm.js', import.meta.url).href;

/** Each file asked of the server and compiled once, for however many pages run it. */
const asked = new Map(), compiled = new Map();
const ask = async (ssr, payload) => {
  const { name, data } = payload.data;
  if (name !== 'fetchModule') return ssr.hot.handleInvoke(payload);
  const [url, importer, options] = data, key = `${url} ${importer}`;
  // Whole, whatever the page that asks first has already: the next may have nothing.
  if (!asked.has(key)) asked.set(key, ssr.hot.handleInvoke({ ...payload, data: { ...payload.data, data: [url, importer, { ...options, cached: false }] } }));
  const answer = await asked.get(key);
  return answer.result ? { result: { ...answer.result } } : answer; // the runner writes on it
};
function realm(globals) {
  const values = GLOBALS.map((k) => globals[k]);
  return server().then(({ environments: { ssr } }) => new ModuleRunner({
    hmr: false, sourcemapInterceptor: false, createImportMeta: createNodeImportMeta, transport: { invoke: (payload) => ask(ssr, payload) },
  }, {
    startOffset: 0,
    async runInlinedModule(context, code, module) {
      let made = compiled.get(module.id);
      // In a function of its own: a module may name something `self`.
      if (made?.code !== code) compiled.set(module.id, (made = { code, run: new AsyncFunction(...KEYS, ...GLOBALS, `"use strict"; await (async () => {${code}\n})()\n//# sourceURL=${module.id}`) }));
      await made.run(...KEYS.map((k) => context[k]), ...values);
      Object.seal(context[ssrModuleExportsKey]);
    },
    // The CJS build of R3F that node picks requires a second three.
    runExternalModule: (file) => native(file.includes('/@react-three/fiber/dist/react-three-fiber.cjs') ? R3F : file),
  }));
}

/* ---------- the world both computers are in: its time, its network, the invite service ---------- */

/** Numbers that look random and are the same at every run. */
export function dice(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const turn = () => new Promise((done) => { setImmediate(done); });

/**
 * @param {{ seed?: number, delay?: number, loss?: number }} o `delay` ms each way between the two, and the share of packets
 *   lost: a state packet is gone, a word that must arrive comes later. Both may be changed while it runs (`wire`).
 */
export function makeSpace({ seed = 1, delay = 40, loss = 0 } = {}) {
  const roll = dice(seed);
  const space = { t: 0, roll, pages: [], wire: { delay, loss }, peers: new Map(), sent: 0 };
  const due = []; // { at, n, fn }, soonest first
  const held = new Set();
  let n = 0;
  space.at = (ms, fn) => {
    const job = { at: space.t + Math.max(0, ms), n: (n += 1), fn };
    let i = due.length;
    while (i > 0 && due[i - 1].at > job.at) i -= 1;
    due.splice(i, 0, job);
    return job;
  };
  space.drop = (job) => { const i = due.indexOf(job); if (i >= 0) due.splice(i, 1); };
  /** Real work (a module loading, the service hashing) that the stepped time waits for. */
  space.hold = (promise) => { const p = Promise.resolve(promise).catch(() => {}).finally(() => held.delete(p)); held.add(p); return promise; };
  const settle = async () => { await turn(); while (held.size) { await Promise.all(held); await turn(); } };
  /** `ms` of everybody's time: timers and packets in order, then a frame of every page that is shown. */
  space.run = async (ms, onFrame) => {
    await settle();
    for (const until = space.t + ms; space.t < until - 0.001;) {
      const next = Math.min(until, space.t + FRAME_MS);
      for (let ran = false; due.length && due[0].at <= next; ran = true) {
        if (ran && held.size) await settle();
        const job = due.shift();
        space.t = Math.max(space.t, job.at);
        job.fn();
      }
      const dt = FRAME_MS / 1000;
      space.t = next;
      for (const p of space.pages) if (!p.closed && !p.hidden) p.frame?.(dt);
      onFrame?.();
      await settle();
    }
  };

  const kept = new Map();
  const service = createCoopHandler({
    limit: () => true,
    rooms: createRooms({
      now: () => EPOCH + Math.round(space.t), sleep: async () => {}, random: (k) => Uint8Array.from({ length: k }, () => roll() * 256),
      store: { get: async (k) => JSON.parse(kept.get(k) ?? 'null'), set: async (k, v) => { kept.set(k, JSON.stringify(v)); }, delete: async (k) => { kept.delete(k); } },
    }),
  });
  space.fetch = (url, { body, method } = {}) => new Promise((done, fail) => {
    const asked = service(new Request(ORIGIN + url, { method, body, headers: { origin: ORIGIN, host: 'game.test' } }));
    space.hold(asked.then((res) => space.at(space.wire.delay, () => done(res)), fail));
  });
  return space;
}

/** WebRTC between the pages of one space: two agreed channels, the sure one in order and never lost, the fast one neither. */
function peerConnection(page) {
  const { space } = page;
  let last = space.peers.size;
  return class RTCPeerConnection {
    constructor() { this.id = (last += 1) * 10 + page.n; space.peers.set(this.id, this); page.connections.push(this); this.channels = new Map(); this.connectionState = 'new'; this.iceGatheringState = 'complete'; this.localDescription = null; this.heard = {}; this.to = null; this.page = page; }
    addEventListener(type, fn) { (this.heard[type] ??= []).push(fn); }
    turn(state) { if (this.connectionState === 'closed' || this.connectionState === state) return; this.connectionState = state; for (const fn of this.heard.connectionstatechange ?? []) fn(); }
    createDataChannel(label, { id, ordered = true }) {
      const pc = this;
      const channel = {
        label, readyState: 'connecting', bufferedAmount: 0, binaryType: 'blob', onmessage: null, onclose: null, onopen: null, lastAt: 0,
        send(data) {
          if (this.readyState !== 'open') throw new DOMException('not open', 'InvalidStateError');
          if ((data.byteLength ?? Buffer.byteLength(data)) > 16384) throw new TypeError('larger than every browser takes');
          space.sent += 1;
          const { delay, loss } = space.wire, lost = space.roll() < loss;
          if (lost && !ordered) return;
          const copy = typeof data === 'string' ? data : data.slice(0);
          const at = space.t + delay * (1 + space.roll() * 0.3) + (lost ? 200 + 2 * delay : 0);
          this.lastAt = ordered ? Math.max(at, this.lastAt) : at;
          space.at((ordered ? this.lastAt : at) - space.t, () => {
            const comes = () => { const c = pc.to?.channels.get(id); if (c?.readyState === 'open' && !pc.to.page.closed && !pc.page.unplugged && !pc.to.page.unplugged) c.onmessage?.({ data: copy }); };
            if (pc.to?.page.asleep) pc.to.page.asleep.push(comes); else comes();
          });
        },
      };
      this.channels.set(id, channel);
      return channel;
    }
    async createOffer() { return { type: 'offer', sdp: `v=0\r\ns=${this.id}\r\n` }; }
    async createAnswer() { return { type: 'answer', sdp: `v=0\r\ns=${this.id}\r\n` }; }
    async setLocalDescription(d) { this.localDescription = d; }
    async setRemoteDescription({ type, sdp }) {
      this.to = space.peers.get(Number(/s=(\d+)/.exec(sdp)[1]));
      if (type !== 'answer') return;
      space.at(space.wire.delay * 2, () => {
        if ([this, this.to].some((pc) => pc.connectionState === 'closed' || pc.page.closed)) return;
        this.to.to = this;
        for (const pc of [this.to, this]) { pc.turn('connected'); for (const c of pc.channels.values()) { c.readyState = 'open'; c.onopen?.({}); } }
      });
    }
    async getStats() { return new Map(); }
    close() {
      if (this.connectionState === 'closed') return;
      this.connectionState = 'closed';
      const { to } = this;
      const after = Math.max(space.t + space.wire.delay, ...[...this.channels.values()].map((c) => c.lastAt)) - space.t;
      for (const c of this.channels.values()) c.readyState = 'closed';
      if (to) space.at(after + 1, () => { for (const c of to.channels.values()) if (c.readyState === 'open') { c.readyState = 'closed'; if (!to.page.closed) c.onclose?.({}); } });
    }
    /** The computer went out like a light: nobody says goodbye, and the other browser notices by itself. */
    vanish() {
      const { to } = this;
      this.connectionState = 'closed';
      for (const c of this.channels.values()) c.readyState = 'closed';
      if (to) { space.at(5000, () => to.turn('disconnected')); space.at(25000, () => to.turn('failed')); }
    }
  };
}

/* ---------- a page ---------- */

export function makeStorage() {
  const kept = new Map();
  return { getItem: (k) => kept.get(String(k)) ?? null, setItem: (k, v) => { kept.set(String(k), String(v)); }, removeItem: (k) => { kept.delete(String(k)); }, clear: () => kept.clear(), key: (i) => [...kept.keys()][i] ?? null, get length() { return kept.size; } };
}

const listening = () => {
  const on = new Map();
  return {
    addEventListener(type, fn) { if (!on.has(type)) on.set(type, new Set()); on.get(type).add(fn); },
    removeEventListener(type, fn) { on.get(type)?.delete(fn); },
    dispatchEvent(event) { for (const fn of [...on.get(event.type) ?? []]) (fn.handleEvent ?? fn).call(fn, event); return true; },
  };
};
const element = () => ({ ...listening(), style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, removeAttribute() {}, append() {}, appendChild() {}, remove() {}, getContext: () => null, width: 1, height: 1, clientWidth: 1, clientHeight: 1 });

/**
 * A tab opened on `search` of the game's address. `disk` is the computer's localStorage and `tab` its sessionStorage: hand
 * both to the next page for a reload. `load(path)` answers a module of the game's, this page's own copy; `log` is its console.
 */
export async function openPage(space, { search = '', disk = makeStorage(), tab = makeStorage() } = {}) {
  const page = { space, n: space.pages.length, disk, tab, hidden: false, closed: false, asleep: null, unplugged: false, frame: null, connections: [], workers: [], log: [] };
  space.pages.push(page);
  const opened = space.t - 1500 - page.n * 700; // it took a while to load, each its own
  const now = () => space.t - opened;

  let ids = 0;
  const jobs = new Map();
  const wait = (fn, ms, every, args) => {
    const id = (ids += 1);
    const ring = () => {
      if (page.closed) return;
      if (page.asleep) { page.asleep.push(ring); return; }
      // A tab out of sight has its timers held to one a second.
      const late = page.hidden ? 1000 - ((space.t - page.hiddenAt) % 1000) : 1000;
      if (late > 1 && late < 999) { jobs.set(id, space.at(late, ring)); return; }
      if (every) jobs.set(id, space.at(Math.max(4, ms), ring)); else jobs.delete(id);
      fn(...args);
    };
    jobs.set(id, space.at(Math.max(every ? 4 : 0, Number(ms) || 0), ring));
    return id;
  };
  const stop = (id) => { const job = jobs.get(id); if (job) { space.drop(job); jobs.delete(id); } };
  class PageDate extends Date {
    constructor(...a) { if (a.length) super(...a); else super(PageDate.now()); }
    static now() { return EPOCH + Math.floor(space.t); }
  }

  const location = { href: `${ORIGIN}/${search}`, origin: ORIGIN, host: 'game.test', hostname: 'game.test', pathname: '/', search, hash: '', protocol: 'https:', assign: (to) => { page.wentTo = to; }, reload: () => { page.wentTo = location.search; } };
  const document = {
    ...element(), get visibilityState() { return page.hidden ? 'hidden' : 'visible'; }, get hidden() { return page.hidden; }, hasFocus: () => !page.hidden,
    createElement: element, createElementNS: element, documentElement: element(), body: element(), head: element(), getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], pointerLockElement: null, activeElement: null,
  };
  const own = {
    ...listening(), document, location, history: { state: null, replaceState: (_state, _title, to) => { if (to) location.search = new URL(to, ORIGIN).search; }, pushState() {} }, navigator: { userAgent: 'test', language: 'en', languages: ['en'], maxTouchPoints: 0, platform: 'test', hardwareConcurrency: 4 },
    localStorage: disk, sessionStorage: tab, performance: { now, timeOrigin: EPOCH + opened, mark() {}, measure() {}, getEntriesByType: () => [], getEntriesByName: () => [], clearMarks() {}, clearMeasures() {} },
    Date: PageDate, Math: Object.defineProperties({}, { ...Object.getOwnPropertyDescriptors(Math), random: { value: dice(Math.floor(space.roll() * 2 ** 31)) } }),
    setTimeout: (fn, ms, ...a) => wait(fn, ms, false, a), setInterval: (fn, ms, ...a) => wait(fn, ms, true, a), clearTimeout: stop, clearInterval: stop,
    requestAnimationFrame: (fn) => wait(() => fn(now()), FRAME_MS, false, []), cancelAnimationFrame: stop,
    // Hashed for real, on another thread: the stepped time waits, or on a slow machine a minute of it is gone before the answer is there.
    crypto: { getRandomValues: (into) => crypto.getRandomValues(into), randomUUID: () => crypto.randomUUID(), subtle: { digest: (how, what) => space.hold(crypto.subtle.digest(how, what)) } },
    fetch: (...asked) => (page.unplugged ? Promise.reject(new TypeError('Failed to fetch')) : space.fetch(...asked)), matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }),
    console: Object.fromEntries(['log', 'info', 'debug', 'warn', 'error'].map((level) => [level, (...said) => { page.log.push([level, ...said]); }])),
    innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1, isSecureContext: true, scrollTo() {}, BroadcastChannel: undefined, // Node's would carry words between two tests' computers
  };
  const globals = new Proxy(own, { get: (o, k) => (k in o ? o[k] : globalThis[k]), has: (o, k) => k in o || k in globalThis });
  Object.assign(own, { globalThis: globals, window: globals, self: globals, RTCPeerConnection: peerConnection(page), Worker: worker(page, own) });

  const runner = await realm(own);
  page.load = (path) => runner.import(path);
  page.window = globals;
  const say = (target, type) => target.dispatchEvent({ type, preventDefault() {} });
  /** Another tab is in front, or this one again. */
  page.hide = () => { page.hiddenAt = space.t; page.hidden = true; say(document, 'visibilitychange'); };
  page.show = () => { page.hidden = false; say(document, 'visibilitychange'); };
  /** A phone puts another app in front: the page stops whole, with what it is sent kept for it, and after five seconds its friends' browsers hear
   *  nothing of its own any more. */
  page.sleep = () => {
    page.hide();
    const now = page.asleep = [];
    space.at(5000, () => { if (page.asleep === now) for (const pc of page.connections) if (pc.connectionState === 'connected') pc.to?.turn('disconnected'); });
  };
  /** Its line is down (a lift, a tunnel), and up again: neither browser is told, and both notice after five seconds. */
  page.unplug = () => {
    page.unplugged = true;
    space.at(5000, () => { if (page.unplugged) for (const pc of page.connections) if (pc.connectionState === 'connected') { pc.turn('disconnected'); pc.to?.turn('disconnected'); } });
  };
  page.plug = () => { page.unplugged = false; };
  page.wake = () => {
    const kept = page.asleep;
    page.asleep = null;
    for (const pc of page.connections) if (pc.connectionState === 'connected' && pc.to?.connectionState === 'disconnected') pc.to.turn('connected');
    for (const fn of kept) fn();
    page.show();
  };
  const end = (how) => { page.closed = true; page.frame = null; for (const job of jobs.values()) space.drop(job); jobs.clear(); for (const pc of page.connections) pc[how](); space.pages.splice(space.pages.indexOf(page), 1); };
  /** The tab is closed, reloaded or left for another address. */
  page.close = () => { if (page.closed) return; page.hidden = true; page.hiddenAt = space.t; say(document, 'visibilitychange'); say(own, 'pagehide'); end('close'); };
  /** The browser or the computer dies. */
  page.crash = () => { if (!page.closed) end('vanish'); };
  return page;
}

/** A page's workers, each a realm of its own again. It hears a copy of a message in the turn it is sent, and its answer is
 *  heard in the same. */
function worker(page, own) {
  return class Worker {
    constructor(url) {
      const file = String(url).split('?')[0];
      const inside = { ...own, onmessage: null, postMessage: (data) => { if (!page.closed) this.onmessage?.({ data }); }, window: undefined, document: undefined };
      inside.self = inside.globalThis = inside;
      this.onmessage = null;
      this.waiting = [];
      this.inside = null;
      this.ready = page.space.hold(realm(inside).then((r) => r.import(file)).then(() => { this.inside = inside; for (const m of this.waiting.splice(0)) this.postMessage(m); }));
      page.workers.push(this);
    }
    // A copy, as the real one hears; but a tick is made for its worker alone, fifteen times a second.
    postMessage(data) { if (this.inside) this.inside.onmessage({ data: data.type === 'TICK' ? data : structuredClone(data) }); else this.waiting.push(data); }
    addEventListener(type, fn) { if (type === 'message') this.onmessage = fn; }
    terminate() { this.inside = null; this.onmessage = null; }
  };
}
