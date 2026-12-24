// reticle.ts: the sight, which shows what a left click will do: the router's own answer (verbRouter.ts). The player's loop writes it a few times a second
// (player/mirror.ts), and the HUD hears it without drawing anew.
import { routeMouseVerb, type ClickAim } from './verbRouter.ts';

export type Reticle = 'none' | 'strike' | 'open' | 'mine';

/** 'strike' a monster in reach, 'open' a chest with something in it, 'mine' the block outlined; 'none' where the click would only swing at the air. */
export function reticleState(ctx: Readonly<ClickAim>): Reticle {
  const verb = routeMouseVerb(0, ctx);
  if (verb === 'attack') return ctx.meleeHit || ctx.fighting || Number.isFinite(ctx.aimedMobDist) ? 'strike' : 'none';
  return verb === 'interact' ? 'open' : 'mine';
}

/** Moves the sight off the middle, in half-screens right and up: from behind the hero, what they aim at is not quite there. */
export function moveSight(x: number, y: number) {
  if (Math.abs(x - at.x) < 5e-4 && Math.abs(y - at.y) < 5e-4) return;
  at.x = x; at.y = y;
  for (const n of sights) n.style.transform = x || y ? `translate(${(x * 50).toFixed(2)}vw, ${(-y * 50).toFixed(2)}vh)` : '';
}
const at = { x: 0, y: 0 };
const sights = new Set<HTMLElement>();
/** Answers the way to take it off again. */
export function sightIs(node: HTMLElement | null): () => void { if (node) sights.add(node); return () => { if (node) sights.delete(node); }; }

let current: Reticle = 'none';
const listeners = new Set<(state: Reticle) => void>();

/** Publish a state; listeners hear only a change. */
export function setReticle(state: Reticle) {
  if (state === current) return;
  current = state;
  for (const fn of listeners) fn(state);
}

export const readReticle = () => current;

/** Returns the unsubscribe. */
export function subscribeReticle(fn: (state: Reticle) => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
