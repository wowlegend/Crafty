import { useState, useEffect } from 'react';
import * as THREE from 'three';
import type { Query } from 'miniplex';
import type { Triple } from '../types/place.ts';
import type { ItemName } from '../data/items.ts';
import { ecs } from '../ecs/world.ts';
import { isCaptureMode } from '../devtest/captureMode';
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

export const spawnLootDrop = (item: ItemName, xp: number, pos: Triple | null) => {
  // Capture-determinism: in capture mode the LootSystem physics loop is frozen, so the
  // drop never moves -> a zero velocity keeps the drop pinned exactly at its spawn pos
  // (no reliance on Math.random in the capture path). Gameplay keeps the random pop arc.
  const capture = isCaptureMode();
  const angle = capture ? 0 : DROP_POP() * Math.PI * 2;
  const speed = capture ? 0 : 1.0 + DROP_POP() * 2.0;
  const vx = Math.cos(angle) * speed;
  const vy = capture ? 0 : 3 + DROP_POP() * 3; // vertical pop
  const vz = Math.sin(angle) * speed;

  const spawnPos = pos
    ? new THREE.Vector3(pos[0], pos[1] + 0.3, pos[2])
    : new THREE.Vector3(0, 15, 0);

  ecs.add({
    id: nextSpawnId(),
    isLootDrop: true,
    item,
    xp: xp || 0,
    position: spawnPos,
    // The DECLARED rest height, recorded at birth. Capture settles every drop back to this rather than
    // stopping its parabola wherever it had got to -- capture is entered after a boot of run-dependent
    // length, so a stopped arc is a run-dependent pose and the fixture frames varied with machine load.
    spawnY: spawnPos.y,
    velocity: new THREE.Vector3(vx, vy, vz),
    spawnTime: performance.now(),
    age: 0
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
