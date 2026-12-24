// poise.ts: how much of a beating a monster stands before it reels. Every blow of the player's wears its poise down;
// when it breaks, the monster staggers (game/perfectDodge.js: it drops its swing, and the next hits land harder). A blow
// into a raised arm counts for more, so hitting a monster as it winds up is an answer, not only dodging. Left alone, it
// steadies itself.
import type { Mob } from '../ecs/entity.ts';
import { MOB_TYPES } from './mobTypes.ts';

const POISE: Readonly<Record<string, number>> = { skitterling: 14, spider: 48, skeleton: 45, zombie: 68, duskhound: 60, emberhusk: 78, moss_brute: 210 };
/** What a blow into a windup counts for. */
export const COUNTER = 1.4;
const STEADY_AFTER_MS = 2600;
/** After it has reeled it stands firmer for a while, so a fast blade cannot hold it still. */
const FIRM_MS = 2600;
const FIRM = 0.45;

/** A lord of the dark's (night/lords), whatever body it wears: it reels, and seldom. */
const LORDLY = 250;

/** The light blow of someone on their first day: what the numbers above are counted in. */
const LIGHT = 25;

/** The last part of a tell, and all of a rush: the blow is on its way, and only what is this heavy still stops it (a combo's
 *  last cut, a held blow, a great spell). Early, any blade will do; late, step aside. */
const COMMITTED = 0.4;
const HEAVY = 62;

/** What breaks `e`, in the damage of a first day's blows: its kind's own, half its health for a kind with none, more for a captain. */
export function poiseOf(e: Pick<Mob, 'type' | 'elite'> & { maxHealth?: number; missionLord?: unknown }) {
  return (e.missionLord ? LORDLY : POISE[e.type] ?? (MOB_TYPES[e.type]?.health ?? e.maxHealth ?? 60) * 0.5) * (e.elite ? 1.8 : 1);
}

/**
 * A blow of `damage` lands on `e` at world time `now`, from someone whose light blow is worth `light`: what wears a monster
 * down is how heavy a blow is for them, so it is the same fight at level ten, where every tap once stopped every monster.
 * Returns null when it only flinches, 'broke' when it reels, and 'counter' when what broke it caught its arm raised.
 */
export function pressPoise(e: Mob, damage: number, now: number, light = LIGHT): 'broke' | 'counter' | null {
  if ((e.staggerUntil ?? 0) > now) return null;
  const raised = (e.windupUntil ?? 0) > now;
  if (now - (e.pressedAt ?? -Infinity) > STEADY_AFTER_MS) e.pressed = 0;
  e.pressedAt = now;
  const weight = damage * (LIGHT / light);
  e.pressed = (e.pressed || 0) + weight * (raised ? COUNTER : 1) * ((e.firmUntil ?? 0) > now ? FIRM : 1);
  if ((e.rushing || (raised && e.windupUntil! - now < COMMITTED * (e.windupMs ?? 0))) && weight < HEAVY) return null;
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
