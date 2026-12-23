// What the crosshair says a left click will do (QUEUE:Q26/a). The router already decides it; the crosshair shows that
// decision, so a player aiming past a mob at a wall sees the click will strike the mob, not mine the wall behind it,
// and one aiming at a chest that holds things sees the click opens it.
//
// Written by the Player loop's throttled mirror (Components.jsx) and read by the HUD's Crosshair through a listener
// that sets the DOM directly: the verb changes a few times a second at most, and React never re-renders for it
// (Game-Loop Isolation).
import { routeMouseVerb, type ClickAim } from './verbRouter.ts';

export type Reticle = 'none' | 'strike' | 'open' | 'mine';

/**
 * PURE. The crosshair's state for the router's ctx (input/aimContext.js): 'strike' a mob or the dragon the click
 * reaches, 'open' a loaded chest, 'mine' the block outlined, 'none' when the click would only swing at the air.
 * The router answers 'attack' for a click at nothing too (a whiff), so 'attack' is a strike only when a mob or the dragon
 * is in the melee cone or the aim cone; holding a block (voidhand) the attack is a hurl, which strikes what it is aimed at.
 */
export function reticleState(ctx: Readonly<ClickAim>): Reticle {
  const verb = routeMouseVerb(0, ctx);
  if (verb === 'attack') return ctx.meleeHit || Number.isFinite(ctx.aimedMobDist) ? 'strike' : 'none';
  if (verb === 'interact') return 'open';
  if (verb === 'mine') return 'mine';
  return 'none';
}

let current: Reticle = 'none';
const listeners = new Set<(state: Reticle) => void>();

/** Publish a state; listeners hear only a change. */
export function setReticle(state: Reticle) {
  if (state === current) return;
  current = state;
  for (const fn of listeners) fn(state);
}

export function readReticle() {
  return current;
}

/** Returns the unsubscribe. */
export function subscribeReticle(fn: (state: Reticle) => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
