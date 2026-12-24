// One block is one block: random games of a host and two friends at three cells, by the game's own verbs, where every ground answers and every word
// arrives in its own time. However it goes, all end with the same world, and what is in the bags and in the world is what there was. Each page is
// its own copy of the game with a ground of cells for its worker (terrain.worker.ts edits). A game that goes wrong is played again with its number,
// and told line by line.
import * as THREE from 'three';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';

const X = [5, 6, 7], Y = 40, Z = 5, K = X.map((x) => `${x}_${Y}_${Z}`), UP = { x: 0, y: 1, z: 0 }, DOWN = new THREE.Vector3(0, -1, 0);
const ITEMS = ['diamond', 'dirt', 'stone', 'chest'], SPOT = { x: 6, y: 41, z: 5 };
async function page() {
  vi.resetModules();
  const parts = await Promise.all([import('../../src/store/useGameStore.tsx'), import('../../src/net/worldSync.ts'), import('../../src/world/mineAtHit.ts'), import('../../src/world/placeAtHit.ts'), import('../../src/world/cellEdits.ts'), import('../../src/world/handPay.ts'), import('../../src/world/blockIds.ts')]);
  const p = Object.assign({}, ...parts);
  return Object.assign(p, { S: p.useGameStore.getState });
}
const pages = [await page(), await page(), await page()], B = pages[0].BLOCK_ID;
/** What the land has there: somebody has put a diamond block in the first, the second is dirt, the rest is air. */
const land = (k) => (k === K[1] ? B.dirt : 0);
beforeAll(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] }));
afterAll(() => vi.useRealTimers());

const dice = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };

/** The ground's worker, which takes a message and hands over an answer when it is told to. */
function groundOf(p) {
  const cells = new Map([[K[0], B.diamond]]), at = (k) => cells.get(k) ?? land(k), to = [], from = [];
  const broken = (k, blockType) => { const [x, y, z] = k.split('_').map(Number); return { x, y, z, blockType, color: '#fff' }; };
  return {
    cells, at, to, from, post: (m) => to.push(m),
    work() {
      const m = to.shift(), o = m?.payload;
      if (m?.type === 'update_block') {
        const k = `${o.cx * 16 + o.x}_${o.y}_${o.cz * 16 + o.z}`, was = at(k);
        cells.set(k, o.blockType);
        if (was) from.push({ type: 'block_broken', payload: { ...broken(k, was), source: o.source, drop: o.drop, take: o.take } });
      } else if (m?.type === 'edit_cells') {
        const changed = o.cells.map((c, i) => [`${c.x}_${c.y}_${c.z}`, i]).filter(([k]) => !at(k) === !!o.blockType), took = o.blockType ? [] : changed.map(([k]) => broken(k, at(k)));
        for (const [k] of changed) cells.set(k, o.blockType);
        from.push({ type: 'cells_edited', payload: { id: o.id, applied: changed.map(([, i]) => i), broken: took } });
      } else if (m?.type === 'friend_edits') for (const [x, y, z, v] of o.cells) { const k = `${x}_${y}_${z}`; cells.set(k, v ?? land(k)); }
      return !!m;
    },
    answer() { const m = from.shift(); if (m) p.edits.heard(m); return !!m; },
  };
}

/** `far`: friends come and go, and what they do from far off is refused. `relay`: by a line that brings all of a break late. `old`: a friend's page
 *  from before, which neither says what it struck nor hears whose it was. */
function play(seed, { steps = 40, chests = false, dragon = false, far = false, relay = false, old = null }, log = null) {
  const r = dice(seed), pick = (list) => list[Math.floor(r() * list.length)], say = (...a) => log?.push(a.join(' ')), wires = new Map(), away = [false, false, false], host = pages[0];
  let smashed = 0;
  pages.forEach((p, i) => {
    p.forgetHand();
    p.useGameStore.setState(p.useGameStore.getInitialState(), true);
    p.ground = groundOf(p);
    p.edits = p.createCellEdits(p.ground.post, { onBroken: p.creditBrokenBlock });
    p.useGameStore.setState((s) => ({ addNotification() {}, worldBlocks: new Map([[K[0], B.diamond]]), chests: new Map(), terrainWorker: { postMessage: p.ground.post }, inventory: { ...s.inventory, blocks: { diamond: 0, dirt: 2, stone: 2, wood: 0, chest: chests ? 1 : 0 } } }));
    p.sync = p.createWorldSync({
      host: !i, friends: () => (i ? [] : [1, 2].map((id) => ({ id, ...SPOT, x: away[id] ? 900 : SPOT.x }))), mends: () => relay, stands: () => (relay ? { p: [away[i] ? 900 : SPOT.x, SPOT.y, SPOT.z] } : {}),
      send(to, m) { const line = `${i}>${to}`, t = JSON.parse(JSON.stringify(m)); if (i === old) delete t.w; if (to === old) delete t.x; wires.set(line, [...wires.get(line) ?? [], t]); },
    });
    if (i) p.sync.as(() => i);
  });
  const all = () => ITEMS.map((item) => {
    const cells = new Set([...K, ...host.S().worldBlocks.keys()]), stands = item === 'chest' ? host.S().chests.size : [...cells].filter((k) => (host.S().worldBlocks.get(k) ?? land(k)) === B[item]).length;
    return stands + pages.reduce((n, p) => n + p.S().inventory.blocks[item] - p.owed(item), 0);
  });
  const had = all();

  const hand = (i) => {
    const p = pages[i], c = Math.floor(r() * 3), k = K[c], v = p.S().worldBlocks.get(k), how = r(), aimed = { hitPoint: new THREE.Vector3(X[c] + 0.5, Y, Z + 0.5), normal: UP, direction: DOWN };
    // Solid from the click: a block of their own that is not in the record yet can be struck, and one that has just gone too.
    const owed = p.ground.to.concat(p.ground.from).some((m) => /cells/.test(m.type));
    if ((v ?? land(k)) || (how < 0.15 && (owed || v === 0))) {
      p.useGameStore.setState({ buildingMode: how > 0.75 ? 'delete' : 'single', buildSize: 2 });
      say(i, 'strikes', k, v, p.S().buildingMode);
      p.mineAtHit({ ...aimed, targetedX: X[c], targetedY: Y, targetedZ: Z, targetCoords: k }, { post: p.ground.post, editCells: p.edits.request });
      return;
    }
    const item = pick(ITEMS.filter((n) => p.S().inventory.blocks[n] > 0));
    if (!item) return;
    p.useGameStore.setState({ selectedBlock: item, buildingMode: how > 0.75 ? 'floor' : 'single', buildSize: 2 });
    say(i, 'sets', item, k, p.S().buildingMode);
    p.placeAtHit(aimed, { editCells: p.edits.request });
  };
  const smash = () => {
    const c = Math.floor(r() * 3), k = K[c];
    if (!(host.S().worldBlocks.get(k) ?? land(k)) || host.S().chests.has(k)) return;
    say('the dragon breaks', k); smashed += 1;
    host.ground.post({ type: 'update_block', payload: { cx: 0, cz: 0, x: X[c], y: Y, z: Z, blockType: 0, source: 'dragon' } });
    host.recordingAtClick([k]);
    host.S().setWorldBlocks(new Map([...host.S().worldBlocks, [k, 0]]));
  };
  /** The next word of a line, with what is said of its chest in the same breath. */
  const deliver = (line) => {
    const [from, to] = line.split('>').map(Number), wire = wires.get(line);
    if (!wire?.length) return false;
    do {
      const m = wire.shift(), bare = host.sync.at(K[1]) === undefined;
      say(line, JSON.stringify(m));
      pages[to].sync.on(from, m);
      if (!to && m.t === 'dig' && bare && host.sync.at(K[1]) > 0) smashed += 1; // the land's own dirt, dug from far off and built over: under it
    } while (/stow|chest/.test(wire[0]?.t));
    return true;
  };
  const pass = (ms) => { say(ms, 'ms'); vi.advanceTimersByTime(ms); };

  for (let n = 0; n < steps; n++) {
    const what = r(), i = Math.floor(r() * 3);
    if (what < 0.3) hand(i);
    else if (what < 0.45) say(i, 'ground', pages[i].ground.work());
    else if (what < 0.6) say(i, 'hears it', pages[i].ground.answer());
    else if (what < 0.8) deliver(pick([...wires.keys()].filter((w) => wires.get(w).length)) ?? '0>1');
    else if (what < 0.95) pass(relay && r() < 0.1 ? 25_000 : Math.floor(r() * 150));
    else if (dragon) smash();
    else if (far && i) { away[i] = !away[i]; say(i, away[i] ? 'is far' : 'is near'); }
  }
  for (let quiet = 0; quiet < 2; quiet++) {
    for (const p of pages) while (p.ground.work() || p.ground.answer()) quiet = -1;
    for (const line of wires.keys()) while (deliver(line)) quiet = -1;
    pass(200);
  }
  const apart = pages.flatMap((p, i) => [...new Set([...K, ...pages.flatMap((q) => [...q.S().worldBlocks.keys()])])].flatMap((k) => {
    const is = host.S().worldBlocks.get(k), chest = host.S().chests.has(k);
    return p.S().worldBlocks.get(k) === is && p.ground.at(k) === (is ?? land(k)) && p.S().chests.has(k) === chest && (!chest || is === B.wood) ? [] : [`${k} is not on page ${i} as on the host's: ${p.S().worldBlocks.get(k)} for ${is}, in its ground ${p.ground.at(k)}`];
  }));
  const change = all().map((n, i) => n - had[i]);
  for (const p of pages) p.sync.stop();
  return { apart, more: ITEMS.filter((_, i) => change[i] > 0), less: change.reduce((n, d) => n - Math.min(0, d), 0) > smashed };
}

it.each([
  ['near each other', {}], ['with chests', { chests: true }], ['and the dragon', { dragon: true }], ['some of it out of reach', { far: true }], ['by the relay', { far: true, relay: true, steps: 60 }], ['with a page from before', { old: 2 }],
])('two hands on one block, %s: it goes to one of them, and nobody loses what they had', (_, how) => {
  for (let seed = 1; seed <= 60; seed++) {
    const { apart, more, less } = play(seed, how), wrong = apart.length || (how.old === undefined && (more.length || less));
    if (!wrong) continue;
    const log = [];
    play(seed, how, log);
    throw new Error(`game ${seed}: ${[...apart, more.length && `more ${more} than there was`, less && 'something is gone'].filter(Boolean).join('; ')}\n${log.join('\n')}`);
  }
});
