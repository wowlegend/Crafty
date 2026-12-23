// index.js: the robot in the page (tests/robot/run.mjs bundles this and adds it before the game's own scripts).
import { installSteppedClock } from '../../../scripts/play/_steppedClock.js';
import { lendPointerLock, makeHands } from './hands.js';
import { makePlayer } from './player.js';
import { makeByHand } from './byHand.js';
import { pace } from './pace.js';
import * as see from './see.js';
import { LEGS } from '../legs/index.js';

installSteppedClock();
lendPointerLock();
// Motion hands its animations to the browser, which runs them on real time from a start read off the stepped clock: none
// would ever end. Without this door it plays them itself, frame by frame.
delete Element.prototype.animate;

// Nothing is drawn unless a picture is asked for: a software renderer would spend nine tenths of the run on pixels. The
// title is, since what the game paints once for good (the light on every material) is painted there.
let blind = false;
// What it would have drawn is counted all the same (pace.js).
const drawn = { calls: 0, triangles: 0 };
const sum = (counts, from, n) => { let all = 0; for (let i = 0; i < n; i++) all += counts[from + i]; return all; };
const SIZE = { drawElements: (a) => a[1], drawArrays: (a) => a[2], drawRangeElements: (a) => a[3], drawElementsInstanced: (a) => a[1] * a[4], drawArraysInstanced: (a) => a[2] * a[3], multiDrawElementsWEBGL: (a) => sum(a[1], a[2], a[6]), multiDrawArraysWEBGL: (a) => sum(a[3], a[4], a[5]) };
const mute = (gl, names) => {
  for (const name of names) {
    const real = gl[name], size = SIZE[name];
    gl[name] = function draw(...a) {
      if (size) { drawn.calls += 1; drawn.triangles += size(a) / 3; }
      if (!blind) real.apply(this, a);
    };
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
window.__robot = {
  legs: LEGS.map((l) => ({ name: l.name, does: l.does, limit: l.limit ?? 120, reload: !!l.reload })),
  /** Take the clock once the page stands still enough to be played. */
  begin({ hands, skill, seed }) {
    window.__clock.take({ hide: false });
    window.__clock.seed(seed);
    player = makePlayer({ hands: makeHands(hands), clock: window.__clock, skill, seed });
  },
  // The page is not painted either, though it is laid out and takes a press where it always did.
  blind(on) { blind = on; document.documentElement.style.opacity = on ? '0' : ''; },
  async play(name) {
    const leg = LEGS.find((l) => l.name === name);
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
  wait: (s) => player.fight({ home: see.body(), m: 12, limit: s }),
  /** What a step of play costs this page (tests/robot/pace.mjs). */
  pace: () => pace(player, window.__clock, drawn),
  state: () => see.state(),
  pulse: () => `${player.tally.steps} steps, ${JSON.stringify(see.state())}`,
  step: (n) => player.step(n),
  keep: () => ({ level: see.S().level, coins: see.S().coins, blocks: see.S().worldBlocks.size, story: see.S().questSpine, missions: see.S().missions, equipment: see.S().equipment, night: see.S().nightCount, hearthLit: see.S().hearthLit, litShrines: see.S().litShrines, bossDefeated: see.S().bossDefeated, bag: see.S().inventory }),
  at: () => see.body(),
};
