/**
 * squadRoster.ts — the bound squad as its world saves it (deep audit 2026-10-30, lane L3; the soulbind spec,
 * docs/superpowers/specs/2026-06-10-crafty-s2b3-soulbind-design.md: the roster persists in the progression slice, the
 * positions do not, and the squad comes back at the player). A creature is its type: a mob type (game/mobTypes.js) or a
 * hybrid's id (game/hybrids.js). Everything else it carries derives from the type, as a bind (game/allegiance.js
 * convertMobToAlly) and a fusion (hybridAlly) derive it, so the save holds no second copy of a stat; the bodies are rebuilt
 * from it by world/squadPersistence.js. Pure.
 */
import type { Ally as Member } from '../store/gameState.ts';
import { MOB_TYPES } from './mobTypes.ts';
import { HYBRIDS } from './hybrids.ts';
import { isBindable } from './allegiance.ts';
import { isCreatureType } from './creatureIds.ts';

/** An ally's body, or what a save says of one. */
type Listed = { type?: unknown; creatureWins?: unknown; wins?: unknown; riseFor?: unknown } | null | undefined;

const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
/** A type a squad can hold: a hybrid, a creature (whose type registers with the creature chunk), or a mob type a bind accepts. */
const allyType = (type: unknown): type is string => typeof type === 'string' && (own(HYBRIDS, type) || isCreatureType(type) || (own(MOB_TYPES, type) && isBindable(type)));

// A roster creature's victories toward its evolution (game/creatures.js): an ally carries them as creatureWins, a save's
// entry as wins; anything but a whole count above nought is none.
const winsOf = (a: NonNullable<Listed>) => {
  const w = a.creatureWins ?? a.wins;
  return typeof w === 'number' && Number.isInteger(w) && w > 0 ? w : 0;
};

/** The roster of `allies` (ECS ally entities, or a save's entries): one `{ type }` each, in their order, with `wins` where it has any; what the rune Rise has raised is in none. */
export function rosterOf(allies: readonly Listed[]): Member[] {
  return allies.filter((a): a is { type: string } => !!a && !a.riseFor && allyType(a.type)).map((a) => {
    const wins = winsOf(a);
    return wins ? { type: a.type, wins } : { type: a.type };
  });
}

/** A save's roster, kept to the entries a squad can hold; anything else is no squad. */
export function liveSquad(saved: unknown): Member[] {
  return Array.isArray(saved) ? rosterOf(saved) : [];
}
