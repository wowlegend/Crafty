/**
 * hybrids.js — S2-B3-M6: the CURATED fusion roster (the spec-locked v1 stance: lookup, never
 * procedural splicing). Keys are sorted baseType pairs; values are COMPLETE parametric MobModel
 * data (the BEAST_FORMS data-driven precedent) — render-ready, role-spread (skirmisher/bruiser/runner/
 * harasser), names with weight. applyFusion consumes two allies and births ONE hybrid ally at the
 * midpoint of their X/Z (Y takes the HIGHER of the two, so it never spawns underground), reusing the
 * first consumed id (unique by construction; no id-allocator needed).
 */
import type { World } from 'miniplex';
import type { Vector3 } from 'three';
import type { Ally, Entity, EntityId } from '../ecs/entity.ts';
import type { Triple } from '../types/place.ts';

export const FUSE_RADIUS = 6; // both allies must be this near the player to fuse

export interface Hybrid {
  readonly id: string;
  readonly name: string;
  readonly color: string;
  readonly bodySize: Triple;
  readonly headSize: Triple;
  readonly legMode: 'spider' | 'quad';
  readonly health: number;
  readonly speed: number;
  readonly damage: number;
  readonly role: string;
}

export const HYBRIDS = {
  dreadweaver: {
    id: 'dreadweaver', name: 'Dreadweaver', color: '#2E8B6A',
    bodySize: [1.2, 0.9, 1.5], headSize: [0.7, 0.6, 0.7], legMode: 'spider',
    health: 140, speed: 2.8, damage: 14, role: 'skirmisher',
  },
  bonehide_bulwark: {
    id: 'bonehide_bulwark', name: 'Bonehide Bulwark', color: '#C9CDB8',
    bodySize: [1.5, 1.3, 1.9], headSize: [0.8, 0.8, 0.9], legMode: 'quad',
    health: 240, speed: 1.2, damage: 10, role: 'bruiser',
  },
  grimhound: {
    id: 'grimhound', name: 'Grimhound', color: '#D8D4C4',
    bodySize: [0.9, 0.75, 1.6], headSize: [0.6, 0.55, 0.75], legMode: 'quad',
    health: 130, speed: 3.4, damage: 16, role: 'runner',
  },
  marrowspinner: {
    id: 'marrowspinner', name: 'Marrowspinner', color: '#9FE8C8',
    bodySize: [0.8, 0.6, 1.3], headSize: [0.55, 0.5, 0.55], legMode: 'spider',
    health: 90, speed: 3.4, damage: 9, role: 'harasser',
  },
} satisfies Record<string, Hybrid>;
export type HybridId = keyof typeof HYBRIDS;

const PAIRS: Readonly<Partial<Record<string, HybridId>>> = {
  'spider+zombie': 'dreadweaver',
  'cow+skeleton': 'bonehide_bulwark',
  'skeleton+spider': 'marrowspinner',
  'duskhound+skeleton': 'grimhound', // the mob-variety pass: new types join the FUSE economy day one
};

export function fuseKey(a: EntityId, b: EntityId): string {
  return [a, b].sort().join('+');
}

/** lookupHybrid(baseA, baseB) -> the hybrid def or undefined (no entry = the channel never starts). */
export function lookupHybrid(a: string, b: string): Hybrid | undefined {
  const id = PAIRS[fuseKey(a, b)];
  return id && HYBRIDS[id];
}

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
 * rebuilds (game/squadRoster.js).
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
