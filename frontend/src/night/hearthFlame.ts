// hearthFlame.ts: the Hearth's flame. The siege's marchers at the brazier drain it; at 0 the Hearth is doused: it wards no ground, lends no
// roar and draws no siege until it is relit (input/talk.ts). Not saved: a reload restores it. The siege director ticks it, and writes the
// store only when its quarter changes.
import type { StoreApi } from 'zustand';
import type { GameState } from '../store/gameState.ts';
import { EVENTS, emit } from '../game/eventBus.ts';

/** How near the brazier a marcher drains the flame, metres across the ground. */
export const FLAME_REACH_M = 3;
/** Flame lost per marcher-second within FLAME_REACH_M: a quarter is gone after nine, all of it after thirty-six. */
export const FLAME_DRAIN = 1 / 36;
export const DOUSED_NOTICE = 'notice.hearthDoused';
export const RELIT_NOTICE = 'notice.hearthRelit';

/** The flame after `dt` seconds with `marchersNear` marchers at the brazier, never below 0. Pure. */
export function flameStep(flame: number, marchersNear: number, dt: number) {
  return Math.max(0, flame - FLAME_DRAIN * marchersNear * dt);
}

/** What the store shows: the quarter, rounded up, and 0 only when it is out. */
export function flameShown(flame: number) {
  return flame <= 0 ? 0 : Math.ceil(flame * 4) / 4;
}

/** Relight a doused Hearth. False, changing nothing, unless it is lit and its flame is out. */
export function relightHearth(store: Pick<StoreApi<GameState>, 'getState' | 'setState'>): boolean {
  const s = store.getState();
  if (s.hearthLit !== true || s.hearthFlame > 0) return false;
  store.setState({ hearthFlame: 1 });
  s.addNotification?.(RELIT_NOTICE, 'success');
  emit(EVENTS.kindle);
  return true;
}
