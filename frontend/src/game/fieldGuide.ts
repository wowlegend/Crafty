// fieldGuide.ts — what the player has met of the creature roster (ui/FieldGuidePanel.jsx): the creatures seen in the
// wild and those bound to the squad. A world's own record, kept in its save's progression slice beside the squad. Pure.
import type { Mob } from '../ecs/entity.ts';
import { CREATURE_TYPES as CREATURE_IDS, isCreatureType as isCreature, type CreatureId } from './creatureIds.ts';

/** Replaced, never changed. */
export interface FieldGuide { readonly seen: readonly CreatureId[]; readonly bound: readonly CreatureId[] }

/** A world that has met no creature. */
export const EMPTY_GUIDE: FieldGuide = { seen: [], bound: [] };

/** How near a creature has to come to count as seen, in metres: a sighting, not a spawn at the edge of the loaded world. */
export const SEEN_M = 24;

const ids = (list: unknown): CreatureId[] => (Array.isArray(list) ? [...new Set(list.filter(isCreature))] : []);

/** A save's record, kept to creatures the roster holds; a bound creature is a seen one. Anything else is none. */
export function liveGuide(saved: unknown): FieldGuide {
  if (!saved || typeof saved !== 'object') return EMPTY_GUIDE;
  const guide = saved as { [K in keyof FieldGuide]?: unknown };
  const bound = ids(guide.bound);
  return { seen: ids([...ids(guide.seen), ...bound]), bound };
}

/**
 * `guide` with `seen` and `bound` (creature ids) added; the same object when that adds nothing, so a store write can be
 * skipped. A bound creature is seen too.
 */
export function noteInGuide(guide: FieldGuide, seen: readonly string[] = [], bound: readonly string[] = []): FieldGuide {
  const s = new Set(guide.seen), b = new Set(guide.bound);
  const before = s.size + b.size;
  for (const id of bound) if (isCreature(id)) { b.add(id); s.add(id); }
  for (const id of seen) if (isCreature(id)) s.add(id);
  if (s.size + b.size === before) return guide;
  // Kept in roster order, so a save reads the same whatever order the creatures were met in.
  return { seen: CREATURE_IDS.filter((id) => s.has(id)), bound: CREATURE_IDS.filter((id) => b.has(id)) };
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

/**
 * Whether a world is offered a first creature (ui/FieldGuidePanel.jsx): it has bound none and its squad (the store's
 * roster) is empty. Derived, so the offer needs no save of its own: the one chosen is bound, and the offer is gone.
 */
export const starterOffered = (guide: FieldGuide | null | undefined, squad: readonly unknown[] | null | undefined): boolean => !!guide && guide.bound.length === 0 && (!Array.isArray(squad) || squad.length === 0);
