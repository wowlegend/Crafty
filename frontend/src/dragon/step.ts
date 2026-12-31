// step.ts: one step of the Shadow Dragon with nothing drawn: its body flown, its record kept, its machine asked what it does next, and
// what the leader's dragon does to the world. The component (dragon/Dragon.tsx) steps it each frame and draws what came of it; while the
// leader's page is out of sight with friends in the fight, no frame is drawn and it is stepped all the same (net/heartbeat.ts).
import * as THREE from 'three';
import { BODY_OVER_FEET_M, SWING_APEX_OVER_BODY_M } from '../combat/swingOrigin.ts';
import { mobsQuery } from '../ecs/world.ts';
import { GameMethods } from '../GameMethods.ts';
import { followDragon } from '../net/dragonFeed.ts';
import { leadsWorld, net } from '../net/role.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import type { Point, Triple } from '../types/place.ts';
import { blightHeartSite } from '../world/blightHeart.ts';
import { destroyVoxelsInRadius } from './smash.ts';
import { surfaceBlockAt } from '../world/climate.ts';
import { bossCombat, den, DRAGON_GROWN, dragonPrey, FIGHT_M } from '../game/bossCombat.ts';
import { flyDragon, LANDED_Y, type Flier } from './flight.ts';
import { CRASH_MS, DRAGON_MOVES, dragonCtx, stepDragon, windUp, windupMsFor, type DragonCtx, type DragonEvent, type DragonMove } from '../game/dragonMoves.ts';
import { STAGGER_MS } from '../game/perfectDodge.ts';
import { simStream } from '../game/simRandom.ts';

const SMASH = simStream('boss-smash');
/** How far above its ground it counts as airborne: zones and allies then cannot reach it (game/bossCombat.js bossTargets). */
const AIRBORNE_GAP_M = 4;
/** What a charge is stunned by: ground this much higher, this far ahead of it; and the lair's monolith, which is no ground. */
const WALL_UP_M = 2.4, WALL_AHEAD_M = 5, MONOLITH_M = 7;
// Where its three melee hit points sit on the model: the head ahead of the chest, the hips behind.
const HEAD_AHEAD_M = 2.6 * DRAGON_GROWN, HEAD_UP_M = 1.4 * DRAGON_GROWN, HIPS_BEHIND_M = 2 * DRAGON_GROWN;
/** The eye stands this far over the player's feet (the Player rig's eye height). */
const PLAYER_EYE_M = 1.62;
/** It calls no more skeletons while this many stand in its lair. */
const CALLED_MAX = 6;

const isMove = (m: string): m is DragonMove => Object.hasOwn(DRAGON_MOVES, m);
const finite = (y: number | null | undefined): y is number => Number.isFinite(y);
const called = () => {
  let n = 0;
  for (const e of mobsQuery.entities) if (e.type === 'skeleton' && e.health > 0 && Math.hypot(e.position.x - den.x, e.position.z - den.z) <= FIGHT_M) n++;
  return n;
};
const smash = (x: number, y: number, z: number, r: number, n: number) => destroyVoxelsInRadius(new THREE.Vector3(x, y, z), r, n);

/** How long after a charge has let go the word may come that it ended against something, ms. */
const CHARGED_MS = DRAGON_MOVES.charge.strikeMs + 400;
/** What a page that follows sees for itself, as the machine tells it to the leader alone: that it fell out of the sky, has met the ground, or ran into what
 *  it charged at. Its `vy` says no more there than that it is falling. */
function comesDown(at: Flier, ground: number, now: number, reeled: boolean, charged: boolean): DragonEvent | null {
  const rec = bossCombat, left = rec.staggerUntil - now, down = rec.knockdownUntil > now;
  if (at.vy) {
    const met = at.y - ground < LANDED_Y + 0.4;
    if (met) out.met = 'landed';
    if (met || !(left > 0 || down)) at.vy = 0;
  } else if (rec.airborne && (left > 0 || down)) { at.vy = -1; return { type: 'fall' }; } else if (charged && !reeled && !down && left > STAGGER_MS && left <= CRASH_MS) return { type: 'crash', move: 'charge' };
  return null;
}

export interface DragonStep { tier: number; phase: number; speed: number; damage: number; /** The eye of the player at this page. */ eye: Point; /** Nobody at this page is there to be struck. */ away?: boolean }
/** What came of a step. `prey`: the feet of whom it hunts; `player`: this page's own. */
export interface DragonStepped { ground: number; met: 'landed' | null; events: DragonEvent[]; hunts: boolean; prey: Point; player: Point }

const _chest = { x: 0, y: 0, z: 0 };
/** Whether old stone (ruins, towers, arches) hides whoever stands at `feet` from its head, its chest and its hips alike, as it hides those from their
 *  blows (arms/armsWorld.ts reachesDragon). Fire comes out of its head alone. It walks through such stones, so they shelter nobody for long. */
function behindStone({ hitPoints, strike }: typeof bossCombat, feet: Point) {
  const met = GameMethods.wallBetween;
  if (!met) return false;
  _chest.x = feet.x; _chest.y = feet.y + BODY_OVER_FEET_M + SWING_APEX_OVER_BODY_M; _chest.z = feet.z;
  for (const p of hitPoints) {
    if (met(_chest, p) === null) return false;
    if (strike === 'breath') break;
  }
  return true;
}

const cin: Parameters<typeof dragonCtx>[0] = { bossTier: 0, shrinesLit: 0, phase: 0, player: { x: 0, y: 0, z: 0 }, playerAlive: true, invincible: false, groundY: 0, damage: 0, prey: null, follows: false, sheltered: false };
const ctxOut: Partial<DragonCtx> = {}, prey = { x: 0, y: 0, z: 0 };
const out: DragonStepped = { ground: 0, met: null, events: [], hunts: false, prey, player: cin.player };

/** Move `at` on by `delta` world seconds. */
export function dragonStep(at: Flier, { tier, phase, speed, damage, eye, away = false }: DragonStep, now: number, delta: number): DragonStepped {
  const rec = bossCombat, lead = leadsWorld(), s = useGameStore.getState();
  // It flies at whoever stands nearest, and every browser judges what lands against its own player. With nobody left to
  // fight it turns for its lair, and the encounter ends soon after (dragon/encounter.ts).
  const near = dragonPrey(at.x, at.z), of = !near ? den : near.self ? eye : near;
  prey.x = of.x; prey.y = of.y - PLAYER_EYE_M; prey.z = of.z;
  // Over ground that is not loaded here, it keeps to the land's own height.
  let ground = 16;
  if (s.getMobGroundLevel) { const g = s.getMobGroundLevel(at.x, at.z); ground = finite(g) ? g : surfaceBlockAt(at.x, at.z).surfaceY + 1; }

  let begun: ReturnType<typeof followDragon> | null = null;
  const reeled = rec.staggerUntil > now, charged = rec.move === 'charge' || rec.released === 'charge' && now - rec.releasedAt < CHARGED_MS;
  out.met = null;
  if (lead) out.met = flyDragon(rec, at, { prey, speed, groundY: ground, now, dt: delta }); else begun = followDragon(rec, at, now, delta);

  // The record, at the dragon's new place: its centre, whether it is out of a ground fighter's reach, and the three
  // points the melee cone looks for.
  const hx = Math.sin(at.yaw), hz = Math.cos(at.yaw), [head, chest, hips] = rec.hitPoints;
  rec.yaw = at.yaw;
  rec.position.x = at.x; rec.position.y = at.y; rec.position.z = at.z;
  rec.airborne = at.y - ground > AIRBORNE_GAP_M;
  head.x = at.x + hx * HEAD_AHEAD_M; head.y = at.y + HEAD_UP_M; head.z = at.z + hz * HEAD_AHEAD_M;
  chest.x = at.x; chest.y = at.y; chest.z = at.z;
  hips.x = at.x - hx * HIPS_BEHIND_M; hips.y = at.y; hips.z = at.z - hz * HIPS_BEHIND_M;

  // The move machine (game/dragonMoves.js): one move at a time, each with its tell.
  cin.bossTier = tier;
  cin.shrinesLit = s.litShrines?.length || 0;
  cin.phase = phase;
  cin.player.x = eye.x; cin.player.y = eye.y - PLAYER_EYE_M; cin.player.z = eye.z;
  cin.follows = !lead;
  cin.prey = near ? prey : null;
  cin.playerAlive = s.isAlive !== false && !away;
  cin.invincible = !!s.isPlayerInvincible?.();
  cin.groundY = ground;
  cin.damage = damage;
  cin.sheltered = !!(rec.move || rec.strike) && behindStone(rec, cin.player);
  cin.wall = false;
  if (rec.move === 'charge' || rec.strike === 'charge') {
    const wx = at.x + hx * WALL_AHEAD_M, wz = at.z + hz * WALL_AHEAD_M, lair = blightHeartSite();
    cin.wall = (s.getMobGroundLevel?.(wx, wz) ?? -Infinity) > ground + WALL_UP_M || Math.hypot(wx - lair.x, wz - lair.z) < MONOLITH_M;
  }
  const ctx = dragonCtx(cin, ctxOut);
  let events = stepDragon(rec, ctx, now);
  const fell = lead ? null : comesDown(at, ground, now, reeled, charged);
  if (begun?.length || fell) events = [...events];
  if (fell) events.push(fell);
  for (const b of begun ?? []) {
    if (!isMove(b.m)) continue;
    // The leader's dragon is on to its next move, so the one still winding up here lands now, not never.
    if (rec.move) events.push(...stepDragon(rec, ctx, Math.max(rec.windupUntil, rec.castUntil)));
    // A phase broke: it is up at once, however long it had yet to lie there (stepDragon does so where the leader has it).
    if (b.m === 'rage') rec.staggerUntil = rec.knockdownUntil = 0;
    const aim = { x: b.a[0], y: b.a[1], z: b.a[2] };
    events.push(windUp(b.m, rec, aim, now + b.w, now + b.w - windupMsFor(b.m, Math.hypot(aim.x - at.x, aim.z - at.z))));
    if ('placeAtStart' in DRAGON_MOVES[b.m]) events.push({ type: 'lava', at: aim });
  }
  out.ground = ground; out.events = events; out.hunts = !!near;
  if (lead) {
    for (const ev of events) wreaks(ev, at, now);
    if (out.met) smash(at.x, ground, at.z, 5, 10);
  }
  return out;
}

/** Where a lava zone lies: on the ground there, or at the feet of whom it hunts. */
export const lavaAt = (at: { x: number; z: number }): Triple => {
  const g = useGameStore.getState().getMobGroundLevel?.(at.x, at.z);
  return [at.x, finite(g) ? g : out.hunts ? prey.y : out.ground, at.z];
};

/** What the leader's dragon does to the world everyone is in, and the word friends' pages wind up by. */
function wreaks(ev: DragonEvent, at: Flier, now: number) {
  const rec = bossCombat;
  if (ev.type === 'windup') net.dragonMove?.(ev.move, [rec.aimX, rec.aimY, rec.aimZ], Math.round(ev.until - now));
  else if (ev.type === 'lava') smash(...lavaAt(ev.at), 5, Math.floor(SMASH() * 5) + 4);
  else if (ev.type === 'summon') { for (const p of ev.at) if (called() < CALLED_MAX) useGameStore.getState().spawnMob?.(p.x, p.z, 'skeleton'); }
  // A dive-bomb and a roar break the ground whether or not they caught anyone.
  else if (ev.type === 'strike' || ev.type === 'whiff') {
    if (ev.move === 'diveBomb') smash(rec.aimX, rec.aimY, rec.aimZ, DRAGON_MOVES.diveBomb.radius, Math.floor(SMASH() * 4) + 3);
    else if (ev.move === 'roar' || ev.move === 'rage') smash(at.x, at.y, at.z, 5, Math.floor(SMASH() * 5) + 4);
  }
}
