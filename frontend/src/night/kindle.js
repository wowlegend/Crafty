// kindle.js — lighting the cold Hearth (W3-A D2). A fresh profile starts at a cold brazier (game/prologueFlags.js); G or
// Talk within KINDLE_RANGE_M of it (input/talk.js) awaits this chunk and runs the beat once.
//
// The beat is an ordered [name, fn] list (the bossEntrance pattern), each step isolated, so a failing swell never
// strands the gift or leaves the Hearth cold. The brazier itself has no step: its light and ember follow hearthLit and
// hearthFlame (world/Terrain.jsx HomeAnchorRender), so the 'lit' step is what brings it up.
import { emit, EVENTS } from '../game/eventBus.js';
import { runIsolatedEffects } from '../game/isolatedEffects.js';
import { LEGACY_ONBOARDED_KEY } from '../game/prologueFlags.js';
import { HEARTH_BRAZIER } from '../world/homeAnchor.js';
import { EMBER_MAX } from '../game/ember.js';
import { LEND_NOTICE } from './hearthLend.js';

/** The bloom swell when the fire takes, ms. */
export const KINDLE_SWELL_MS = 650;
/** The two husks that crest the ridge once it is lit, and how far from the brazier they stand, metres. */
export const KINDLE_HUSKS = Object.freeze(['emberhusk', 'emberhusk']);
export const KINDLE_HUSK_M = 24;
/** The line raised when the lent fire is spent: how the bar fills again (night/nightStrings.js). */
export const EMBER_SLEEPS_NOTICE = 'notice.emberSleeps';
/** The second husk stands this far beside the first, metres. */
const PAIR_GAP_M = 2;
/** The turns tried from the way the player faces, degrees: ahead first, never behind first. */
const TURNS_DEG = [0, 30, -30, 60, -60, 90, -90, 180];

/** PURE. The points the husks are tried at: KINDLE_HUSK_M from the brazier, ahead of `forward` ({x, z}, any length)
 *  first, then turning out by 30-degree steps to either side. */
export function kindleSites(forward) {
  const len = Math.hypot(forward?.x ?? 0, forward?.z ?? 0);
  const fx = len > 1e-6 ? forward.x / len : 0;
  const fz = len > 1e-6 ? forward.z / len : -1;
  return TURNS_DEG.map((deg) => {
    const a = (deg * Math.PI) / 180;
    const c = Math.cos(a), s = Math.sin(a);
    return [HEARTH_BRAZIER.x + (fx * c - fz * s) * KINDLE_HUSK_M, HEARTH_BRAZIER.z + (fx * s + fz * c) * KINDLE_HUSK_M];
  });
}

/** Place the pair through the spawn door at the first site that takes the leader; returns the ids placed. */
function placeHusks(store, forward) {
  const spawnMob = store.getState().spawnMob;
  if (!spawnMob) return [];
  const opts = { source: 'kindle', group: 'kindle#1' };
  for (const [x, z] of kindleSites(forward)) {
    const lead = spawnMob(x, z, KINDLE_HUSKS[0], null, opts);
    if (lead == null) continue;
    const ids = [lead];
    const dx = x - HEARTH_BRAZIER.x, dz = z - HEARTH_BRAZIER.z, d = Math.hypot(dx, dz) || 1;
    for (const side of [1, -1]) {
      const id = spawnMob(x - (dz / d) * PAIR_GAP_M * side, z + (dx / d) * PAIR_GAP_M * side, KINDLE_HUSKS[1], null, opts);
      if (id != null) { ids.push(id); break; }
    }
    return ids;
  }
  return [];
}

/**
 * The first form ends: the lent fire is spent, so say once how the bar fills again. Returns the unsubscribe.
 * A player who never roars never hears it; the bar then empties at the dawn like any other (game/ember.js).
 */
export function watchLentRoar(store) {
  const off = store.subscribe((s, p) => {
    if (p.beastFormActive && !s.beastFormActive) {
      off();
      s.addNotification?.(EMBER_SLEEPS_NOTICE, 'info');
    }
  });
  return off;
}

/**
 * The beat, in order: the notice, the Hearth lit (its brazier follows), the swell, the voice, the Primal Roar as a gift
 * (a point granted and spent on it, so a respec refunds a real point; a player who already holds the roar keeps the
 * point), the lent fire (a full ember bar, so the husks on the ridge are met as the beast within the first minute: the
 * Ember Prologue, DECISIONS item D+38), the husks, and the profile marked onboarded.
 * @type {ReadonlyArray<readonly [string, (ctx: {store: object, forward: {x: number, z: number}}) => void]>}
 */
export const kindleBeat = Object.freeze([
  ['notice', ({ store }) => store.getState().addNotification?.('notice.kindled', 'success')],
  ['lit', ({ store }) => store.setState({ hearthLit: true, hearthFlame: 1 })],
  ['swell', ({ store }) => store.getState().triggerBloomSpike?.(KINDLE_SWELL_MS)],
  ['voice', () => emit(EVENTS.kindle)],
  ['gift', ({ store }) => {
    store.setState({ talentPoints: (store.getState().talentPoints || 0) + 1 });
    store.getState().spendTalentPoint?.('wildheart_roar');
  }],
  ['lend', ({ store }) => {
    store.setState({ ember: EMBER_MAX });
    store.getState().addNotification?.(LEND_NOTICE, 'success');
    watchLentRoar(store);
  }],
  ['husks', ({ store, forward }) => { placeHusks(store, forward); }],
  ['onboarded', () => { try { localStorage.setItem(LEGACY_ONBOARDED_KEY, '1'); } catch { /* blocked storage keeps nothing */ } }],
].map((step) => Object.freeze(step)));

/** Run the beat once: a Hearth that is not cold is left alone. Returns whether it ran. */
export function runKindle(ctx) {
  if (ctx.store.getState().hearthLit !== false) return false;
  runIsolatedEffects(kindleBeat.map(([name, fn]) => [`kindle:${name}`, () => fn(ctx)]));
  return true;
}
