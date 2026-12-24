/**
 * hybrids.ts: what two of the squad can become (world/squadChoices.ts): four pairs, each of them a companion of its own, by name.
 */
import type { World } from 'miniplex';
import type { Vector3 } from 'three';
import type { Ally, Entity, EntityId } from '../ecs/entity.ts';
import type { Triple } from '../types/place.ts';

export interface Hybrid {
  readonly id: string;
  readonly name: string;
  /** The two it is made of, by type. */
  readonly of: readonly [string, string];
  /** Whose body it wears, how many times the size, and what its coat's colours are multiplied by: past 1 it bleaches a dark one to bone. */
  readonly body: string;
  readonly size: number;
  readonly coat: Triple;
  readonly color: string;
  readonly bodySize: Triple;
  readonly headSize: Triple;
  readonly legMode: 'spider' | 'quad';
  readonly health: number;
  readonly speed: number;
  readonly damage: number;
}

export const HYBRIDS = {
  dreadweaver: {
    id: 'dreadweaver', name: 'Dreadweaver', of: ['zombie', 'spider'], body: 'spider', size: 1.45, coat: [1.1, 2.6, 1.9], color: '#5FD6A2',
    bodySize: [1.2, 0.9, 1.5], headSize: [0.7, 0.6, 0.7], legMode: 'spider',
    health: 140, speed: 2.8, damage: 14,
  },
  bonehide_bulwark: {
    id: 'bonehide_bulwark', name: 'Bonehide Bulwark', of: ['cow', 'skeleton'], body: 'cow', size: 1.4, coat: [1.45, 2.3, 3.5], color: '#E9E6D2',
    bodySize: [1.5, 1.3, 1.9], headSize: [0.8, 0.8, 0.9], legMode: 'quad',
    health: 240, speed: 1.2, damage: 10,
  },
  grimhound: {
    id: 'grimhound', name: 'Grimhound', of: ['duskhound', 'skeleton'], body: 'duskhound', size: 1.3, coat: [5.4, 6.4, 4.4], color: '#E6E0CC',
    bodySize: [0.9, 0.75, 1.6], headSize: [0.6, 0.55, 0.75], legMode: 'quad',
    health: 130, speed: 3.4, damage: 16,
  },
  marrowspinner: {
    id: 'marrowspinner', name: 'Marrowspinner', of: ['skeleton', 'spider'], body: 'skitterling', size: 2.1, coat: [4.6, 7, 4], color: '#C8FFE6',
    bodySize: [0.8, 0.6, 1.3], headSize: [0.55, 0.5, 0.55], legMode: 'spider',
    health: 90, speed: 3.4, damage: 9,
  },
} satisfies Record<string, Hybrid>;
export type HybridId = keyof typeof HYBRIDS;

const PAIRS = new Map<string, Hybrid>(Object.values(HYBRIDS).map((h) => [pairKey(...h.of), h]));
function pairKey(a: string, b: string): string { return [a, b].sort().join('+'); }

/** What an `a` and a `b` become, in either order, or undefined. */
export const lookupHybrid = (a: string, b: string): Hybrid | undefined => PAIRS.get(pairKey(a, b));
/** What a squad of these `types` could make now. */
export const readyIn = (types: readonly string[]): Hybrid[] => Object.values(HYBRIDS).filter((h) => h.of.every((t) => types.includes(t)));
/** What one of `type` can be half of. */
export const halfOf = (type: string): Hybrid[] => Object.values(HYBRIDS).filter((h) => (h.of as readonly string[]).includes(type));

/** applyFusion(world, allyA, allyB) -> the hybrid ally entity (allyA's id reused) or null. */
export function applyFusion(world: World<Entity>, a: Ally | null | undefined, b: Ally | null | undefined): Ally | null {
  if (!a || !b || !a.isAlly || !b.isAlly) return null;
  const def = lookupHybrid(a.baseType || a.type, b.baseType || b.type);
  if (!def) return null;
  const mid = a.position.clone();
  mid.x = (a.position.x + b.position.x) / 2;
  mid.y = Math.max(a.position.y, b.position.y);
  mid.z = (a.position.z + b.position.z) / 2;
  const id = a.id;
  world.remove(a);
  world.remove(b);
  return world.add(hybridAlly(def, id, mid, a.rotation ?? 0));
}

/**
 * The hybrid ally entity for `def` at `position` (a THREE.Vector3): the one a fusion births, and the one a loaded squad
 * rebuilds (world/squadPersistence.ts).
 */
export function hybridAlly(def: Hybrid, id: EntityId, position: Vector3, rotation = 0): Ally {
  return {
    isAlly: true, id, position, type: def.id, baseType: def.id, hybridId: def.id,
    color: def.color, bodySize: def.bodySize, headSize: def.headSize, legMode: def.legMode,
    health: def.health, maxHealth: def.health, speed: def.speed, damage: def.damage,
    lastAllyAttack: 0,
    // the MobModel ENTITY CONTRACT (iter-59): the renderer reads these every frame —
    // rotation.y = undefined poisons the Euler -> NaN matrix -> an INVISIBLE mesh (the
    // second half of the invisible-hybrid bug; the Vector3 position was the first).
    rotation,
    isAggro: false, isMoving: false, knockback: null, lastHit: 0, snapSync: true,
  };
}
