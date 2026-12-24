// kindle.ts: lighting the cold Hearth a new world starts with (game/prologueFlags.ts): by Talk within KINDLE_RANGE_M of it (input/talk.ts),
// or by the first monster to fall (firstFight.ts). Each step of the beat is isolated, so a failing swell never leaves it cold.
import type { StoreApi } from 'zustand';
import type { GameState } from '../store/gameState.ts';
import { emit, EVENTS } from '../game/eventBus.ts';
import { runIsolatedEffects } from '../game/isolatedEffects.ts';
import { LEGACY_ONBOARDED_KEY } from '../game/prologueFlags.js';
import { EMBER_MAX } from '../game/ember.ts';
import { LEND_NOTICE } from './hearthLend.ts';

/** The bloom swell when the fire takes, ms. */
export const KINDLE_SWELL_MS = 650;
export const EMBER_SLEEPS_NOTICE = 'notice.emberSleeps';
/** The first form ends: the lent fire is spent, so say once how the bar fills again. */
export function watchLentRoar(store: Pick<StoreApi<GameState>, 'subscribe'>) {
  const off = store.subscribe((s, p) => {
    if (p.beastFormActive && !s.beastFormActive) {
      off();
      s.addNotification?.(EMBER_SLEEPS_NOTICE, 'info');
    }
  });
  return off;
}

/** The beat, in order. The lent fire is a full ember bar, so the pack that comes next is met as the beast. */
const kindleBeat: readonly (readonly [name: string, step: (ctx: { store: StoreApi<GameState> }) => unknown])[] = [
  ['notice', ({ store }) => store.getState().addNotification?.('notice.kindled', 'success')],
  ['lit', ({ store }) => store.setState({ hearthLit: true, hearthFlame: 1 })],
  ['swell', ({ store }) => store.getState().triggerBloomSpike?.(KINDLE_SWELL_MS)],
  ['voice', () => emit(EVENTS.kindle)],
  ['lend', ({ store }) => {
    store.setState({ ember: EMBER_MAX });
    store.getState().addNotification?.(LEND_NOTICE, 'success');
    watchLentRoar(store);
  }],
  ['onboarded', () => { try { localStorage.setItem(LEGACY_ONBOARDED_KEY, '1'); } catch { /* blocked storage keeps nothing */ } }],
];

/** Run the beat. A Hearth that is not cold is left alone: false. */
export function runKindle(ctx: { store: StoreApi<GameState> }): boolean {
  if (ctx.store.getState().hearthLit !== false) return false;
  runIsolatedEffects(kindleBeat.map(([name, fn]) => [`kindle:${name}`, () => fn(ctx)]));
  return true;
}
