// homeCreatures.ts: the creatures the player has left at home, in the running world: the village fills with them, one asked comes along, and on a night of
// monsters they stand round the fire and strike what comes for it. What each does is homeLife.ts, who they are is the save's `home`. Drawn as the squad is
// (systems/SimplifiedNPCSystem.tsx). There only while the player is near, and only in the player's own world.
import { Vector3 } from 'three';
import { GameMethods } from '../GameMethods.ts';
import { playerBlow } from '../combat/damage.ts';
import type { Ally } from '../ecs/entity.ts';
import { ecs, mobsQuery, residentsQuery } from '../ecs/world.ts';
import { OUT_MOST, outside } from '../game/homeRoster.ts';
import { floorUnderPoint } from '../game/mobFloor.ts';
import { MOB_TYPES, mobEntity } from '../game/mobTypes.ts';
import { HYBRIDS, hybridAlly } from '../game/hybrids.ts';
import { natureOf } from '../game/squadAI.ts';
import { liesDown, restsAt } from '../game/wildLife.ts';
import { leaderNow, worldNow } from '../game/worldClock.ts';
import type { Line } from '../i18n/i18n.ts';
import { me, players } from '../net/players.ts';
import { leadsWorld } from '../net/role.ts';
import type { Ally as Member } from '../store/gameState.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { HUB_FIRE } from '../world/hubLayout.ts';
import { comesAlong, named, wentHome } from '../world/squadChoices.ts';
import { atHand } from './atHand.ts';
import { settle, stepResident, type Resident } from './homeLife.ts';

const NEAR_M = 62, GONE_M = 75, REACH_M = 2.8;
/** How near the fire a monster is what they stand there for, and what a blow of theirs is, of what it would be at the player's side. */
const FIRE_M = 9, GUARDS = 0.5;

let here = false, all: Resident[] = [], from: readonly Member[] | null = null, knewAll = false;
const bodies = new Map<string, Ally>();
/** The place in `home` of each one out. */
const placeOf = new Map<string, number>();

const known = (type: string) => type in HYBRIDS || !!MOB_TYPES[type];
const halfOf = (type: string) => ((HYBRIDS[type as keyof typeof HYBRIDS]?.bodySize ?? MOB_TYPES[type]?.bodySize)?.[0] ?? 0.8) / 2;

function gone() {
  for (const e of bodies.values()) ecs.remove(e);
  bodies.clear(); placeOf.clear();
  all = []; from = null;
}

export function bodyFor(r: Resident, name?: string, starlit = false): Ally {
  const at = new Vector3(r.x, 0, r.z), id = `home_${r.key}`, def = HYBRIDS[r.type as keyof typeof HYBRIDS];
  const e: Ally = def ? hybridAlly(def, id, at, r.yaw) : mobEntity(r.type, id, at, r.yaw);
  delete e.isMob; delete e.isAlly;
  e.isResident = true;
  e.baseType = r.type;
  e.givenName = name;
  if (starlit) e.starlit = true;
  return e;
}

/** Who is out, as the save has them now. */
function gather(home: readonly Member[]) {
  from = home;
  knewAll = home.every((m) => known(m.type));
  placeOf.clear();
  const n = new Map<string, number>(), list = outside(home, OUT_MOST).filter((i) => known(home[i].type)).sort((a, b) => a - b).map((i) => {
    const { type, starlit } = home[i], kind = starlit ? `${type}*` : type, k = n.get(kind) ?? 0;
    n.set(kind, k + 1);
    placeOf.set(`${kind}#${k}`, i);
    return { key: `${kind}#${k}`, type, half: halfOf(type), from: wentHome.type === type ? wentHome.at : null };
  });
  wentHome.at = null;
  all = settle(list, all);
  for (const [key, e] of bodies) if (!placeOf.has(key)) { ecs.remove(e); bodies.delete(key); } else e.givenName = home[placeOf.get(key)!]?.name;
}

/** Whether they are there, and whether one of them waits for the creatures' own chunk (creatures/creatureChunk.ts). */
export const homeHere = () => here;
export const homeWaits = () => here && useGameStore.getState().home.some((m) => !known(m.type));

const foes: { id: string | number; x: number; z: number }[] = [];
/** One frame of them, `dt` world seconds on. */
export function stepHome(dt: number): void {
  const s = useGameStore.getState(), p = me(), far = Math.hypot(p.x, p.z);
  const was = here;
  here = s.home.length > 0 && leadsWorld() && !s.atTitle && far < (here ? GONE_M : NEAR_M);
  if (!here) { if (was) gone(); return; }
  if (from !== s.home || (!knewAll && !homeWaits())) gather(s.home);
  const siege = !!s.siege && s.isDay === false, night = s.isDay === false;
  foes.length = 0;
  if (siege) for (const e of mobsQuery.entities) {
    if (e.passive || e.isNPC || e.health <= 0 || e.missionHidden || Math.hypot(e.position.x - HUB_FIRE.x, e.position.z - HUB_FIRE.z) > FIRE_M) continue;
    foes.push({ id: e.id, x: e.position.x, z: e.position.z });
  }
  const around = { t: leaderNow() / 1000, dt, siege, night, people: players(), foes, rests: (r: Resident) => liesDown(r.type, true) && restsAt(`home_${r.key}`, leaderNow() / 1000, night) };
  for (const r of all) {
    const foe = stepResident(r, around);
    let e = bodies.get(r.key);
    const floor = floorUnderPoint(s.getMobFloor, s.getMobGroundLevel, r.x, r.z, Number.isFinite(r.y) ? r.y + 0.6 : 80);
    if (floor === null || !Number.isFinite(floor)) continue;
    r.y = Number.isFinite(r.y) ? r.y + (floor - r.y) * (1 - Math.exp(-12 * dt)) : floor;
    if (!e) {
      const one = s.home[placeOf.get(r.key) ?? -1];
      e = bodyFor(r, one?.name, one?.starlit);
      e.position.y = r.y + 0.5;
      bodies.set(r.key, e);
      ecs.add(e);
    }
    e.position.set(r.x, r.y + 0.5, r.z);
    e.rotation = r.yaw;
    e.isAggro = siege; // on guard: its body stays on its feet (render/CharacterBody.tsx)
    if (foe) strike(r, e, foe.id);
  }
}

function strike(r: Resident, e: Ally, id: string | number) {
  const now = worldNow(), { blow, every } = natureOf(e);
  if (now - r.struckAt < every * 1000) return;
  r.struckAt = now;
  e.swung = true;
  // A lord and a captain are the player's to beat.
  const foe = mobsQuery.entities.find((m) => m.id === id);
  if (foe && !foe.elite && !foe.missionLord) GameMethods.damageMob?.(id, Math.max(1, Math.round(playerBlow(useGameStore.getState()) * blow * GUARDS)), 'physical', 'ally');
}

const nearest = (): Resident | null => {
  if (!here || useGameStore.getState().siege) return null;
  let best: Resident | null = null, by = Infinity;
  const p = me();
  for (const r of all) { const d = Math.hypot(p.x - r.x, p.z - r.z) - r.half; if (d < by && atHand(r, REACH_M + r.half)) { by = d; best = r; } }
  return best;
};
/** The line for what callFromHome would do from here, or null. */
export const homeOffer = (): Line | null => (nearest() ? 'act.along' : null);

/** The talk verb beside one of them: it comes along, and with no place free somebody stays for it. True when the press was its. */
export function callFromHome(): boolean {
  const r = nearest(), at = r ? placeOf.get(r.key) : undefined;
  if (!r || at === undefined) return false;
  // Two of a kind are told apart by their order alone, and the last of them is the one whose body goes: so that is the one that stands here.
  const kind = r.key.split('#')[0], last = all.filter((o) => o.key.split('#')[0] === kind).at(-1)!, place = { x: r.x, y: r.y, z: r.z };
  if (last !== r) {
    [r.x, r.y, r.z, r.spot, last.spot] = [last.x, last.y, last.z, last.spot, r.spot];
    r.way = []; r.goal = null;
    const body = bodies.get(r.key);
    if (body) body.snapSync = true;
  }
  const stays = comesAlong(useGameStore, at, { x: place.x, y: place.y + 0.5, z: place.z });
  if (stays === undefined) return false;
  const s = useGameStore.getState();
  s.addNotification?.(stays ? 'notice.squad.swap' : 'notice.squad.along', 'success', { vars: { name: named(r.type), ...(stays && { other: named(stays.type) }) }, each: true });
  return true;
}
/** Another world, or none. */
export const forgetHome = () => { here = false; gone(); };
/** @internal */
export const residents = () => all;
/** @internal The bodies, for a test. */
export const residentBodies = () => residentsQuery.entities;
