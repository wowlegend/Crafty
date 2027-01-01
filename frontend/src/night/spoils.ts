// spoils.ts — what a blood moon's monsters leave on the ground: coins that scatter and fly to the player, and a lord's
// weapon crate, which falls with its whole weight and waits to be broken open (crateBreak.ts). They live in the game's own pools: a coin is
// a wisp that pays the purse (drops/spill.ts), a crate a loot drop with its own fall and its own welcome
// (systems/LootSystem.jsx reads `step`, `landed` and `taken` off it).
import type { Rarity } from '../game/weapons.ts';
import * as THREE from 'three';
import type { CrateMade, DropStep, LootDrop } from '../ecs/entity.ts';
import type { Flat, Point, Triple } from '../types/place.ts';
import { feetUnderEye } from '../combat/blowPath.ts';
import { cratesQuery, ecs } from '../ecs/world.ts';
import { GameMethods } from '../GameMethods.ts';
import { earthAt } from '../fight/earth.ts';
import { CRATE } from '../game/crates.ts';
import { simStream } from '../game/simRandom.js';
import { PICKUP_LIFETIME_S, PICKUP_CULL_RANGE } from '../game/xpOrbStepper.js';
import { nextSpawnId } from '../systems/_npcShared.js';
import { spillPurse } from '../drops/spill.ts';
import { hunted, layCrates, rolls, stepBroken, tellCrate } from './crateBreak.ts';
import { EAGER, ROOM_M, STANDS_M, stepHops } from './crateHops.ts';
import { players } from '../net/players.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { thunders } from '../render/skyWeather.ts';
import { isBiter, stepBites } from './crateBites.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';

const DROP_POP = simStream('drop-pop');

/** The most coins one monster's purse breaks into, by tier: enough to be a burst, few enough to be nothing to draw. */
const COINS_A_SPILL: Record<string, number> = { low: 5, med: 8, high: 10 };
/** Spill a blood monster's `amount` coins at `pos` ([x, y, z]). */
export const spillCoins = (amount: number, pos: Triple) => spillPurse(amount, COINS_A_SPILL[useGameStore.getState().qualityTier] ?? 8, pos);

const EMBER = '#FF7A2B'; // the crate's own light, on its dust as it lands and its pop as it is taken
const FELT_M = 14;
/** Whoever is this near one, metres, is about to break it open, and it stays for them. */
const NEAR_M = 12;
/** Ground this much higher than the crate is a wall: it drops down the near side of it. */
const WALL_M = 0.8;
/** With no ground known under it, it is taken to have landed after this. */
const AIR_S = 4;
const BANKED = Object.freeze({ collected: true, expired: true });

/** What fell in a wall of the village is laid beside it: nobody walks over what lies in a house. */
function outOfTheHouse(p: Point, floor: (x: number, z: number) => number | null, walled: (x: number, z: number) => boolean) {
  for (let r = 1; r <= 7; r += 0.5) for (let i = 0; i < 16; i++) {
    const x = p.x + Math.cos(i * Math.PI / 8) * r, z = p.z + Math.sin(i * Math.PI / 8) * r, y = floor(x, z);
    if (y !== null && Math.abs(y - p.y) < 3 && !walled(x, z)) { p.x = x; p.y = y; p.z = z; return; }
  }
}

const near = (a: Point, x: number, z: number, y: number, within: number) => Math.abs(a.y - y) < 1.5 && Math.hypot(a.x - x, a.z - z) < within;
/** Whether a chest other than `crate`, a friend's too, lies at (x, y, z) or is on its way there. */
const chestAt = (crate: LootDrop, x: number, z: number, y: number) => cratesQuery.entities.some((c) => c !== crate && near(c.hop?.to ?? c.position, x, z, y, ROOM_M));
const _feet = { x: 0, y: 0, z: 0 }, _stands = { x: 0, y: 0, z: 0 };
const playerAt = (x: number, z: number, y: number) => players().some((p) => { _stands.x = p.x; _stands.y = feetUnderEye(p.y); _stands.z = p.z; return p.alive && near(_stands, x, z, y, STANDS_M); });

/**
 * One step of a crate, its position its foot: out, down, landed once (`landed: true` in that step's answer, `landedAt` its
 * age then), then waiting. Left far behind or too long it is banked like any pickup, so none is ever lost.
 */
const stepCrate: DropStep = (crate, delta, ctx) => {
  const p = crate.position, v = crate.velocity;
  const floor = (x: number, z: number) => { const y = ctx.groundYAt(x, z, p.y + 0.3); return y !== null && Number.isFinite(y) ? y : null; };
  const walled = (x: number, z: number) => !!ctx.wallAt?.(x, z, p.y + 1);
  crate.age += delta;
  if (crate.age < 0) return { collected: false };
  if (crate.landedAt === undefined) {
    v.y -= 14 * delta;
    let x = p.x + v.x * delta, z = p.z + v.z * delta, gy = floor(x, z);
    if (gy !== null && gy > p.y + WALL_M || walled(x, z) && !walled(p.x, p.z)) { v.x = 0; v.z = 0; x = p.x; z = p.z; gy = floor(x, z); }
    p.x = x; p.z = z; p.y += v.y * delta;
    if (gy === null ? crate.age <= AIR_S : v.y >= 0 || p.y > gy) return { collected: false };
    if (gy !== null) p.y = gy;
    if (walled(p.x, p.z)) outOfTheHouse(p, floor, walled);
    crate.landedAt = crate.age;
    return { collected: false, landed: true };
  }
  const broken = stepBroken(crate);
  if (broken) return broken;
  const pp = ctx.playerPos;
  if (crate.bites) stepBites(crate, delta, pp, (x, z) => { const y = floor(x, z); return y !== null && Math.abs(y - p.y) < 0.7 && !walled(x, z); });
  else if (!crate.strike) {
    _feet.x = pp.x; _feet.y = feetUnderEye(pp.y); _feet.z = pp.z;
    const did = stepHops(crate, delta, _feet, before(pp), { chest: (x, z, y) => chestAt(crate, x, z, y), stood: playerAt, floor: (x, z, y) => { const g = ctx.groundYAt(x, z, y); return g !== null && Number.isFinite(g) ? g : null; }, walled: (x, z, y) => !!ctx.wallAt?.(x, z, y) }, () => Math.abs(pp.y - 1 - p.y) < EAGER.downM && !hunted());
    if (did === 'lands') useGameStore.getState().playSpatialSound?.('crateThud', [p.x, p.y, p.z], 1.7, 16);
    if (did) return { collected: false };
  }
  const away = Math.hypot(pp.x - p.x, pp.z - p.z);
  if (away > NEAR_M && (crate.age >= PICKUP_LIFETIME_S || away > PICKUP_CULL_RANGE)) return BANKED;
  if (walled(p.x, p.z)) outOfTheHouse(p, floor, walled); // the village's houses come a few seconds into a visit
  const gy = floor(p.x, p.z);
  if (gy !== null) p.y = gy;
  return { collected: false };
};

/** A step and a half before the player's eyes. */
function before(p: Flat): Flat {
  const e = useGameStore.getState().gameCamera?.matrixWorld?.elements, l = e ? Math.hypot(e[8], e[10]) || 1 : 1;
  return e ? { x: p.x - (e[8] / l) * 2, z: p.z - (e[10] / l) * 2 } : p;
}

/** It comes down: heard and seen where it lands, and felt underfoot by whoever stands near. */
function landed({ position: p }: LootDrop, playerPos: Flat) {
  const s = useGameStore.getState();
  s.playSpatialSound?.('crateThud', [p.x, p.y, p.z], 1, 40, false);
  GameMethods.scatter?.dust(p.x, p.y, p.z, earthAt(p.x, p.y, p.z).dust, 1.05, 13);
  s.triggerGPUSparks?.({ x: p.x, y: p.y + 0.3, z: p.z }, EMBER, 34, 'fireball');
  if (Math.hypot(playerPos.x - p.x, playerPos.z - p.z) < FELT_M) s.triggerCameraShake?.(0.7);
}

/** Left behind, it goes in the bag; and one whose blows had begun holds nothing any more, but what was in it is told. */
function taken(crate: LootDrop) {
  // One out of the dark is no crate like those in the bag: it is opened for them.
  if (crate.strike || ((crate.least || crate.plus) && rolls(crate))) { tellCrate(crate); return; }
  const s = useGameStore.getState();
  s.addToInventory(CRATE, 1);
  useGameStore.setState({ cratesOut: Math.max(0, s.cratesOut - 1) });
  s.addNotification?.('notice.blood.crate', 'reward', { each: true });
}

/** What a crate that turns up there is made like: the sea's by the sea, the storm's under one. Whose lord left it says so itself. */
const madeAt = ([, y]: Triple): CrateMade => (Math.abs(y - SEA_LEVEL) < BY_SEA_M ? 'sea' : thunders() ? 'storm' : isBiter(Math.random()) ? 'bite' : 'oak');
/** The shore lies this near the water's height, metres. */
const BY_SEA_M = 2.5;

/** Drop a weapon crate out of what fell at `pos` ([x, y, z]), thrown along `away` (the blow's own way) so it lands in front of
 *  whoever struck it, `wait` seconds from now. It is the player's from now on, wherever it lies (store cratesOut). */
export function dropCrate(pos: Triple, away: Flat | null = null, wait = 0, made: CrateMade = madeAt(pos), { least, plus }: { least?: Rarity; plus?: number } = {}) {
  const heading = away && (away.x || away.z) ? Math.atan2(away.x, away.z) + (least && !plus ? 0 : DROP_POP() - 0.5) : DROP_POP() * Math.PI * 2;
  ecs.add({
    id: nextSpawnId(), isLootDrop: true, crate: true, made, least, plus, item: CRATE, xp: 0, step: stepCrate, landed, taken,
    position: new THREE.Vector3(pos[0], pos[1] + 0.6, pos[2]),
    velocity: new THREE.Vector3(Math.sin(heading) * 1.7, 6.6, Math.cos(heading) * 1.7),
    spin: heading, age: -wait,
  });
  useGameStore.setState((s) => ({ cratesOut: s.cratesOut + 1 }));
}
/** The bag's own come down before the player, their locks to them, to be broken open, and stay where they were laid: how many did (crateBreak.ts). Those that are sure to
 *  hold something come first, and look it. */
export const layOut = () => layCrates(({ x, y, z }, wait, away) => {
  const [sure, ...sureCrates] = useGameStore.getState().sureCrates;
  ecs.add({
    id: nextSpawnId(), isLootDrop: true, crate: true, made: sure ? 'lord' : isBiter(Math.random()) ? 'bite' : 'oak', ...sure, item: CRATE, xp: 0, step: stepCrate, landed, taken,
    position: new THREE.Vector3(x, y + 1.5, z), velocity: new THREE.Vector3(0, -1, 0), spin: away + DROP_POP() * 0.5 - 0.25, age: -wait, hoppedAt: Infinity,
  });
  useGameStore.setState((s) => ({ cratesOut: s.cratesOut + 1, sureCrates }));
});
