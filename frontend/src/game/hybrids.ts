// hybrids.ts: what two of the player's creatures become when they are fused. Not every pair does.
import type { World } from 'miniplex';
import type { Vector3 } from 'three';
import type { Ally, Entity, EntityId } from '../ecs/entity.ts';
import type { Triple } from '../types/place.ts';

export const FUSE_RADIUS = 6; // both must be this near the player, metres

export interface Hybrid {
  readonly id: string;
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
    id: 'dreadweaver', color: '#2E8B6A',
    bodySize: [1.2, 0.9, 1.5], headSize: [0.7, 0.6, 0.7], legMode: 'spider',
    health: 140, speed: 2.8, damage: 14,
  },
  bonehide_bulwark: {
    id: 'bonehide_bulwark', color: '#C9CDB8',
    bodySize: [1.5, 1.3, 1.9], headSize: [0.8, 0.8, 0.9], legMode: 'quad',
    health: 240, speed: 1.2, damage: 10,
  },
  grimhound: {
    id: 'grimhound', color: '#D8D4C4',
    bodySize: [0.9, 0.75, 1.6], headSize: [0.6, 0.55, 0.75], legMode: 'quad',
    health: 130, speed: 3.4, damage: 16,
  },
  marrowspinner: {
    id: 'marrowspinner', color: '#9FE8C8',
    bodySize: [0.8, 0.6, 1.3], headSize: [0.55, 0.5, 0.55], legMode: 'spider',
    health: 90, speed: 3.4, damage: 9,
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

/** Undefined for a pair that does not fuse. */
export function lookupHybrid(a: string, b: string): Hybrid | undefined {
  const id = PAIRS[fuseKey(a, b)];
  return id && HYBRIDS[id];
}

/** Two allies become one, between them and as high as the higher, under the first one's id. Null for a pair that does not fuse. */
export function applyFusion(world: World<Entity>, a: Ally, b: Ally): Ally | null {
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

/** The ally that a fusion makes, and that a loaded squad is rebuilt as (game/squadRoster.ts). */
export function hybridAlly(def: Hybrid, id: EntityId, position: Vector3, rotation = 0): Ally {
  return {
    isAlly: true, id, position, type: def.id, baseType: def.id, hybridId: def.id,
    color: def.color, bodySize: def.bodySize, headSize: def.headSize, legMode: def.legMode,
    health: def.health, maxHealth: def.health, speed: def.speed, damage: def.damage,
    lastAllyAttack: 0,
    rotation, // the picture turns it by this every frame: without one it could not be seen
    isAggro: false, isMoving: false, knockback: null, lastHit: 0, snapSync: true,
  };
}
