// spoils.ts — what a blood moon's monsters leave on the ground: coins that scatter and fly to the player, and a lord's
// weapon crate, which falls with its whole weight and waits to be walked over. They live in the game's own pools: a coin is
// an XP orb that pays the purse (systems/XPOrbSystem.jsx), a crate a loot drop with its own fall and its own welcome
// (systems/LootSystem.jsx reads `step`, `landed` and `taken` off it).
import * as THREE from 'three';
import type { Query } from 'miniplex';
import type { DropStep, LootDrop, XpOrb } from '../ecs/entity.ts';
import type { Flat, Triple } from '../types/place.ts';
import { ecs } from '../ecs/world.ts';
import { GameMethods } from '../GameMethods.ts';
import { CRATE } from '../game/crates.ts';
import { simStream } from '../game/simRandom.js';
import { PICKUP_LIFETIME_S, PICKUP_CULL_RANGE } from '../game/xpOrbStepper.js';
import { nextSpawnId } from '../systems/_npcShared.js';
import { useGameStore } from '../store/useGameStore.jsx';

const DROP_POP = simStream('drop-pop');
/** A coin on the ground: an orb that pays the purse. */
export type Coin = XpOrb & { coin: true; spin: number };
export const coinsQuery = ecs.with('isXPOrb', 'coin', 'position', 'amount') as unknown as Query<Coin>;

/** The most coins one monster's purse breaks into, by tier: enough to be a burst, few enough to be nothing to draw. */
const COINS_A_SPILL: Record<string, number> = { low: 5, med: 8, high: 10 };

/** Spill `amount` coins at `pos` ([x, y, z]). Each carries its share, so what lands in the purse is `amount` to the coin. */
export function spillCoins(amount: number, pos: Triple) {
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

const EMBER = '#FF7A2B'; // the crate's own light, on its dust as it lands and its pop as it is taken
const FELT_M = 14;
/** This near its foot, metres across the ground, a crate is the player's: it is walked up to, not pulled in. */
const REACH_M = 1.7;
/** It lies this long after landing before a hand can take it, so one that lands at the player's feet is seen to land. */
const REST_S = 0.45;
/** Ground this much higher than the crate is a wall: it drops down the near side of it. */
const WALL_M = 0.8;
/** With no ground known under it, it is taken to have landed after this. */
const AIR_S = 4;
const BANKED = Object.freeze({ collected: true, expired: true });

/**
 * One step of a crate, its position its foot: out, down, landed once (`landed: true` in that step's answer, `landedAt` its
 * age then), then waiting. Left far behind or too long it is banked like any pickup, so none is ever lost.
 */
const stepCrate: DropStep = (crate, delta, ctx) => {
  const p = crate.position, v = crate.velocity;
  const floor = (x: number, z: number) => { const y = ctx.groundYAt(x, z, p.y + 0.3); return y !== null && Number.isFinite(y) ? y : null; };
  crate.age += delta;
  if (crate.landedAt === undefined) {
    v.y -= 14 * delta;
    let x = p.x + v.x * delta, z = p.z + v.z * delta, gy = floor(x, z);
    if (gy !== null && gy > p.y + WALL_M) { v.x = 0; v.z = 0; x = p.x; z = p.z; gy = floor(x, z); }
    p.x = x; p.z = z; p.y += v.y * delta;
    if (gy === null ? crate.age <= AIR_S : v.y >= 0 || p.y > gy) return { collected: false };
    if (gy !== null) p.y = gy;
    crate.landedAt = crate.age;
    return { collected: false, landed: true };
  }
  const pp = ctx.playerPos;
  const away = Math.hypot(pp.x - p.x, pp.z - p.z), up = pp.y - p.y;
  if (away > REACH_M && (crate.age >= PICKUP_LIFETIME_S || away > PICKUP_CULL_RANGE)) return BANKED;
  const gy = floor(p.x, p.z);
  if (gy !== null) p.y = gy;
  return { collected: crate.age - crate.landedAt > REST_S && away <= REACH_M && up > -1.5 && up < 4 };
};

/** It comes down: heard and seen where it lands, and felt underfoot by whoever stands near. */
function landed({ position: p }: LootDrop, playerPos: Flat) {
  const s = useGameStore.getState();
  s.playSpatialSound?.('crateThud', [p.x, p.y, p.z], 1, 40, false);
  s.triggerGPUSparks?.(new THREE.Vector3(p.x, p.y + 0.15, p.z), EMBER, 26, 'physical');
  if (Math.hypot(playerPos.x - p.x, playerPos.z - p.z) < FELT_M) s.triggerCameraShake?.(0.7);
}

/** It goes in the bag, by the player's own hand or banked from where they left it. */
function taken({ position }: LootDrop, inHand: boolean) {
  const s = useGameStore.getState();
  s.addToInventory(CRATE, 1);
  useGameStore.setState({ cratesOut: Math.max(0, s.cratesOut - 1) });
  if (inHand) GameMethods.spawnLootPop?.(position, EMBER);
  s.addNotification?.('notice.blood.crate', 'reward', { each: true });
}

/** Drop a weapon crate out of what fell at `pos` ([x, y, z]), thrown along `away` (the blow's own way) so it lands in front of
 *  whoever struck it. It is the player's from now on, wherever it lies (store cratesOut). */
export function dropCrate(pos: Triple, away: Flat | null = null) {
  const heading = away && (away.x || away.z) ? Math.atan2(away.x, away.z) + (DROP_POP() - 0.5) : DROP_POP() * Math.PI * 2;
  ecs.add({
    id: nextSpawnId(), isLootDrop: true, crate: true, item: CRATE, xp: 0, step: stepCrate, landed, taken,
    position: new THREE.Vector3(pos[0], pos[1] + 0.6, pos[2]), spawnY: pos[1],
    velocity: new THREE.Vector3(Math.sin(heading) * 1.7, 6.6, Math.cos(heading) * 1.7),
    spin: heading, spawnTime: performance.now(), age: 0,
  });
  useGameStore.setState((s) => ({ cratesOut: s.cratesOut + 1 }));
}
