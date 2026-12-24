// The whole server of an open house: the real worker.ts and its real objects, over the stand-ins, with a small game in place of the great one
// (`game`) where many worlds are needed. A page here is a socket.
import { makeLink } from '../../src/net/link.ts';
import { makeRules } from '../../src/open/rules.ts';
import { namespace } from './cloudStand.js';

/** How often any world ticked, twenty times for each second one is awake, and the one made last. Kept past vi.resetModules. */
const seen = globalThis.cloudGame = { ticks: 0, last: null };
/** As much of src/open/leader.ts as cloud/world.ts asks of it: who is here, and the real rules for what they build. */
export function smallGame() {
  return {
    makeLink,
    openWorld(kept) {
      const said = [], here = new Map(), blocks = new Map(kept?.cells.map(([k, v]) => [k, v]) ?? []), rules = makeRules(kept?.cells ?? [], kept?.chests.map(([k, , w]) => [k, w]) ?? []);
      const others = (key) => [...here.values()].filter((h) => h.key !== key);
      return seen.last = {
        blocks, rules, here,
        people: () => here.size, agents: () => 0, monsters: () => 0, size: () => blocks.size,
        refuses(hello, key) { return !hello.card ? 'version' : this.room(key) ? null : 'full'; },
        room: (key) => others(key).length < 24,
        join(link, who) { const h = { ...who, link }; here.set(link, h); const leave = link.onClose; link.onClose = () => { here.delete(link); leave?.(); }; link.send({ t: 'welcome', name: who.world }); link.onMessage = () => {}; },
        tick() { seen.ticks += 1; }, places: () => [...here.values()].map((h) => ({ key: h.key, x: 1, y: 2, z: 3 })),
        changes: () => ({ cells: rules.changed().map((k) => [k, blocks.get(k) ?? null, rules.whose(k)]), chests: [], state: { gameTime: 1, nightCount: 0, hearthFlame: 1 } }),
        kept: () => rules.kept(), reported: () => said.splice(0), report: (by, of) => said.push({ by, of }),
        remove(key, why = 'removed') { for (const h of [...here.values()]) if (h.key === key) { h.link.send({ t: 'bye', r: why }); setTimeout(h.link.close, 200); } },
        raze(key) { const gone = rules.of(key); rules.dug(key, gone.map((k) => [k, null])); for (const k of gone) blocks.delete(k); },
        stop(why) { for (const h of [...here.values()]) h.link.send({ t: 'bye', r: why }); },
      };
    },
  };
}

export async function site(vars = {}) {
  const w = await import('../../cloud/worker.ts');
  const bill = { rows: 0, reads: 0, requests: 0, web: 0, words: 0 }, env = { OPEN_WORLDS: 'yes', HEROES_KEPT: 'yes', AGENTS: 'yes', CROWD: 'no', KEEPER: '', ...vars };
  for (const [k, c] of Object.entries({ HALLS: 'Hall', WORLDS: 'World', SLIPS: 'Slip', HEROES: 'Hero', DOORS: 'Door', PAIRS: 'Pair', DAYS: 'Day' })) env[k] = namespace(w[c], env, bill);
  const AT = 'https://x.test';
  const ask = (path, init = {}, address = '1.2.3.4') => { bill.web += 1; return w.default.fetch(new Request(`${AT}${path}`, { ...init, headers: { origin: AT, host: 'x.test', 'cf-connecting-ip': address, ...init.headers } }), env); };
  /** A page's socket into an open world, from `address`; `who` says hello, null says nothing. */
  async function come(address, who = null, { world: wants, cookie = '' } = {}) {
    const r = await ask(`/api/world${wants ? `?world=${wants}` : ''}`, { headers: { upgrade: 'websocket', cookie } }, address);
    if (r.status !== 101) return { status: r.status, world: null };
    const ws = r.webSocket, world = [...env.WORLDS.objects].find(([, o]) => o.ctx === ws.owner)[0], o = env.WORLDS.objects.get(world);
    const say = (data) => { bill.words += 1; o.webSocketMessage(ws, data); };
    /** Answer every beat, as a page does that reads what it is sent. */
    const echo = () => { const beats = ws.sent.filter((t) => t[0] === 'p'); ws.sent = ws.sent.filter((t) => typeof t === 'string' && t[0] === '.'); for (const t of beats) say(`q${t.slice(1)}`); };
    if (who) say(`.${JSON.stringify({ t: 'hello', v: 5, g: 'x', who, card: { name: [0, 0], colour: 0 } })}`);
    return { status: 101, world, ws, o, say, echo, leave: () => { ws.close(); o.webSocketClose(ws); } };
  }
  const hall = () => env.HALLS.objects.get('open')?.ctx.storage.kv;
  return { env, bill, ask, come, game: () => globalThis.cloudGame, AT, worlds: () => new Map(hall()?.get('worlds') ?? []), used: () => hall()?.get('used') };
}
export const who = (n) => `player-${String(n).padStart(16, '0')}`;
