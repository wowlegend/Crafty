// The whole server of an open house: the real worker.ts and its real objects, over the stand-ins, with a small game in place of the great one
// (`game`) where many worlds are needed. A page here is a socket.
import { vi } from 'vitest';
import { makeLink } from '../../src/net/link.ts';
import { makeRules } from '../../src/open/rules.ts';
import { bells, namespace } from './cloudStand.js';

/** How often any world ticked, twenty times for each second one is awake, the one made last, and whether nobody sits at the pages. Kept past vi.resetModules. */
const seen = globalThis.cloudGame = { ticks: 0, last: null, still: false };
/** As much of src/open/leader.ts as cloud/world.ts asks of it: who is here, and the real rules for what they build. */
export function smallGame() {
  return {
    makeLink, mintWorldSeed: () => 2 ** 32 + 7,
    openWorld(kept) {
      const said = [], wishes = [], named = [], lines = [], bodies = new Set(), here = new Map(), blocks = new Map(kept?.cells.map(([k, v]) => [k, v]) ?? []), rules = makeRules(kept?.cells ?? [], kept?.chests.map(([k, , w]) => [k, w]) ?? [], undefined, { book: kept?.book });
      const others = (key) => [...here.values()].filter((h) => h.key !== key);
      return seen.last = {
        blocks, rules, here, began: kept,
        people: () => here.size + bodies.size, agents: () => bodies.size, monsters: () => 0, size: () => blocks.size,
        refuses(hello, key) { return !hello.card ? 'version' : this.room(key) ? null : 'full'; },
        body: ({ key }) => { bodies.add(key); return { take: () => ({}), look: () => ({}), idle: () => true, story: () => '1 min here: a look round', deeds: () => ({ nights: 0, felled: 0, fallen: 0, built: 0, places: 0, found: [] }) }; },
        room: (key) => others(key).length < 24,
        join(link, who) { rules.came(who.key, who.played, who.home); const h = { ...who, link }; here.set(link, h); const leave = link.onClose; link.onClose = () => { here.delete(link); rules.left(who.key); leave?.(); }; link.send({ t: 'welcome', name: who.world, ...(who.copies && { copies: who.copies }) }); link.onMessage = () => {}; },
        tick() { seen.ticks += 1; }, places: () => [...here.values()].map((h) => ({ key: h.key, x: 1, y: 2, z: 3, looks: seen.still ? 0 : seen.ticks })),
        changes: () => ({ cells: rules.changed().map((k) => [k, blocks.get(k) ?? null, rules.whose(k)]), chests: [], state: { gameTime: 1, nightCount: 0, hearthFlame: 1, book: rules.book() } }),
        kept: () => rules.kept(), stowed: () => false, reported: () => said.splice(0), report: (by, of) => said.push({ by, of }), wished: () => wishes.splice(0), wish: (w) => wishes.push(w), renamed: (n) => named.push(n), copied(key, copies) { for (const h of here.values()) if (h.key === key) h.link.send({ t: 'copied', copies }); }, named, say: (key, line) => lines.push([key, line]), lines,
        remove(key, why = 'removed') { bodies.delete(key); for (const h of [...here.values()]) if (h.key === key) { h.link.onMessage = null; h.link.send({ t: 'bye', r: why }); setTimeout(h.link.close, 200); } },
        raze(key, among) { const gone = rules.of(key).filter((k) => !among || among.has(k)); rules.dug(key, gone.map((k) => [k, null])); for (const k of gone) blocks.delete(k); },
        stop(why) { for (const h of [...here.values()]) h.link.send({ t: 'bye', r: why }); },
      };
    },
  };
}

export async function site(vars = {}) {
  let w = await import('../../cloud/worker.ts');
  bells.clear();
  globalThis.cloudGame.still = false;
  const bill = { rows: 0, reads: 0, requests: 0, web: 0, words: 0 }, env = { OPEN_WORLDS: 'yes', HEROES_KEPT: 'yes', AGENTS: 'yes', CROWD: 'no', KEEPER: '', ...vars };
  for (const [k, c] of Object.entries({ HALLS: 'Hall', WORLDS: 'World', SLIPS: 'Slip', HEROES: 'Hero', DOORS: 'Door', PAIRS: 'Pair', DAYS: 'Day', TALLIES: 'Tally' })) env[k] = namespace(w[c], env, bill);
  const AT = 'https://x.test';
  const ask = (path, init = {}, address = '1.2.3.4') => { bill.web += 1; return w.default.fetch(new Request(`${AT}${path}`, { ...init, headers: { origin: AT, host: 'x.test', 'cf-connecting-ip': address, ...init.headers } }), env, { waitUntil() {} }); };
  /** A page's socket into an open world, from `address`; `who` says hello, null says nothing. */
  async function come(address, who = null, { world: wants, not, cookie = '' } = {}) {
    const r = await ask(`/api/world${wants ? `?world=${wants}` : not ? `?not=${not}` : ''}`, { headers: { upgrade: 'websocket', cookie } }, address);
    if (r.status !== 101) return { status: r.status, world: null };
    const ws = r.webSocket, world = [...env.WORLDS.objects].find(([, o]) => o.ctx === ws.owner)[0], o = env.WORLDS.objects.get(world);
    const say = (data) => { bill.words += 1; o.webSocketMessage(ws, data); };
    /** Answer every beat, as a page does that reads what it is sent. */
    const echo = () => { const beats = ws.sent.filter((t) => t[0] === 'p'); ws.sent = ws.sent.filter((t) => typeof t === 'string' && t[0] === '.'); for (const t of beats) say(`q${t.slice(1)}`); };
    if (who) say(`.${JSON.stringify({ t: 'hello', v: 5, g: 'x', who, card: { name: [0, 0], colour: 0 } })}`);
    return { status: 101, world, ws, o, say, echo, heard: (t) => ws.sent.filter((m) => typeof m === 'string' && m[0] === '.').map((m) => JSON.parse(m.slice(1))).filter((m) => m.t === t), leave: () => { ws.close(); o.webSocketClose(ws); } };
  }
  const hall = () => env.HALLS.objects.get('open')?.ctx.storage.kv;
  /** How many worlds are awake: they have a socket, whatever it says, or they tick. Ask once a second. */
  let ticked = 0;
  const awake = () => { const n = (globalThis.cloudGame.ticks - ticked) / 20; ticked = globalThis.cloudGame.ticks; return Math.max(n, [...env.WORLDS.objects.values()].filter((o) => o.ctx.sockets.some((ws) => ws.open)).length); };
  /** Requests go to a server that was just started, and remembers nothing. */
  const elsewhere = async () => { vi.resetModules(); w = await import('../../cloud/worker.ts'); };
  return { env, bill, ask, come, awake, elsewhere, running: () => vi.getTimerCount() - bells.size, game: () => globalThis.cloudGame, AT, worlds: () => new Map(hall()?.get('worlds') ?? []), used: () => { const u = hall()?.get('used'); return u && { ...u, houses: Object.fromEntries(env.HALLS.objects.get('open').ctx.storage.db.prepare("SELECT house, usd FROM houses WHERE purse = 'worlds'").all().map((h) => [h.house, h.usd])) }; } };
}
export const who = (n) => `player-${String(n).padStart(16, '0')}`;
