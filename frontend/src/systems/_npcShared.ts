import { useState, useEffect } from 'react';
import * as THREE from 'three';
import type { Query } from 'miniplex';
import type { Triple } from '../types/place.ts';
import type { ItemName } from '../data/items.ts';
import { ecs } from '../ecs/world.ts';
import { GameMethods } from '../GameMethods';
import { simStream } from '../game/simRandom.ts';

// Shared ECS pickup state for the NPC systems (XPOrb/Loot render + spawn) + the miniplex React hook.
// Hoisted VERBATIM from SimplifiedNPCSystem.jsx (v6 de-monolith A1.5) so XPOrbSystem / LootSystem /
// CombatSystem + the NPCSystem orchestrator can each be extracted while still sharing one query set,
// one id counter, and one spawnLootDrop registration. Behavior unchanged.

// One monotonic id for ECS-spawned pickups (loot drops + XP orbs). They render with key={id}; without
// a stamped id React threw the duplicate/undefined unique-key warning. One counter keeps both unique.
let _spawnId = 0;
const DROP_POP = simStream('drop-pop');
export const nextSpawnId = () => _spawnId++;

/** `item` thrown out of what fell at `pos`; it is on its own from here (game/xpOrbStepper.ts stepLootDrop). */
export const spawnLootDrop = (item: ItemName, xp: number, pos: Triple | null) => {
  const angle = DROP_POP() * Math.PI * 2, out = 0.6 + DROP_POP() * 1.3;
  ecs.add({
    id: nextSpawnId(),
    isLootDrop: true,
    item,
    xp: xp || 0,
    position: pos ? new THREE.Vector3(pos[0], pos[1] + 0.5, pos[2]) : new THREE.Vector3(0, 15, 0),
    velocity: new THREE.Vector3(Math.cos(angle) * out, 4.6 + DROP_POP() * 1.8, Math.sin(angle) * out),
    spin: DROP_POP() * Math.PI * 2,
    age: 0,
  });
};
GameMethods.spawnLootDrop = spawnLootDrop;

// A miniplex query as a React list, re-read on every membership change (SimplifiedNPCSystem's models, Nametags' tags).
// miniplex 2.0.0 emits onEntityRemoved BEFORE it takes the entity out of query.entities (@miniplex/bucket remove), so
// the entity the event names is filtered out: a snapshot taken at the event kept it, and its model stayed drawn until
// the next spawn or removal. The first read in the effect catches an entity added between the render and the subscribe.
export const useEntities = <E extends object>(query: Query<E>): E[] => {
  const [entities, setEntities] = useState(() => [...query.entities]);
  useEffect(() => {
    const update = (gone?: E) => setEntities(query.entities.filter((e) => e !== gone));
    update();
    const unsubAdded = query.onEntityAdded.subscribe(() => update());
    const unsubRemoved = query.onEntityRemoved.subscribe(update);
    return () => {
      unsubAdded();
      unsubRemoved();
    };
  }, [query]);
  return entities;
};
