import { useState, useEffect } from 'react';
import * as THREE from 'three';
import { ecs } from '../ecs/world';
import { isCaptureMode } from '../devtest/captureMode';
import { GameMethods } from '../GameMethods';
import { simStream } from '../game/simRandom.js';
import { CRATE } from '../game/crates.js';
import { useGameStore } from '../store/useGameStore';

// Shared ECS pickup state for the NPC systems (XPOrb/Loot render + spawn) + the miniplex React hook.
// Hoisted VERBATIM from SimplifiedNPCSystem.jsx (v6 de-monolith A1.5) so XPOrbSystem / LootSystem /
// CombatSystem + the NPCSystem orchestrator can each be extracted while still sharing one query set,
// one id counter, and one spawnLootDrop registration. Behavior unchanged.

export const xpOrbsQuery = ecs.with('isXPOrb', 'position', 'amount');
export const lootDropsQuery = ecs.with('isLootDrop', 'position', 'item', 'xp');
/** The XP orbs that are coins: they fall, fly and are bounded as the orbs are, and pay `amount` in coins. */
export const coinsQuery = ecs.with('isXPOrb', 'coin', 'position', 'amount');

// One monotonic id for ECS-spawned pickups (loot drops + XP orbs). They render with key={id}; without
// a stamped id React threw the duplicate/undefined unique-key warning. One counter keeps both unique.
let _spawnId = 0;
const DROP_POP = simStream('drop-pop');
export const nextSpawnId = () => _spawnId++;

export const spawnLootDrop = (item, xp, pos) => {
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

/** The most coins one monster's purse breaks into, by tier: enough to be a burst, few enough to be nothing to draw. */
const COINS_A_SPILL = { low: 5, med: 8, high: 10 };

/** Spill `amount` coins at `pos` ([x, y, z]): a burst that scatters, bounces and flies to the player (systems/XPOrbSystem.jsx).
 *  Each carries its share, so what lands in the purse is `amount` to the coin. */
export function spillCoins(amount, pos) {
  const n = Math.min(COINS_A_SPILL[useGameStore.getState().qualityTier] ?? 8, Math.max(0, Math.floor(amount)));
  for (let i = 0; i < n; i++) {
    const a = ((i + DROP_POP()) / n) * Math.PI * 2, out = 1.6 + DROP_POP() * 2.4;
    ecs.add({
      id: nextSpawnId(), isXPOrb: true, coin: true,
      position: new THREE.Vector3(pos[0], pos[1] + 0.6, pos[2]),
      velocity: new THREE.Vector3(Math.cos(a) * out, 4.2 + DROP_POP() * 2.6, Math.sin(a) * out),
      amount: Math.floor(amount / n) + (i < amount % n ? 1 : 0),
      spin: DROP_POP() * Math.PI * 2, spawnTime: performance.now(), age: 0,
    });
  }
}

/** Drop a weapon crate out of what fell at `pos` ([x, y, z]), thrown along `away` ([x, y, z], the blow's own way) so it lands
 *  in front of whoever struck it. It is the player's from now on, wherever it lies (store cratesOut). */
export function dropCrate(pos, away = null) {
  const heading = away && (away.x || away.z) ? Math.atan2(away.x, away.z) + (DROP_POP() - 0.5) : DROP_POP() * Math.PI * 2;
  ecs.add({
    id: nextSpawnId(), isLootDrop: true, crate: true, item: CRATE, xp: 0,
    position: new THREE.Vector3(pos[0], pos[1] + 0.6, pos[2]), spawnY: pos[1],
    velocity: new THREE.Vector3(Math.sin(heading) * 1.7, 6.6, Math.cos(heading) * 1.7),
    spin: heading, spawnTime: performance.now(), age: 0,
  });
  useGameStore.setState((s) => ({ cratesOut: s.cratesOut + 1 }));
}

/** A crate from the ground into the bag. */
export const takeCrate = () => {
  useGameStore.setState((s) => ({ cratesOut: Math.max(0, s.cratesOut - 1) }));
  useGameStore.getState().addToInventory(CRATE, 1);
};

// A miniplex query as a React list, re-read on every membership change (SimplifiedNPCSystem's models, Nametags' tags).
// miniplex 2.0.0 emits onEntityRemoved BEFORE it takes the entity out of query.entities (@miniplex/bucket remove), so
// the entity the event names is filtered out: a snapshot taken at the event kept it, and its model stayed drawn until
// the next spawn or removal. The first read in the effect catches an entity added between the render and the subscribe.
export const useEntities = (query) => {
  const [entities, setEntities] = useState(() => [...query.entities]);
  useEffect(() => {
    const update = (gone) => setEntities(query.entities.filter((e) => e !== gone));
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
