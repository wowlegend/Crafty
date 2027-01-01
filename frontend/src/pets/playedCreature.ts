// playedCreature.ts: one of the squad in the hands of somebody beside the player (input/secondHands.ts), on the same screen. It runs where they steer
// it, as the player's own lens sees the world, leaps, strikes and does what its kind can. Nothing hurts it and it is never lost: too far off, it is
// set down beside the player again. For a parent with a child, or two on one sofa. Friends far away see it as any creature of the squad.
import { blowLands, feetOf, feetUnderEye } from '../combat/blowPath.ts';
import { playerBlow } from '../combat/damage.ts';
import { byHand } from '../combat/damageSource.ts';
import type { Ally, EntityId } from '../ecs/entity.ts';
import { alliesQuery, mobsQuery } from '../ecs/world.ts';
import { APART_M, besidePlayer } from '../game/beside.ts';
import { ON_THE_GROUND, bossTargets } from '../game/bossCombat.ts';
import { isCreature } from '../game/creatures.ts';
import { groundForMover } from '../game/mobFloor.ts';
import { bodySizeOf } from '../game/mobSlide.ts';
import { poiseOf } from '../game/poise.ts';
import { natureOf, type Target } from '../game/squadAI.ts';
import { worldNow } from '../game/worldClock.ts';
import { GameMethods } from '../GameMethods.ts';
import { t as say, type Line } from '../i18n/i18n.ts';
import { padName } from '../input/pad.ts';
import { rumbleSecond, secondHands, secondKeys, type Deed } from '../input/secondHands.ts';
import { me } from '../net/players.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { leftAlone } from '../world/leftAlone.ts';
import { surfaceBlockAt } from '../world/climate.ts';

/** It keeps up with a hero at a run, and the quick ones pass them. */
const PACE_MPS = 6.4, GAINS = 46;
const LEAP_MPS = 7.4, FALL = 21, STEP_UP = 0.7;
/** So far off it is held back, and so far off fetched, metres. */
const HOLDS_M = 17, FETCHED_M = 26, APART_S = 1.2;
const REACH_M = 2.5, LUNGE_MPS = 11, LUNGE_S = 0.14;
/** Three blows that follow each other are one: the third is the heavy one. */
const CHAIN_S = 1.1, REELS_MS = 600;
/** What hands do beside what a creature does by itself: they choose, and they miss. */
const BY_HAND = 1.25;

const S = useGameStore.getState;
interface Played { a: Ally | null; vx: number; vz: number; vy: number; air: boolean; ready: number; nth: number; struck: number; lunge: number; /** For how long the player has been on another floor, seconds. */ apart: number }
const now: Played = { a: null, vx: 0, vz: 0, vy: 0, air: false, ready: 0, nth: 0, struck: -Infinity, lunge: 0, apart: 0 };
const mine = () => alliesQuery.entities.filter((a) => !a.riseFor && a.health > 0 && !a.carries); // the one under the player has its rider
GameMethods.playable = () => mine().length > 0;

const cry = (a: Ally, pitch: number) => S().playSpatialSound?.('littleChirp', [a.position.x, a.position.y + 0.3, a.position.z], pitch / Math.min(2, Math.max(0.6, bodySizeOf(a)[1])), 26);
function take(a: Ally | null) {
  if (now.a) now.a.played = false;
  Object.assign(now, { a, vx: 0, vz: 0, vy: 0, air: false, nth: 0, lunge: 0, apart: 0 });
  if (!a) return;
  a.played = true;
  hops(a, 0.35);
  cry(a, 1);
}
const hops = (a: Ally, h: number) => { a.toss = { at: worldNow(), h, ms: 380 }; };

/** The foe a blow from here would find: before it first, and then whatever stands close. */
function foeOf(a: Ally, fx: number, fz: number): Target | null {
  let best: Target | null = null, least = Infinity;
  for (const f of bossTargets(mobsQuery.entities, undefined, ON_THE_GROUND)) {
    if (f.health <= 0 || f.passive || leftAlone(f)) continue;
    const dx = f.position.x - a.position.x, dz = f.position.z - a.position.z, d = Math.hypot(dx, dz), reach = REACH_M + bodySizeOf(a)[0] / 2 + (('bodyRadius' in f && f.bodyRadius) || 0.4);
    if (d > reach || Math.abs(f.position.y - a.position.y) > 3) continue;
    const off = d + (1 - (dx * fx + dz * fz) / (d || 1)) * 1.6;
    if (off < least && blowLands(S().getMobFloor, a.position, feetOf(a), f.position, feetOf(f))) { least = off; best = f; }
  }
  return best;
}

const DOES: Readonly<Record<Deed, (a: Ally, t: number) => void>> = {
  leap(a) { if (!now.air) { now.vy = LEAP_MPS; now.air = true; cry(a, 1.3); } },
  strike(a, t) {
    if (t < now.ready) return;
    const { blow, every } = natureOf(a), rest = Math.max(0.36, every * 0.34), fx = Math.sin(a.rotation), fz = Math.cos(a.rotation), foe = foeOf(a, fx, fz);
    now.nth = t - now.struck < CHAIN_S ? (now.nth + 1) % 3 : 0;
    now.struck = t; now.ready = t + rest * (now.nth === 2 ? 1.6 : 1); now.lunge = LUNGE_S;
    a.lastAttackTime = worldNow();
    a.swung = true;
    if (!foe) return;
    a.rotation = Math.atan2(foe.position.x - a.position.x, foe.position.z - a.position.z);
    const heavy = now.nth === 2, hurt = Math.max(1, Math.round(playerBlow(S()) * blow * (rest / every) * BY_HAND * (heavy ? 2.2 : 1)));
    strikes(foe.id, hurt, heavy);
  },
  power(a) { if (isCreature(a.type)) a.wantsSkill = true; else DOES.strike(a, worldNow() / 1000); },
  call(a) { hops(a, 0.5); a.happyUntil = worldNow() + 1500; cry(a, 0.95 + 0.3 * Math.random()); },
  next() { const all = mine(), i = all.indexOf(now.a!); if (all.length > 1) take(all[(i + 1) % all.length]!); },
};
function strikes(id: EntityId, hurt: number, heavy: boolean) {
  byHand.on = true;
  const landed = GameMethods.damageMob?.(id, hurt, 'physical', 'ally');
  byHand.on = false;
  if (!landed) return;
  rumbleSecond(heavy ? 0.8 : 0.3, heavy ? 0.6 : 0.4, heavy ? 160 : 80);
  const foe = mobsQuery.entities.find((m) => m.id === id);
  if (!foe) return;
  foe.isAggro = true;
  if (heavy && foe.health > 0 && poiseOf(foe) < 110) { foe.staggerUntil = Math.max(foe.staggerUntil ?? 0, worldNow() + REELS_MS); foe.windupUntil = 0; }
}

/** Where it stands if it goes there from `feet`: null for a wall, for water, and for land that is not here yet. */
function floorAt(x: number, z: number, feet: number, swims: boolean): number | null {
  const s = S(), y = groundForMover(s.getMobFloor, s.getMobGroundLevel, x, z, feet + 0.05, false);
  return y === null || !Number.isFinite(y) || y - feet > STEP_UP || !swims && surfaceBlockAt(x, z).isWater && y - feet < 1 && y < surfaceBlockAt(x, z).surfaceY ? null : y;
}

/** One frame of it, `dt` world seconds on. */
export function stepPlayed(dt: number): void {
  const hands = secondHands(), s = S();
  if (now.a && (!hands || !alliesQuery.has(now.a) || now.a.health <= 0 || now.a.carries)) take(null);
  if (!hands || !dt) return;
  if (!now.a) {
    const all = mine(), p = me();
    if (!all.length) { hands.deeds.clear(); return; }
    take(all.reduce((a, b) => (Math.hypot(a.position.x - p.x, a.position.z - p.z) <= Math.hypot(b.position.x - p.x, b.position.z - p.z) ? a : b)));
    s.addNotification?.(hands.on === 'pad' ? 'second.pad' : 'second.keys', 'success', { vars: { name: now.a!.givenName ?? say(`mob.${now.a!.type}.one` as Line), ...secondKeys(), ...(hands.maker && { strike: padName(hands.maker, 'west'), power: padName(hands.maker, 'east'), leap: padName(hands.maker, 'south') }) } });
    hands.deeds.clear();
  }
  const a = now.a!, t = worldNow() / 1000, m = s.gameCamera?.matrixWorld?.elements;
  for (const deed of hands.deeds) DOES[deed](a, t);
  hands.deeds.clear();
  if (now.a !== a || !m || s.isAlive === false) return;
  // The way they steer, as the screen shows it.
  const ahead = Math.hypot(m[8], m[10]) || 1, side = Math.hypot(m[0], m[2]) || 1;
  const x = (m[0] / side) * hands.x - (m[8] / ahead) * hands.y, z = (m[2] / side) * hands.x - (m[10] / ahead) * hands.y;
  const pace = Math.max(PACE_MPS, natureOf(a).pace * 1.35), k = Math.min(1, (GAINS * dt) / Math.max(0.01, Math.hypot(x * pace - now.vx, z * pace - now.vz)));
  now.vx += (x * pace - now.vx) * k; now.vz += (z * pace - now.vz) * k;
  let vx = now.vx, vz = now.vz;
  if (now.lunge > 0) { now.lunge -= dt; vx += Math.sin(a.rotation) * LUNGE_MPS; vz += Math.cos(a.rotation) * LUNGE_MPS; }
  else if (Math.hypot(x, z) > 0.1) { const want = Math.atan2(x, z), by = Math.atan2(Math.sin(want - a.rotation), Math.cos(want - a.rotation)); a.rotation += by * Math.min(1, dt * 14); }

  const p = me(), out = Math.hypot(a.position.x - p.x, a.position.z - p.z);
  // Another floor, and no hillside between them; nor is a leap of the hero's one.
  now.apart = Math.abs(a.position.y - 0.5 - feetUnderEye(p.y)) > APART_M + out * 0.8 ? now.apart + dt : 0;
  if (out > FETCHED_M || now.apart > APART_S) {
    const feet = { x: p.x, y: feetUnderEye(p.y), z: p.z }, at = besidePlayer(s.getMobFloor, feet, Math.atan2(a.position.x - p.x, a.position.z - p.z));
    if (at) { a.position.set(at.x, at.y + 0.5, at.z); a.snapSync = true; now.vy = 0; now.air = false; now.apart = 0; hops(a, 0.3); }
    if (at || out > FETCHED_M) return;
  }
  if (out > HOLDS_M) { // no further, though along the edge it goes on
    const ox = (a.position.x - p.x) / out, oz = (a.position.z - p.z) / out, off = Math.max(0, vx * ox + vz * oz);
    vx -= ox * off; vz -= oz * off;
  }
  const feet = a.position.y - 0.5, swims = surfaceBlockAt(a.position.x, a.position.z).isWater, half = Math.min(0.6, bodySizeOf(a)[0] / 2);
  const goes = (dx: number, dz: number) => {
    if (!dx && !dz || floorAt(a.position.x + dx + Math.sign(dx) * half, a.position.z + dz + Math.sign(dz) * half, feet, swims) === null || floorAt(a.position.x + dx, a.position.z + dz, feet, swims) === null) return;
    a.position.x += dx; a.position.z += dz;
  };
  goes(vx * dt, 0); goes(0, vz * dt);
  const floor = floorAt(a.position.x, a.position.z, feet, true);
  if (floor === null) return;
  if (now.air || floor < feet - 0.6) {
    now.air = true;
    now.vy -= FALL * dt;
    const y = feet + now.vy * dt;
    if (y <= floor && now.vy <= 0) { a.position.y = floor + 0.5; now.air = false; now.vy = 0; } else a.position.y = y + 0.5;
  } else a.position.y += (floor - feet) * (1 - Math.exp(-18 * dt));
  a.snapSync = true;
}
