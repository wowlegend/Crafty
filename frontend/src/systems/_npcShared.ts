import { useState, useEffect } from 'react';
import * as THREE from 'three';
import type { Query } from 'miniplex';
import type { Triple } from '../types/place.ts';
import type { ItemName } from '../data/items.ts';
import { ecs } from '../ecs/world.ts';
import { GameMethods } from '../GameMethods';
import { simStream } from '../game/simRandom.ts';

// The drops' and the wisps' ids: React needs each to have its own.
let _spawnId = 0;
const DROP_POP = simStream('drop-pop');
export const nextSpawnId = () => _spawnId++;

/** `item` thrown out of what fell at `pos`, `wait` seconds from now; it is on its own from here (game/xpOrbStepper.ts stepLootDrop). */
export const spawnLootDrop = (item: ItemName, xp: number, pos: Triple | null, wait = 0) => {
  const angle = DROP_POP() * Math.PI * 2, out = 0.6 + DROP_POP() * 1.3;
  ecs.add({
    id: nextSpawnId(),
    isLootDrop: true,
    item,
    xp: xp || 0,
    position: pos ? new THREE.Vector3(pos[0], pos[1] + 0.5, pos[2]) : new THREE.Vector3(0, 15, 0),
    velocity: new THREE.Vector3(Math.cos(angle) * out, 4.6 + DROP_POP() * 1.8, Math.sin(angle) * out),
    spin: DROP_POP() * Math.PI * 2,
    age: -wait,
  });
};
GameMethods.spawnLootDrop = spawnLootDrop;

/** A miniplex query as a React list. miniplex says that an entity is gone before it takes it out of the query, so the one it
 *  names is left out here, or its model would stand until the next spawn. */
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
