// fieldGuide.ts: the creatures the player has met: those seen in the wild, those bound to the squad, and those it has had starlit (starlit.ts). A world's own record, saved beside the squad.
import type { Mob } from '../ecs/entity.ts';
import { CREATURE_TYPES as CREATURE_IDS, isCreatureType as isCreature, type CreatureId } from './creatureIds.ts';

/** Replaced, never changed. */
export interface FieldGuide { readonly seen: readonly CreatureId[]; readonly bound: readonly CreatureId[]; readonly starlit: readonly CreatureId[] }

/** A world that has met no creature. */
export const EMPTY_GUIDE: FieldGuide = { seen: [], bound: [], starlit: [] };

/** How near a creature has to come to count as seen, in metres: a sighting, not a spawn at the edge of the loaded world. */
export const SEEN_M = 24;

const ids = (list: unknown): CreatureId[] => (Array.isArray(list) ? [...new Set(list.filter(isCreature))] : []);

/** A save's record, kept to creatures the roster holds; a bound creature is a seen one. Anything else is none. */
export function liveGuide(saved: unknown): FieldGuide {
  if (!saved || typeof saved !== 'object') return EMPTY_GUIDE;
  const guide = saved as { [K in keyof FieldGuide]?: unknown };
  const starlit = ids(guide.starlit), bound = ids([...ids(guide.bound), ...starlit]);
  return { seen: ids([...ids(guide.seen), ...bound]), bound, starlit };
}

/** `guide` with these creatures added: the SAME object when that adds nothing. */
export function noteInGuide(guide: FieldGuide, seen: readonly string[] = [], bound: readonly string[] = [], starlit: readonly string[] = []): FieldGuide {
  const s = new Set(guide.seen), b = new Set(guide.bound), l = new Set(guide.starlit);
  const before = s.size + b.size + l.size;
  for (const id of bound) if (isCreature(id)) { b.add(id); s.add(id); }
  for (const id of seen) if (isCreature(id)) s.add(id);
  for (const id of starlit) if (isCreature(id)) l.add(id);
  if (s.size + b.size + l.size === before) return guide;
  // Kept in roster order, so a save reads the same whatever order the creatures were met in.
  return { seen: CREATURE_IDS.filter((id) => s.has(id)), bound: CREATURE_IDS.filter((id) => b.has(id)), starlit: CREATURE_IDS.filter((id) => l.has(id)) };
}

/** A creature's standing in `guide`. */
export const guideState = (guide: FieldGuide, id: CreatureId): 'bound' | 'seen' | 'unseen' => (guide.bound.includes(id) ? 'bound' : guide.seen.includes(id) ? 'seen' : 'unseen');

/** The creature types among `mobs` (ECS entities) within SEEN_M of (`x`, `z`) that `guide` has not seen. */
export function sightings(guide: FieldGuide, mobs: Iterable<Mob>, x: number, z: number): CreatureId[] {
  const out: CreatureId[] = [];
  for (const e of mobs) {
    if (!e || !isCreature(e.type) || e.health <= 0 || guide.seen.includes(e.type) || out.includes(e.type)) continue;
    if ((e.position.x - x) ** 2 + (e.position.z - z) ** 2 <= SEEN_M * SEEN_M) out.push(e.type);
  }
  return out;
}

/** Whether a world is offered a first creature: it has bound none and its squad is empty. */
export const starterOffered = (guide: FieldGuide | null | undefined, squad: readonly unknown[] | null | undefined): boolean => !!guide && guide.bound.length === 0 && (!Array.isArray(squad) || squad.length === 0);
