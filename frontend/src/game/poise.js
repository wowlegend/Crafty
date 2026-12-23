// poise.js: how much of a beating a monster stands before it reels. Every blow of the player's wears its poise down;
// when it breaks, the monster staggers (game/perfectDodge.js: it drops its swing, and the next hits land harder). A blow
// into a raised arm counts for more, so hitting a monster as it winds up is an answer, not only dodging. Left alone, it
// steadies itself.
import { MOB_TYPES } from './mobTypes.js';

const POISE = { skitterling: 14, spider: 45, skeleton: 45, zombie: 52, duskhound: 55, emberhusk: 62, moss_brute: 190 };
/** What a blow into a windup counts for. */
export const COUNTER = 1.7;
const STEADY_AFTER_MS = 2600;
/** After it has reeled it stands firmer for a while, so a fast blade cannot hold it still. */
const FIRM_MS = 2600;
const FIRM = 0.45;

/** The damage that breaks `e`: its kind's own, half its health for a kind with none, more for a captain. */
export function poiseOf(e) {
  return (POISE[e.type] ?? (MOB_TYPES[e.type]?.health ?? e.maxHealth ?? 60) * 0.5) * (e.elite ? 1.8 : 1);
}

/**
 * A blow of `damage` lands on `e` at world time `now`. Returns null when it only flinches, 'broke' when it reels, and
 * 'counter' when what broke it caught its arm raised.
 */
export function pressPoise(e, damage, now) {
  if (e.staggerUntil > now) return null;
  const raised = e.windupUntil > now;
  if (now - (e.pressedAt ?? -Infinity) > STEADY_AFTER_MS) e.pressed = 0;
  e.pressedAt = now;
  e.pressed = (e.pressed || 0) + damage * (raised ? COUNTER : 1) * (e.firmUntil > now ? FIRM : 1);
  const poise = poiseOf(e);
  if (e.pressed < poise) return null;
  e.pressed = 0;
  // The heavier it is the shorter it reels.
  const ms = poise > 120 ? 700 : 950;
  e.staggerUntil = now + ms;
  e.windupUntil = 0;
  e.firmUntil = now + ms + FIRM_MS;
  return raised ? 'counter' : 'broke';
}
