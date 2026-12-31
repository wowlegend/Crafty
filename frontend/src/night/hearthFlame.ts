// hearthFlame.js — the Hearth's flame. The siege's
// marchers at the brazier drain it; at 0 the Hearth is doused and leaves the lit lights (game/lights.js), so it wards no
// ground, lends no roar and draws no siege, and the dawn reads "survived", not "held". G or Talk at a doused brazier when
// calm relights it (input/talk.js), and one that held is whole again at dawn (store/night.ts). Saved by its quarter. The siege director ticks it at 1 Hz and writes the
// store only when its quarter changes (the brazier's light and glow read that one field, world/Terrain.jsx).
import type { StoreApi } from 'zustand';
import type { GameState } from '../store/gameState.ts';
import { EVENTS, emit } from '../game/eventBus.ts';
import { LOW_FLAME } from '../game/fireOut.ts';

/** How near the brazier a marcher drains the flame, metres across the ground (siegeDirector.js ARRIVED_M matches it). */
export const FLAME_REACH_M = 3;
/**
 * Flame lost per marcher-second within FLAME_REACH_M: two marchers left on the brazier douse a full flame in 18 s,
 * and the brazier shows its first lost quarter after 9 marcher-seconds. At 30 s a steady defender cut marchers down
 * at the brazier before the first quarter went in two J1 takes in three (39e380b5 and 2544f7dc). At 45 s the flame
 * dipped a quarter or two on most takes, but held whole on three of nineteen (J1 on b4192504 to 8413bfa6), so a
 * quarter goes after 9 marcher-seconds, not 11.25: no take seen lost half the flame or more (at most 33.75
 * marcher-seconds), which at 36 s still leaves a sixteenth lit at dawn. 0 switches the bet off (the flame never
 * drains), the setting the second of the two judging nights plays at.
 */
export const FLAME_DRAIN = 1 / 36;
/** What is told as it is lit again by hand (night/nightStrings.ts); that it went out, night/fireWatch.ts says. */
export const RELIT_NOTICE = 'notice.hearthRelit', LOW_NOTICE = 'notice.hearthLow';

/** With everyone far from home nobody sees the marchers who went for the fire, so they are reckoned (night/siegeRun.ts): this share of what one at the
 *  brazier does, since they come singly and the village harries them. Five that nobody holds off put a whole fire out in about a hundred seconds: a run
 *  home as the dragon. */
export const AWAY_SHARE = 1 / 14;
/** To whoever leads the world, with how much is left; and to their friends, for a notice that crosses has no number in it. */
export const FAR_NOTICE = 'notice.hearthFar', FAR_NOTICE_ALL = 'notice.hearthFarAll';
/** How near the fire a block or a beast is of any use to it, metres. */
export const GUARDS_M = 14;
/** The village's own four hold one marcher between them; walls hold one for every so many blocks, up to a few; and each beast left at home one. */
export const heldOff = ({ walls, guards }: { walls: number; guards: number }) => 1 + Math.min(4, Math.floor(walls / 14)) + guards;
/** The blocks the players have set within GUARDS_M of `home`. */
export function wallsAt(blocks: ReadonlyMap<string, number> | null | undefined, home: { x: number; z: number }): number {
  let n = 0;
  if (blocks) for (const [key, block] of blocks) {
    if (!(block > 0)) continue;
    const x = parseInt(key, 10), z = parseInt(key.slice(key.lastIndexOf('_') + 1), 10);
    if (Math.abs(x - home.x) < GUARDS_M && Math.abs(z - home.z) < GUARDS_M) n++;
  }
  return n;
}

/** The flame after `dt` seconds with `marchersNear` marchers at the brazier, never below 0. Pure. */
export function flameStep(flame: number, marchersNear: number, dt: number, drain = FLAME_DRAIN) {
  return Math.max(0, flame - drain * marchersNear * dt);
}

/** What the store shows of a flame: its quarter, rounded up, so the brazier dims only once a quarter is gone, and 0
 *  only when it is out. */
export function flameShown(flame: number) {
  return flame <= 0 ? 0 : Math.ceil(flame * 4) / 4;
}

/** Relight a doused Hearth: the flame, its line and its voice. By hand, by night, with a shrine's light to be had (game/fireOut.ts), it only burns low. The
 *  notice it told, or null, changing nothing, unless the Hearth is lit and its flame is out. */
export function relightHearth(store: Pick<StoreApi<GameState>, 'getState' | 'setState'>, low = false): typeof RELIT_NOTICE | typeof LOW_NOTICE | null {
  const s = store.getState();
  if (s.hearthLit !== true || s.hearthFlame > 0) return null;
  store.setState({ hearthFlame: low ? LOW_FLAME : 1 });
  const told = low ? LOW_NOTICE : RELIT_NOTICE;
  s.addNotification?.(told, 'success');
  emit(EVENTS.kindle);
  return told;
}
