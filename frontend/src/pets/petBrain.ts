// petBrain.ts — the storm pup in the running world: it follows its player, fights beside them, grows, and at its last
// stage carries them (ride.ts). One body for this browser's own player, a plain record moved every frame and never in the
// store or the squad, so nothing that ends a squad creature can end it. missions/missions.ts installs it.
import { GameMethods } from '../GameMethods.ts';
import { reshaped } from '../powers/form.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import type { GameState } from '../store/gameState.ts';
import type { Line } from '../i18n/i18n.ts';
import { mobsQuery } from '../ecs/world.ts';
import { bossTargets, ON_THE_GROUND } from '../game/bossCombat.js';
import { groundForMover } from '../game/mobFloor.ts';
import { APART_M, besidePlayer } from '../game/beside.ts';
import { blowLands, feetOf } from '../combat/blowPath.ts';
import { worldNow } from '../game/worldClock.ts';
import { leftAlone } from '../world/leftAlone.ts';
import { me } from '../net/players.ts';
import { cm, tellsWay } from '../net/ways.ts';
import { EYE_HEIGHT_M } from '../combat/swingOrigin.ts';
import { Vector3 } from 'three';
import { deckPet, stepAboard } from './petAboard.ts';
import { STAGES, stageOf, type Howler, type Stage } from './pup.ts';
import { dismount, mount, riding } from './ride.ts';
import { SETTLES_MS, TURNS_MS, comesDown, hangs, type Change } from '../game/growing.ts';
import { film } from '../missions/shot.ts';
import { blockingSurfaceUp } from '../input/inputLive.js';
import { fightLook } from '../fight/fightView.ts';
import { eyeOf } from '../render/playerEye.ts';
import { wrapAngle } from '../utils/maths.ts';

/** The part of the store the pup and its story use. A floor is a number only where Number.isFinite says so. */
export type PetGame = Pick<GameState, 'pup' | 'shipState' | 'missionShot' | 'missions' | 'isAlive' | 'beastFormActive' | 'gameCamera' | 'getMobFloor' | 'getMobGroundLevel'
  | 'siege' | 'playSpatialSound' | 'triggerGPUSparks' | 'addNotification' | 'setShowPupName'> & Partial<Pick<GameState, 'riftPowers' | 'missionHere' | 'fightSize'>>;
interface Feet { x: number; y: number; z: number; alive: boolean }
/** What a bite reads of a creature, or of the dragon while it is down. */
interface Foe {
  id: string | number;
  type: string;
  health: number;
  position: { x: number; y: number; z: number };
  bodyRadius?: number;
  passive?: boolean;
  isStatic?: boolean;
  dyingUntil?: number;
  crusted?: unknown;
  isAggro?: boolean;
}

const NEAR = 2.6, FAR = 5; // the ring it keeps round its player
const FIGHT_M = 15; // a foe this near the player is one it goes for
const LOST_M = 42;
const STUCK_MS = 2500;
const STOREY_M = 4; // beside its player and this far over or under them, it is on another floor
const PET_M = 3, UNDERFOOT_M = 1;
const SET_DOWN = [NEAR, 1.4]; // where it is set down by its player: in reach of their hand
const FEET = 0.9 + EYE_HEIGHT_M; // the eye over the feet of a player on foot

/** Its body: `next` the age it is about to be seen to reach, feet at (x, y, z), `yaw` its heading (0 looks down +z, as the models do), and the stamps its clips read. */
export const pet = { placed: false, x: 0, y: 0, z: 0, yaw: 0, mps: 0, stage: 1 as Stage, next: null as Stage | null, lastAttackTime: 0, happyUntil: 0, howlUntil: 0, pace: null as number | null, change: null as Change | null, toss: undefined as { at: number; h: number; ms: number } | undefined, follows: true, freeAt: 0, withAt: 0 };
/** Somewhere it is wanted, given afresh each frame, or null: a mission sets `at` (the giant's stuck claw), and it runs there and bites. */
export const petErrand: { at: (() => { x: number; y: number; z: number } | null) | null } = { at: null };
const GREW: Record<number, Line | undefined> = { 2: 'pup.grew.2', 3: 'pup.grew.3' };
/** What its film is called. */
const GROWN: Record<number, Line | undefined> = { 2: 'pup.grew.title.2', 3: 'pup.grew.title.3' };
let biteAt = 0, howlAt = 0, afloat = false;
const _deck = new Vector3();
/** It has earned its next age and waits for a quiet moment to be seen growing: since when, and when its body turns. */
let grows: { since: number; turns: number } | null = null;
const GROWS_MS = TURNS_MS, STORM = '#8FD8FF', QUIET_MS = 2200;

/** The player's feet. In the saddle too: only the eye goes up there. */
export function playerFeet(): Feet {
  const p = me();
  return { x: p.x, y: p.y - FEET, z: p.z, alive: p.alive };
}
const floorAt = (s: PetGame, x: number, z: number, feet: number): number => groundForMover(s.getMobFloor, s.getMobGroundLevel, x, z, feet, true) ?? NaN;

/** Stand it beside its player on the floor they stand on, `level`, and at their feet where there is no room. */
function placeBy(s: PetGame, p: Feet, level: number) {
  const feet = { x: p.x, y: level, z: p.z }, at = besidePlayer(s.getMobFloor, feet, pet.yaw + Math.PI, SET_DOWN) ?? feet;
  pet.x = at.x; pet.y = at.y; pet.z = at.z;
  pet.placed = true;
  pet.freeAt = pet.withAt = worldNow();
}

/** Whether its bite gets to this one: near it up and down, with no wall or floor between. */
const inBite = (s: PetGame, e: Foe) => Math.abs(e.position.y - 0.5 - pet.y) <= 2.5 + (e.bodyRadius || 0)
  && blowLands(s.getMobFloor, pet, pet.y, e.position, feetOf(e));

/** The foe nearest it, of those near its player, that a bite can hurt. */
function foe(p: Feet) {
  let best: Foe | null = null, bestD = Infinity;
  for (const e of bossTargets(mobsQuery.entities, undefined, ON_THE_GROUND) as readonly Foe[]) {
    if (!(e.health > 0) || e.passive || e.isStatic || e.dyingUntil || e.crusted || e.type === 'villager') continue;
    if (Math.hypot(e.position.x - p.x, e.position.z - p.z) > FIGHT_M || Math.abs(e.position.y - p.y) > 6) continue;
    const d = Math.hypot(e.position.x - pet.x, e.position.z - pet.z) - (e.bodyRadius || 0);
    if (Math.abs(e.position.y - pet.y) > APART_M + Math.max(0, d)) continue; // on another floor than the pup's
    if (d < bestD && !leftAlone(e)) { bestD = d; best = e; }
  }
  return best && { e: best, d: bestD };
}

const FLANK_M = 2.5;
let flank = -1; // the side a full-grown one runs at: 1 its player's right, where the picture looks over the shoulder
/** Where a full-grown one heels while its player is seen from behind: at their side, for behind them stands the picture's own eye. Null for no room. */
function beside(s: PetGame, p: Feet) {
  if (pet.stage < 3 || fightLook.out < 0.5 || !s.gameCamera) return null;
  const look = eyeOf(s.gameCamera).rotation.y, c = Math.cos(look), n = Math.sin(look);
  if (((pet.x - p.x) * c - (pet.z - p.z) * n) * flank < -1) flank = -flank;
  const x = p.x + c * flank * FLANK_M - n * 0.8, z = p.z - n * flank * FLANK_M - c * 0.8, y = floorAt(s, x, z, p.y);
  return Number.isFinite(y) && Math.abs(y - p.y) < 2 ? { x, z } : null;
}

/** Everything it does this frame, `dt` world seconds on. */
export function stepPet(dt: number) {
  const s: PetGame = useGameStore.getState();
  if (s.isAlive === false) dismount();
  if (!s.pup) { pet.placed = false; return; }
  const p = playerFeet(), now = worldNow(), can = STAGES[s.pup.stage];
  if (!grows) pet.stage = s.pup.stage;
  if (pet.change && now - pet.change.at > (pet.change.born ? SETTLES_MS : GROWS_MS * 2)) pet.change = null;
  if (riding() === 'pup') { pet.placed = false; return; } // the body under the player is the saddle's to draw
  // It sails with them. What it has earned it grows into ashore.
  if (stepAboard(pet.stage, dt, !!s.missionShot)) {
    const { hull, onShip } = GameMethods.ship!, at = onShip(deckPet, _deck);
    pet.x = at.x; pet.y = at.y; pet.z = at.z; pet.yaw = deckPet.yaw + hull().yaw; pet.mps = deckPet.mps;
    pet.placed = afloat = true;
    if (grows) grows.since = now;
    return;
  }
  if (afloat) { pet.placed = afloat = false; } // off her with them, onto their ground
  if (s.riftPowers && s.missionHere === 'lanterns' && pet.placed) { pet.mps = 0; return; } // it waits by the gate, as the others do (world/SquadAISystem.tsx)
  // The ground under a player who flies, hangs or falls is where it keeps up with them.
  const under = floorAt(s, p.x, p.z, p.y);
  if (!pet.placed && Number.isNaN(under)) return; // the land of a page that has just opened is still to come: it would stand in its player for good
  const level = Number.isFinite(under) ? under : pet.placed ? pet.y : p.y;
  const apart = Math.hypot(pet.x - p.x, pet.z - p.z), off = Math.abs(pet.y - level);
  if (apart > FAR + NEAR || off < STOREY_M) pet.withAt = now;
  if (!pet.placed || apart > LOST_M || off > 30 || now - pet.withAt > STUCK_MS) placeBy(s, p, level);
  if (!(dt > 0)) return;
  const errand = p.alive ? petErrand.at?.() ?? null : null;
  const f = !errand && p.alive && s.isAlive !== false ? foe(p) : null;
  if (grows) grow(s, grows, now, !!f || !p.alive);
  let tx = p.x, tz = p.z, stop = FAR, run = 1;
  if (f) {
    tx = f.e.position.x; tz = f.e.position.z; stop = can.reach * 0.8 + (f.e.bodyRadius || 0); run = 1.15;
    if (f.d < can.reach && now > biteAt && inBite(s, f.e)) {
      biteAt = now + can.everyMs;
      pet.lastAttackTime = now;
      GameMethods.damageMob?.(f.e.id, can.bite, 'physical', 'ally');
      if (Object.isExtensible(f.e) && 'isMob' in f.e) f.e.isAggro = true;
    }
    if (can.howlMs && now > howlAt && f.d < can.howlReach) howl(s, can, now);
  }
  else if (s.missionShot) { tx = pet.x; tz = pet.z; } // it holds still for a film
  else if (errand) {
    tx = errand.x; tz = errand.z; stop = can.reach; run = 1.2;
    if (Math.hypot(tx - pet.x, tz - pet.z) < can.reach * 1.6 && now > biteAt) { biteAt = now + can.everyMs; pet.lastAttackTime = now; }
  }
  const heel = f || errand || s.missionShot ? null : beside(s, p), near = heel ? 0.7 : NEAR;
  if (heel) { tx = heel.x; tz = heel.z; }
  const dx = tx - pet.x, dz = tz - pet.z, d = Math.hypot(dx, dz);
  let went = 0;
  const going = (heel ? apart > stop || apart < UNDERFOOT_M : d > stop) || (!f && pet.mps > 0.5 && d > near);
  if (going) {
    const pace = Math.min(can.speed * run, f || errand ? Infinity : 2 + (d - near) * 3.2);
    const step = Math.min(pace * dt, Math.max(0, d - (f || errand ? stop : near)));
    const x = pet.x + (dx / d) * step, z = pet.z + (dz / d) * step;
    const y = floorAt(s, x, z, pet.y);
    // It bounds up what a player would have to climb, and no higher: past that it waits, then takes the long way unseen.
    if (Number.isFinite(y) && y - pet.y < 2.4) {
      pet.x = x; pet.z = z; pet.y += (y - pet.y) * Math.min(1, dt * 14); went = step;
      pet.freeAt = now;
    } else if (now - pet.freeAt > STUCK_MS) placeBy(s, p, level);
  } else {
    pet.freeAt = now;
    const y = floorAt(s, pet.x, pet.z, pet.y);
    if (Number.isFinite(y)) pet.y += (y - pet.y) * Math.min(1, dt * 14);
  }
  if (f || going) {
    const turn = Math.atan2(dx, dz) - pet.yaw;
    pet.yaw += wrapAngle(turn) * Math.min(1, dt * 9);
  }
  pet.mps += (went / dt - pet.mps) * Math.min(1, dt * 12);
}

/** It grows once nothing is near and nothing else is on the screen: a film of it, and its new body in the middle of the lightning. */
function grow(s: PetGame, g: { since: number; turns: number }, now: number, busy: boolean) {
  if (!g.turns) {
    const quiet = !busy && !s.missionShot && !s.siege && !s.riftPowers && !blockingSurfaceUp(useGameStore.getState()); // nor between two waves, of a night or of the Rift, where three stones wait
    if (!quiet) { g.since = now; return; }
    if (now - g.since < QUIET_MS) return;
    g.turns = now + GROWS_MS;
    pet.change = { at: now, colour: STORM };
    pet.toss = hangs(now, pet.stage * 0.5);
    s.playSpatialSound?.('motifSoulbind', [pet.x, pet.y + 1, pet.z], 0.9, 40);
    const c = Math.cos(pet.yaw), n = Math.sin(pet.yaw), big = s.pup!.stage >= 3 ? 1.5 : 1;
    // Its own frame: +z the way it faces.
    const at = (x: number, y: number, z: number) => ({ x: pet.x + c * x + n * z, y: pet.y + y, z: pet.z - n * x + c * z });
    // Never from under a rise of the ground.
    const eye = (x: number, y: number, z: number) => { const e = at(x, y, z), land = floorAt(s, e.x, e.z, pet.y + 2); return { ...e, y: Number.isFinite(land) ? Math.max(e.y, land + 0.55) : e.y }; };
    film([
      { from: eye(2 * big, 0.9, 3 * big), to: eye(1.5 * big, 0.8, 2.5 * big), look: at(0, 0.6 * big, 0.2), ms: GROWS_MS, opens: big },
      { from: eye(-1.7 * big, 0.5, 3 * big), to: eye(-2.6 * big, 0.75, 3.7 * big), look: at(0, 0.8 * big, 0), ms: 3400, title: GROWN[s.pup!.stage], opens: big },
    ]);
    return;
  }
  if (now < g.turns) return;
  grows = pet.next = null;
  pet.stage = s.pup!.stage;
  pet.change = { at: now, colour: STORM, born: true };
  pet.toss = comesDown(now, pet.stage * 0.5);
  pet.happyUntil = now + 3500;
  if (pet.stage >= 3) { pet.howlUntil = now + 1500; s.playSpatialSound?.('stormHowl', [pet.x, pet.y + 1, pet.z], 1, 60); }
  s.playSpatialSound?.('pupGrew', [pet.x, pet.y + 1, pet.z], 1, 40);
  s.addNotification?.(GREW[pet.stage]!, 'reward', { vars: { name: s.pup!.name || { key: 'pup.unnamed' } } });
  for (let i = 0; i < 3; i++) s.triggerGPUSparks?.({ x: pet.x + Math.sin(i * 2.1) * 0.5, y: pet.y + 0.5 + i * 0.4, z: pet.z + Math.cos(i * 2.1) * 0.5 }, '#8FD8FF', 50, 'lightning');
}

/** The full-grown one's own trick: a howl that calls the lightning down on what is round it. */
function howl(s: PetGame, can: Howler, now: number) {
  howlAt = now + can.howlMs;
  pet.howlUntil = now + 900;
  s.playSpatialSound?.('stormHowl', [pet.x, pet.y + 1, pet.z], 1, 60);
  let hit = 0;
  for (const e of [...bossTargets(mobsQuery.entities, undefined, ON_THE_GROUND) as readonly Foe[]]) {
    if (hit >= can.howlMost) break;
    if (!(e.health > 0) || e.passive || e.isStatic || e.dyingUntil || e.crusted || e.type === 'villager') continue;
    if (Math.hypot(e.position.x - pet.x, e.position.z - pet.z) > can.howlReach || Math.abs(e.position.y - pet.y) > 2 * APART_M || leftAlone(e)) continue;
    hit++;
    s.triggerGPUSparks?.({ x: e.position.x, y: e.position.y + 1, z: e.position.z }, '#8FD8FF', 30, 'lightning');
    GameMethods.damageMob?.(e.id, can.howlHit, 'lightning', 'ally');
  }
}

/** A fight won beside it, or the story moved: it grows once it has earned that. */
export function growPet(won = false) {
  const s: PetGame = useGameStore.getState();
  if (!s.pup) return;
  const next = { ...s.pup, wins: s.pup.wins + (won ? 1 : 0) };
  next.stage = stageOf(next, s.missions);
  if (next.stage === s.pup.stage && next.wins === s.pup.wins) return;
  useGameStore.setState({ pup: next });
  if (next.stage === s.pup.stage) return;
  grows = { since: worldNow(), turns: 0 };
  pet.next = next.stage;
}

/** Whether the pup is in reach and what the player looks at: it is always near, and must not come between them and a villager. */
function petAtHand(s: PetGame) {
  if (!s.pup || !pet.placed || (s.fightSize ?? 0) > 0 || (deckPet.on && (s.shipState === 'wheel' || s.shipState === 'near'))) return false; // her wheel comes first
  const p = playerFeet(), dx = pet.x - p.x, dz = pet.z - p.z, d = Math.hypot(dx, dz);
  if (d > PET_M || Math.abs(pet.y - p.y) > 2.5) return false;
  const c = s.gameCamera;
  if (!c || d < UNDERFOOT_M) return true; // whoever stands in its fur need not look round for it
  const e = c.matrixWorld.elements;
  return (-e[8] * dx - e[10] * dz) / d / (Math.hypot(e[8], e[10]) || 1) >= 0.75;
}
const petCarries = (s: PetGame) => !!s.pup && s.pup.stage >= 3 && !!s.pup.name && !s.beastFormActive && !reshaped() && !deckPet.on; // her deck is no place to ride

/** The line for what touchPet would do from here, or null. */
export function petOffer(): Line | null {
  if (riding()) return 'act.dismount';
  const s: PetGame = useGameStore.getState();
  return petAtHand(s) ? (petCarries(s) ? 'act.climb' : 'act.pat') : null;
}

/** The talk verb by the pup: a pat, or up into the saddle once it is big enough. True when the press was its. */
export function touchPet() {
  const s: PetGame = useGameStore.getState();
  if (riding()) {
    const was = riding();
    dismount();
    if (was === 'pup') pet.placed = false;
    return true;
  }
  if (!s.pup || !petAtHand(s)) return false;
  s.playSpatialSound?.('pupYip', [pet.x, pet.y + 0.5, pet.z], 1.15 - s.pup.stage * 0.15, 20);
  if (petCarries(s)) {
    const c = s.gameCamera;
    mount('pup', c ? Math.atan2(c.matrixWorld.elements[8], c.matrixWorld.elements[10]) : 0);
    s.addNotification?.('pup.ride.down', 'info');
    return true;
  }
  if (!s.pup.name) s.setShowPupName(true);
  pet.happyUntil = worldNow() + 1600;
  s.triggerGPUSparks?.({ x: pet.x, y: pet.y + 0.6, z: pet.z }, '#FF9BC2', 24, 'arcane');
  return true;
}

// Friends see it too (FriendHounds.tsx): its age, where it is, and the stamps of its last bite, howl and pat, another number for each new one.
const stamp = (t: number) => Math.floor(t) % 1e8;
// Aboard, its place is told in the ship's own space, with a 1 at the end: each page has her a little elsewhere.
tellsWay('pup', () => {
  if (!pet.placed) return null;
  const { x, y, z, yaw } = deckPet.on ? deckPet : pet;
  return [pet.stage, cm(x), cm(y), cm(z), cm(Math.atan2(Math.sin(yaw), Math.cos(yaw))), stamp(pet.lastAttackTime), stamp(pet.howlUntil), stamp(pet.happyUntil), Number(deckPet.on)];
});

export function resetPet() {
  dismount();
  pet.placed = afloat = deckPet.on = false;
  biteAt = howlAt = 0;
  grows = pet.next = null;
}
