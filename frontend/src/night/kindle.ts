// kindle.js — lighting the cold Hearth (W3-A D2). A fresh profile starts at a cold brazier (game/prologueFlags.js); G or
// Talk within KINDLE_RANGE_M of it (input/talk.js) lights it, and so does the first monster to fall (night/firstFight.js).
//
// The beat is an ordered [name, fn] list (the bossEntrance pattern), each step isolated, so a failing swell never
// strands the gift or leaves the Hearth cold. The brazier itself has no step: its light and ember follow hearthLit and
// hearthFlame (world/Terrain.jsx HomeAnchorRender), so the 'lit' step is what brings it up.
import type { StoreApi } from 'zustand';
import type { GameState } from '../store/gameState.ts';
import { emit, EVENTS } from '../game/eventBus.ts';
import { runIsolatedEffects } from '../game/isolatedEffects.ts';
import { LEGACY_ONBOARDED_KEY } from '../game/prologueFlags.ts';
import { EMBER_MAX } from '../game/ember.ts';
import { LEND_NOTICE } from './hearthLend.ts';

/** The bloom swell when the fire takes, ms. */
export const KINDLE_SWELL_MS = 650;
/** The line raised when the lent fire is spent: how the bar fills again (night/nightStrings.js). */
export const EMBER_SLEEPS_NOTICE = 'notice.emberSleeps';
/**
 * The first form ends: the lent fire is spent, so say once how the bar fills again. Returns the unsubscribe.
 * A player who never roars never hears it; the bar then empties at the dawn like any other (game/ember.js).
 */
export function watchLentRoar(store: Pick<StoreApi<GameState>, 'subscribe'>) {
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
 * point), the lent fire (a full ember bar, so the pack that comes next, night/firstFight.js, is met as the
 * beast), and the profile marked onboarded.
 */
export const kindleBeat: readonly (readonly [name: string, step: (ctx: { store: StoreApi<GameState> }) => unknown])[] = [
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
  ['onboarded', () => { try { localStorage.setItem(LEGACY_ONBOARDED_KEY, '1'); } catch { /* blocked storage keeps nothing */ } }],
];

/** Run the beat once: a Hearth that is not cold is left alone. Returns whether it ran. */
export function runKindle(ctx: { store: StoreApi<GameState> }): boolean {
  if (ctx.store.getState().hearthLit !== false) return false;
  runIsolatedEffects(kindleBeat.map(([name, fn]) => [`kindle:${name}`, () => fn(ctx)]));
  return true;
}
