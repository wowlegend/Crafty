// dawnPayoff.js — dawn's payoff (W3-A D3): the night ends on a beat, not on a clock edge. At the bus's dawn, at the
// crossing (never the isDay edge, so a load at dawn fires nothing), in order: the Hearth's line ("held" while it still
// burns, "out" when it is doused or was never lit, H1), a bloom swell, the Hearth's flare, the night's hostiles near
// home routed outward for a few seconds, and, once the dawn's reward line has shown, a last line about the night to come
// (lastWord). Each step is isolated (the bossEntrance pattern), so a failing swell never keeps the rout from running.
import { Vector3 } from 'three';
import { runIsolatedEffects } from '../game/isolatedEffects.js';
import { EVENTS, on } from '../game/eventBus.js';
import { bloodTonight, isBloodNight } from '../game/bloodMoon.js';
import { tallyNotice, tallyOf } from './tally.ts';
import { HEARTH_BRAZIER, HEARTH_Y } from '../world/homeAnchor.js';
import { leadsWorld } from '../net/role.js';

/** The swell, ms (longer than the kindle's: the whole night lets go). */
export const DAWN_SWELL_MS = 900;
/** Hostiles within this of the brazier are routed, metres across the ground. */
export const ROUT_RADIUS_M = 40;
/** How far out from the brazier a routed hostile is sent, metres, and for how long, ms. */
export const ROUT_TO_M = 56;
export const ROUT_MS = 8000;
/** The flare: ember sparks at the brazier's bowl. */
const FLARE = Object.freeze({ color: '#FFB347', count: 40, y: HEARTH_Y + 0.5 + 1.35 });

/** The lantern line waits this long, ms: it reads after the dawn's own reward line (world/survivalSystem.js, on the
 *  isDay edge that follows the crossing), as the last word of the night. */
export const LANTERN_LINE_MS = 2000;

/** The Hearth's line at dawn: held while it burns, out otherwise. The dawn's one notice.dawn* line stays the reward's. */
export const dawnLine = ({ hearthLit, hearthFlame }) => (hearthLit === true && hearthFlame > 0 ? 'notice.hearthHeld' : 'notice.hearthOut');

/** The night's last word: what the player won from the blood moon that set, or that one rises tonight, else Mara's lantern.
 *  @returns {import('./tally.ts').Notice} */
function lastWord(state) {
  if (isBloodNight(state.worldSeed ?? 0, state.nightCount)) return tallyNotice(tallyOf(state));
  return { key: bloodTonight(state) ? 'notice.blood.morning' : 'notice.lanternHint' };
}

/** PURE. Where a hostile at (x, z) is routed to: ROUT_TO_M from the brazier along its own bearing from it (straight out
 *  past the brazier's far side when it stands on it). */
export function routPoint(x, z) {
  const dx = x - HEARTH_BRAZIER.x;
  const dz = z - HEARTH_BRAZIER.z;
  const d = Math.hypot(dx, dz);
  const ux = d > 1e-6 ? dx / d : 0;
  const uz = d > 1e-6 ? dz / d : -1;
  return { x: HEARTH_BRAZIER.x + ux * ROUT_TO_M, z: HEARTH_BRAZIER.z + uz * ROUT_TO_M };
}

/** Send the hostiles near home outward: each gets a march anchor (workers/ai.worker.js walks to it), taken back after
 *  ROUT_MS unless something else has set a new one. Returns the routed entities. */
function rout(mobs, later) {
  const routed = [];
  for (const e of mobs) {
    if (!(e.health > 0) || e.passive || e.type === 'villager') continue;
    if (Math.hypot(e.position.x - HEARTH_BRAZIER.x, e.position.z - HEARTH_BRAZIER.z) > ROUT_RADIUS_M) continue;
    const p = routPoint(e.position.x, e.position.z);
    e.marchX = p.x;
    e.marchZ = p.z;
    routed.push([e, p]);
  }
  if (routed.length) {
    later(() => {
      for (const [e, p] of routed) {
        if (e.marchX !== p.x || e.marchZ !== p.z) continue;
        delete e.marchX;
        delete e.marchZ;
      }
    }, ROUT_MS);
  }
  return routed.map(([e]) => e);
}

/**
 * The beat, in order. ctx: { store, mobs: iterable of the world's mobs, later(fn, ms) }.
 * @type {ReadonlyArray<readonly [string, (ctx: object) => void]>}
 */
export const dawnPayoffBeat = Object.freeze([
  ['notice', ({ store }) => { const s = store.getState(); s.addNotification?.(dawnLine(s), 'success'); }],
  ['swell', ({ store }) => store.getState().triggerBloomSpike?.(DAWN_SWELL_MS)],
  ['flare', ({ store }) => store.getState().triggerGPUSparks?.(new Vector3(HEARTH_BRAZIER.x, FLARE.y, HEARTH_BRAZIER.z), FLARE.color, FLARE.count, 'physical')],
  ['rout', ({ mobs, later }) => { if (leadsWorld()) rout(mobs(), later); }],
  ['lastWord', ({ store, later }) => {
    const { key, type = 'quest', vars } = lastWord(store.getState());
    later(() => store.getState().addNotification?.(key, type, { vars }), LANTERN_LINE_MS);
  }],
].map((step) => Object.freeze(step)));

/** Run the payoff once, at a dawn crossing. */
export function runDawnPayoff(ctx) {
  runIsolatedEffects(dawnPayoffBeat.map(([name, fn]) => [`dawn:${name}`, () => fn(ctx)]));
}

/** Run the payoff at each dawn crossing the bus carries, from `deps` ({ store, mobs, later }). Returns the stop. */
export function startDawnPayoff(deps) {
  return on(EVENTS.dawn, () => runDawnPayoff(deps));
}
