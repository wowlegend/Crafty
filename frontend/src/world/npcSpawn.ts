import * as THREE from 'three';
import type { Mob } from '../ecs/entity.ts';
import { HUB_NPC_ANCHORS, type NeighbourRole } from './hubLayout.ts';

/** The Hearth's neighbours, each at the place hubLayout.ts gives their role. They stand at their post: `isStatic` keeps the AI and the movement off
 *  them, and as villagers the minimap, the compass and the talk key find them. */
export interface Neighbour { role: NeighbourRole; name: string; color: string; glyph: string }
export const HUB_NPCS: readonly Neighbour[] = [
  { role: 'merchant', name: 'Bram the Trader', color: '#8b5a2b', glyph: '?' },
  { role: 'smith', name: 'Mara the Smith', color: '#7A5230', glyph: '!' },
  { role: 'guide', name: 'Old Pike the Warden', color: '#6B5A3A', glyph: '!' },
  { role: 'healer', name: 'Sister Wren', color: '#9A6A4A', glyph: '+' },
];

export function anchorFor(role: string): { pos: readonly number[]; facing: number } {
  return HUB_NPC_ANCHORS.find((a) => a.role === role) || { pos: [0, 6], facing: 0 };
}

export function makeNpcEntity(npc: Neighbour, id: number, groundY: number): Mob {
  const a = anchorFor(npc.role);
  return {
    isMob: true,        // reuse the MobModel render + mobsQuery; the AI tick gates on !isStatic
    isNPC: true,
    isStatic: true,
    id,
    type: 'villager',   // reuse the villager body/eyes/nose render; the minimap and compass find NPCs by this type
    role: npc.role,
    npcName: npc.name,
    glyph: npc.glyph,
    position: new THREE.Vector3(a.pos[0], groundY, a.pos[1]),
    color: npc.color,
    health: 200, maxHealth: 200,
    speed: 0, passive: true, damage: 0,
    rotation: a.facing, facing: a.facing, // facing: the way it works at its post
    targetX: a.pos[0], targetZ: a.pos[1], // shape parity with spawnMob (unused while isStatic)
    homeX: a.pos[0], homeZ: a.pos[1],
    moveTimer: 0, isMoving: false, isAggro: false, lastAttackTime: 0, knockback: null, lastHit: 0,
  };
}
