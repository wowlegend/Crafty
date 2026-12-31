// openWorld.js: a world open to strangers in one process: the server's own game (src/open/leader.ts) on a page of its own, and players'
// real pages that step into it (net/session.ts joinOpenWorld) over a stand-in for the socket, counted as cloud/world.ts counts it.
//
//   const { ann, bob, server, seconds } = await openWorld(['ann', 'bob']);
import { makeSpace, openPage } from './browserPage.js';
import { FILES, SYSTEMS, player, start } from './twoPlayers.js';

/** cloud/world.ts TICK_MS, MOST_A_SECOND and LONGEST. */
const TICK_MS = 50, MOST_A_SECOND = 90, LONGEST = 64_000;

export async function openWorld(names, { seed = 7, delay = 30, night = false, land = false } = {}) {
  const space = makeSpace({ seed: 3, delay });
  space.fetch = async (url) => (String(url).startsWith('/api/world') ? new Response(null, { status: 426 }) : { status: 404, ok: false, json: async () => ({}) });
  const page = await openPage(space), game = {};
  // In the order a player's page loads them: another makes a second copy of some.
  for (const [k, file] of Object.entries({ ...FILES, ...SYSTEMS, leader: '/src/open/leader.ts' })) game[k] = await space.hold(page.load(file));
  const world = game.leader.openWorld(null, seed);
  page.window.setInterval(() => world.tick(), TICK_MS);
  /** What is on each socket: `heard` every word a page said, `most` the most it said in one second. */
  const sockets = new Map();
  let dialling = null;

  globalThis.WebSocket = class {
    static OPEN = 1;
    constructor() {
      const from = dialling, ws = Object.assign(this, { readyState: 0, bufferedAmount: 0 });
      const later = (fn) => space.at(space.wire.delay, fn);
      const pipe = () => ({ readyState: 'open', bufferedAmount: 0, send(data) { const copy = typeof data === 'string' ? data : data.slice(0); later(() => { if (ws.readyState === 1 && !from.closed) ws.onmessage?.({ data: copy }); }); } });
      const safe = pipe(), fast = pipe(), said = { heard: [], second: -Infinity, n: 0, most: 0, over: 0 };
      let up = true;
      const link = game.leader.makeLink({ safe, fast, wired: () => true, longest: LONGEST, end() { up = false; safe.readyState = fast.readyState = 'closed'; later(() => { ws.readyState = 3; if (!from.closed) ws.onclose?.({}); }); } });
      link.every = 100;
      link.onMessage = (hello) => {
        link.onMessage = null;
        const no = world.refuses(hello);
        if (no) link.send({ t: 'no', why: no }); else world.join(link, { key: hello.who, card: hello.card });
      };
      sockets.set(from, said);
      ws.send = (data) => {
        const copy = typeof data === 'string' ? data : data.slice(0);
        later(() => {
          if (!up) return;
          const word = typeof copy === 'string';
          if (space.t - said.second > 1000) { said.over = said.n > MOST_A_SECOND ? said.over + 1 : 0; said.second = space.t; said.n = 0; }
          said.most = Math.max(said.most, said.n += 1);
          if (word && copy[0] === '.') said.heard.push(copy.slice(1));
          if (said.over > 1 || (word && copy.length > LONGEST)) { link.close(); return; }
          (word ? safe : fast).onmessage?.({ data: copy });
        });
      };
      ws.close = () => { ws.readyState = 3; later(() => link.close()); };
      later(() => { ws.readyState = 1; ws.onopen?.(); });
    }
  };

  const seconds = (s, onFrame) => space.run(s * 1000, onFrame);
  const enter = async (p) => {
    await p.open({ search: '?open' });
    dialling = p.page;
    let screen = null, playing = null;
    p.page.game.boot.joinFromInvite({ render: (el) => { screen = el; } }, null, { play: () => { playing = space.hold(start(p.page, { land, night })); }, home() {} });
    const asked = screen.props.onJoin();
    for (let i = 0; i < 300 && !(playing && p.coop().status === 'playing'); i++) await seconds(0.1);
    await asked;
    await playing;
    if (p.coop().status !== 'playing') throw new Error(`${p.name} did not get in: ${p.coop().status}, ${p.coop().problem}`);
    await seconds(0.5);
    return p;
  };
  const newcomer = (name) => enter(player(name, space, { land, night }));
  const all = {};
  for (const name of names) all[name] = await newcomer(name);

  const S = game.store.useGameStore.getState;
  return {
    ...all, space, seconds, newcomer,
    /** What a page has said to the server. */
    told: (p) => sockets.get(p.page),
    server: {
      S, world, store: game.store.useGameStore,
      /** The land as it was made, by the server's own page. */
      ground: (x, z) => game.climate.surfaceBlockAt(x, z).groundY,
      mobs: () => game.ecs.mobsQuery.entities,
      mob: (id) => game.ecs.mobsQuery.entities.find((e) => e.id === id && e.health > 0),
      /** The land bare of monsters, and one of `type` at (x, z). */
      clear() { for (const e of [...game.ecs.mobsQuery.entities]) game.ecs.ecs.remove(e); },
      spawn: (type, x, z, tag = {}) => S().spawnMob(x, z, type, null, { tag }),
    },
    end() { for (const p of [...space.pages]) p.crash(); },
  };
}
