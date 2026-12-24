// index.js: the robot in the page (tests/robot/run.mjs bundles this and adds it before the game's own scripts).
import { installSteppedClock } from '../../../scripts/play/_steppedClock.js';
import { noPicture } from '../../_support/noPicture.js';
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

// Nothing is drawn unless a picture is asked for: a card made of the processor would spend nine tenths of the run on pixels. A browser on its own
// card draws from the first (run.mjs).
const blind = noPicture(!window.__robotSees);

let player = null, byHand = null;
/** What a save must bring back: a crate that lay in the open is in the bag (night/spoils.ts), and a round of the Ember Rift ends with the visit
 *  (missions/rift/run.ts reset). */
const bagged = ({ inventory, cratesOut }) => ({ ...inventory, blocks: { ...inventory?.blocks, 'Weapon Crate': (inventory?.blocks?.['Weapon Crate'] ?? 0) + (cratesOut ?? 0) } });
const kept = (missions) => ({ ...missions, ...(missions?.rift && { rift: { ...missions.rift, run: null } }) });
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
  /** Seeing again is news to a paused game, which draws nothing twice (render/stillPicture.ts). */
  blind: (on) => { blind(on); if (!on) window.useGameStore?.setState({}); },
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
  keep: () => ({ level: see.S().level, coins: see.S().coins, blocks: see.S().worldBlocks.size, story: see.S().questSpine, missions: kept(see.S().missions), equipment: see.S().equipment, night: see.S().nightCount, hearthLit: see.S().hearthLit, litShrines: see.S().litShrines, bossDefeated: see.S().bossDefeated, bag: bagged(see.S()) }),
  at: () => see.body(),
};
