// dawnPayoff.ts: the night ends on a beat: the Hearth's line, a bloom swell, its flare, the hostiles near home sent running, and last a
// word about the night to come. It hangs on the bus's dawn, the crossing, so a load at dawn fires nothing. Each step is isolated, so a
// failing swell never keeps the rout from running.
import { Vector3 } from 'three';
import type { StoreApi } from 'zustand';
import type { Mob } from '../ecs/entity.ts';
import type { GameState } from '../store/gameState.ts';
import type { Flat } from '../types/place.ts';
import { runIsolatedEffects } from '../game/isolatedEffects.ts';
import { EVENTS, on } from '../game/eventBus.ts';
import { bloodTonight, isBloodNight } from '../game/bloodMoon.ts';
import { tallyNotice, tallyOf, type Notice } from './tally.ts';
import { HEARTH_BRAZIER, HEARTH_Y } from '../world/homeAnchor.js';
import { leadsWorld } from '../net/role.ts';
import { morningWord } from './deep.ts';
import { outFrom } from '../utils/maths.ts';

/** The swell, ms (longer than the kindle's: the whole night lets go). */
export const DAWN_SWELL_MS = 900;
/** Hostiles within this of the brazier are routed, metres across the ground. */
export const ROUT_RADIUS_M = 40;
/** How far out from the brazier a routed hostile is sent, metres, and for how long, ms. */
export const ROUT_TO_M = 56;
export const ROUT_MS = 8000;
/** The flare: ember sparks at the brazier's bowl. */
const FLARE = Object.freeze({ color: '#FFB347', count: 40, y: HEARTH_Y + 0.5 + 1.35 });

/** The last word waits this long, ms: it reads after the dawn's reward line (world/survivalSystem.ts). */
export const LANTERN_LINE_MS = 2000;

/** Held, brought back in the night, or out. */
export const dawnLine = ({ hearthLit, hearthFlame, fireOutOn, nightCount }: Pick<GameState, 'hearthLit' | 'hearthFlame'> & Partial<Pick<GameState, 'fireOutOn' | 'nightCount'>>) => (
  hearthLit !== true || !(hearthFlame > 0) ? 'notice.hearthOut' : fireOutOn && fireOutOn === nightCount ? 'notice.hearthBack' : 'notice.hearthHeld');

/** The night's last word: that it opened a deeper one, what the player won from the blood moon that set, or that one rises tonight, else Mara's lantern. */
function lastWord(state: GameState): Notice {
  if (isBloodNight(state.worldSeed ?? 0, state.nightCount)) return tallyNotice(tallyOf(state));
  const deep = morningWord(state);
  if (deep) return { key: deep, type: 'reward' };
  return { key: bloodTonight(state) ? 'notice.blood.morning' : 'notice.lanternHint' };
}

/** Send the hostiles near home outward: each gets a march anchor (workers/ai.worker.ts walks to it), taken back after
 *  ROUT_MS unless something else has set a new one. */
function rout(mobs: Iterable<Mob>, later: Payoff['later']) {
  const routed: [Mob, Flat][] = [];
  for (const e of mobs) {
    if (!(e.health > 0) || e.passive || e.type === 'villager') continue;
    if (Math.hypot(e.position.x - HEARTH_BRAZIER.x, e.position.z - HEARTH_BRAZIER.z) > ROUT_RADIUS_M) continue;
    const p = outFrom(e.position.x, e.position.z, HEARTH_BRAZIER, ROUT_TO_M);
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
}

interface Payoff {
  store: Pick<StoreApi<GameState>, 'getState'>;
  mobs: () => Iterable<Mob>;
  later: (fn: () => void, ms: number) => unknown;
}

/** The beat, in order. */
export const dawnPayoffBeat: readonly (readonly [name: string, step: (ctx: Payoff) => void])[] = [
  ['notice', ({ store }) => { const s = store.getState(); if (!s.vigil) s.addNotification?.(dawnLine(s), 'success'); }],
  ['swell', ({ store }) => store.getState().triggerBloomSpike(DAWN_SWELL_MS)],
  ['flare', ({ store }) => store.getState().triggerGPUSparks?.(new Vector3(HEARTH_BRAZIER.x, FLARE.y, HEARTH_BRAZIER.z), FLARE.color, FLARE.count, 'fireball')],
  ['rout', ({ mobs, later }) => { if (leadsWorld()) rout(mobs(), later); }],
  ['lastWord', ({ store, later }) => {
    const { key, type = 'quest', vars } = lastWord(store.getState());
    later(() => {
      const s = store.getState();
      if (key !== 'notice.lanternHint' || !s.missionCard) s.addNotification?.(key, type, { vars }); // a shop's tip never speaks over the story
    }, LANTERN_LINE_MS);
    const deeper = morningWord(store.getState()); // after a blood moon's own count
    if (deeper && deeper !== key) later(() => store.getState().addNotification?.(deeper, 'reward'), LANTERN_LINE_MS * 2.5);
  }],
];

/** Run the payoff once, at a dawn crossing. */
function runDawnPayoff(ctx: Payoff) {
  runIsolatedEffects(dawnPayoffBeat.map(([name, fn]) => [`dawn:${name}`, () => fn(ctx)]));
}

/** Run the payoff at each dawn crossing the bus carries, from `deps` ({ store, mobs, later }). Returns the stop. */
export function startDawnPayoff(deps: Payoff) {
  return on(EVENTS.dawn, () => runDawnPayoff(deps));
}
