// What the crosshair says a left click will do (QUEUE:Q26/a). The router already decides it; the crosshair shows that
// decision, so a player aiming past a mob at a wall sees the click will strike the mob, not mine the wall behind it,
// and one aiming at a chest that holds things sees the click opens it.
//
// Written by the Player loop's throttled mirror (Components.jsx) and read by the HUD's Crosshair through a listener
// that sets the DOM directly: the verb changes a few times a second at most, and React never re-renders for it
// (Game-Loop Isolation).
import { routeMouseVerb } from './verbRouter.js';

/**
 * PURE. The crosshair's state for the router's ctx (input/aimContext.js): 'strike' a mob or the dragon the click
 * reaches, 'open' a loaded chest, 'mine' the block outlined, 'none' when the click would only swing at the air.
 * The router answers 'attack' for a click at nothing too (a whiff), so 'attack' is a strike only when a mob or the dragon
 * is in the melee cone or the aim cone; holding a block (voidhand) the attack is a hurl, which strikes what it is aimed at.
 */
export function reticleState(ctx) {
  const verb = routeMouseVerb(0, ctx);
  if (verb === 'attack') return ctx.meleeHit || Number.isFinite(ctx.aimedMobDist) ? 'strike' : 'none';
  if (verb === 'interact') return 'open';
  if (verb === 'mine') return 'mine';
  return 'none';
}

/** Moves the sight off the middle, in half-screens right and up: from behind the hero, what they aim at is not quite there. */
export function moveSight(x, y) {
  if (Math.abs(x - at.x) < 5e-4 && Math.abs(y - at.y) < 5e-4) return;
  at.x = x; at.y = y;
  for (const n of sights) n.style.transform = x || y ? `translate(${(x * 50).toFixed(2)}vw, ${(-y * 50).toFixed(2)}vh)` : '';
}
const at = { x: 0, y: 0 };
const sights = new Set();
/** @returns {() => void} takes it off again */
export function sightIs(node) { sights.add(node); return () => sights.delete(node); }

let current = 'none';
const listeners = new Set();

/** Publish a state; listeners hear only a change. */
export function setReticle(state) {
  if (state === current) return;
  current = state;
  for (const fn of listeners) fn(state);
}

export function readReticle() {
  return current;
}

/** @returns {() => void} the unsubscribe */
export function subscribeReticle(fn) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
