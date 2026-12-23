// index.js: the robot in the page (tests/robot/run.mjs bundles this and adds it before the game's own scripts).
import { installSteppedClock } from '../../../scripts/play/_steppedClock.js';
import { lendPointerLock, makeHands } from './hands.js';
import { makePlayer } from './player.js';
import * as see from './see.js';
import { LEGS } from '../legs/index.js';
import { closePanels } from '../legs/opening.js';

installSteppedClock();
lendPointerLock();

// Nothing is drawn unless a picture is asked for: a software renderer would spend nine tenths of the run on pixels.
let blind = false;
for (const C of [window.WebGL2RenderingContext]) {
  for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements', 'clear', 'blitFramebuffer']) {
    const real = C.prototype[name];
    C.prototype[name] = function draw(...a) { if (!blind) real.apply(this, a); };
  }
}

let player = null;
window.__robot = {
  legs: LEGS.map((l) => ({ name: l.name, does: l.does, limit: l.limit ?? 120, reload: !!l.reload })),
  /** Take the clock once the page stands still enough to be played. */
  begin({ hands, skill, seed }) {
    window.__clock.take({ hide: false });
    window.__clock.seed(seed);
    player = makePlayer({ hands: makeHands(hands), clock: window.__clock, skill, seed });
  },
  blind(on) { blind = on; },
  async play(name) {
    const leg = LEGS.find((l) => l.name === name);
    player.limit((leg.limit ?? 120) * 1000);
    const t0 = performance.now(), r0 = window.__clock.realNow(), before = { ...player.tally };
    let error = null, out = null;
    try { out = await leg.play(player, see); } catch (e) { error = `${e.message}${e.name === 'Error' && e.constructor.name !== 'Stuck' ? `\n${e.stack}` : ''}`; }
    player.hands.rest();
    const did = Object.fromEntries(Object.entries(player.tally).map(([k, v]) => [k, Math.round(v - before[k])]).filter(([, v]) => v));
    return { name, ok: !error, error, out, game: (performance.now() - t0) / 1000, real: (window.__clock.realNow() - r0) / 1000, did, said: player.said.splice(0) };
  },
  /** After a leg that stopped: stand up, close what is open, and go on from here (--keep-going). */
  async recover() {
    player.limit(30000);
    try { player.hands.rest(); if (!see.S().isAlive) await player.rise(); await closePanels(player, see.S); return null; } catch (e) { return e.message; }
  },
  state: () => see.state(),
  step: (n) => player.step(n),
  keep: () => ({ level: see.S().level, coins: see.S().coins, blocks: see.S().worldBlocks.size, story: see.S().questSpine, missions: see.S().missions, equipment: see.S().equipment, night: see.S().nightCount, hearthLit: see.S().hearthLit, litShrines: see.S().litShrines, bossDefeated: see.S().bossDefeated, bag: see.S().inventory }),
  at: () => see.body(),
};
