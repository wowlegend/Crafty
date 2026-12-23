// index.js: the robot in the page (tests/robot/run.mjs bundles this and adds it before the game's own scripts).
import { installSteppedClock } from '../../../scripts/play/_steppedClock.js';
import { lendPointerLock, makeHands } from './hands.js';
import { makePlayer } from './player.js';
import { makeByHand } from './byHand.js';
import * as see from './see.js';
import { ASKED, LEGS } from '../legs/index.js';
import { cardWeight, weighTheCard } from './weight.js';

weighTheCard();
installSteppedClock();
lendPointerLock();
// Motion hands its animations to the browser, which runs them on real time from a start read off the stepped clock: none
// would ever end. Without this door it plays them itself, frame by frame.
delete Element.prototype.animate;

// Nothing is drawn unless a picture is asked for: a software renderer would spend nine tenths of the run on pixels. The
// title is, since what the game paints once for good (the light on every material) is painted there.
let blind = false;
const mute = (gl, names) => {
  for (const name of names) {
    const real = gl[name];
    gl[name] = function draw(...a) { if (!blind) real.apply(this, a); };
  }
};
const GL = window.WebGL2RenderingContext.prototype;
mute(GL, ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements', 'clear', 'clearBufferfv', 'clearBufferfi', 'clearBufferiv', 'clearBufferuiv', 'blitFramebuffer']);
// The land is one BatchedMesh (world/landMesh.js), and that is drawn through an extension.
const getExtension = GL.getExtension;
GL.getExtension = function ask(name) {
  const ext = getExtension.call(this, name);
  if (name === 'WEBGL_multi_draw' && ext && !ext.muted) { mute(ext, ['multiDrawArraysWEBGL', 'multiDrawElementsWEBGL', 'multiDrawArraysInstancedWEBGL', 'multiDrawElementsInstancedWEBGL']); ext.muted = true; }
  return ext;
};

let player = null, byHand = null;
const told = (l) => ({ name: l.name, does: l.does, limit: l.limit ?? 120, reload: !!l.reload });
window.__robot = {
  legs: LEGS.map(told), asked: ASKED.map(told), weight: cardWeight,
  /** Take the clock once the page stands still enough to be played. */
  begin({ hands, skill, seed }) {
    window.__clock.take({ hide: false });
    Object.defineProperty(Error, 'stackTraceLimit', { configurable: true, writable: true, value: 12 }); // the shipped build makes few errors, and each must say where
    window.__clock.seed(seed);
    player = makePlayer({ hands: makeHands(hands), clock: window.__clock, skill, seed });
  },
  // The page is not painted either, though it is laid out and takes a press where it always did.
  blind(on) { blind = on; document.documentElement.style.opacity = on ? '0' : ''; },
  async play(name) {
    const leg = [...LEGS, ...ASKED].find((l) => l.name === name);
    player.limit((leg.limit ?? 120) * 1000);
    const t0 = performance.now(), r0 = window.__clock.realNow(), before = { ...player.tally };
    let error = null, out = null;
    try { out = await leg.play(player, see); } catch (e) { error = `${e.message}${e.name === 'Error' && e.constructor.name !== 'Stuck' && e.stack ? `\n${e.stack}` : ''}`; }
    player.hands.rest();
    const did = Object.fromEntries(Object.entries(player.tally).map(([k, v]) => [k, Math.round(v - before[k])]).filter(([, v]) => v));
    return { name, ok: !error, error, out, game: (performance.now() - t0) / 1000, real: (window.__clock.realNow() - r0) / 1000, did, said: player.said.splice(0) };
  },
  /** One line of scripts/play/by-hand.mjs. */
  byHand: (line) => (byHand ??= makeByHand(player))(line),
  /** Stand here for `s` seconds, and answer what comes. */
  wait: (s) => { player.limit(120_000); return player.fight({ home: see.body(), m: 12, limit: s }); },
  state: () => see.state(),
  pulse: () => `${player.tally.steps} steps, ${JSON.stringify(see.state())}`,
  step: (n) => player.step(n),
  keep: () => ({ level: see.S().level, coins: see.S().coins, blocks: see.S().worldBlocks.size, story: see.S().questSpine, missions: see.S().missions, equipment: see.S().equipment, night: see.S().nightCount, hearthLit: see.S().hearthLit, litShrines: see.S().litShrines, bossDefeated: see.S().bossDefeated, bag: see.S().inventory }),
  at: () => see.body(),
};
