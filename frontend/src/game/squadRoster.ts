// squadRoster.ts: the squad as a world's save keeps it: the type of each, its wins and what its player calls it, for everything else follows from the type. The bodies are made again
// from it by world/squadPersistence.ts, at the player.
import type { Ally as Member } from '../store/gameState.ts';
import { MOB_TYPES } from './mobTypes.ts';
import { HYBRIDS } from './hybrids.ts';
import { isBindable } from './allegiance.ts';
import { isCreatureType } from './creatureIds.ts';

/** An ally's body, or what a save says of one. */
type Listed = { type?: unknown; creatureWins?: unknown; wins?: unknown; givenName?: unknown; name?: unknown; riseFor?: unknown; starlit?: unknown } | null | undefined;

const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
/** A type a squad can hold: a hybrid, a creature (whose type registers with the creature chunk), or a mob type a bind accepts. */
const allyType = (type: unknown): type is string => typeof type === 'string' && (own(HYBRIDS, type) || isCreatureType(type) || (own(MOB_TYPES, type) && isBindable(type)));

// The victories toward an evolution (game/creatures.ts): an ally has them as creatureWins, a save as wins.
const winsOf = (a: NonNullable<Listed>) => {
  const w = a.creatureWins ?? a.wins;
  return typeof w === 'number' && Number.isInteger(w) && w > 0 ? w : 0;
};

/** Longer than any the page takes (pets/names.ts NAME_MAX letters): what is, no page wrote. */
const NAME_MOST = 48;
const nameOf = (a: NonNullable<Listed>) => {
  const n = a.givenName ?? a.name;
  return typeof n === 'string' && n.length <= NAME_MOST ? n.trim() : '';
};

/** The roster of `allies` (ECS ally entities, or a save's entries): one `{ type }` each, in their order, with `wins`, a `name` and `starlit` where it has them; what the rune Rise has raised is in none. */
export function rosterOf(allies: readonly Listed[]): Member[] {
  return allies.filter((a): a is NonNullable<Listed> & { type: string } => !!a && !a.riseFor && allyType(a.type)).map((a) => {
    const wins = winsOf(a), name = nameOf(a);
    return { type: a.type, ...(wins && { wins }), ...(name && { name }), ...(a.starlit === true && isCreatureType(a.type) && { starlit: true }) };
  });
}

/** A save's roster, kept to the entries a squad can hold; anything else is no squad. */
export function liveSquad(saved: unknown): Member[] {
  return Array.isArray(saved) ? rosterOf(saved) : [];
}
