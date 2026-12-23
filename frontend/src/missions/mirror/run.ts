// run.ts — the Mirror Shrine in the running game: it traces the light, turns the mirrors a blow or a hand falls on, wakes the
// doors whose eyes the light finds, and keeps the court's keeper. The story's record is the store's `missions.mirror`
// (missions/mirror/rules.ts moves it). Each browser traces the light its own player bends and asks for what it woke.
import type { Mob } from '../../ecs/entity.ts';
import type { GameState } from '../../store/gameState.ts';
import type { Point } from '../../types/place.ts';
import type { BuiltSite, Local, MissionDeps, MissionKit, Rematch } from '../types.ts';
import { FRESH, objective, sanitize, step, type MirrorEvent, type MirrorStory } from './rules.ts';
import {
  COURT, DOORS, KEEPER, LENS, MIRRORS, MIRROR_KEYS, OUT, PAST, POWER_CHEST, SHAFT, TREASURE, mirrorPlan,
  type Door, type DoorKey, type MirrorKey,
} from './plan.ts';
import { aimFrom, traceBeam, type Beam, type Hall, type Holder, type Solid } from './beam.ts';
import { AIR, UNTOUCHED, planCell } from '../blueprint.ts';
import { missionKit } from '../kit.ts';
import { strength } from '../rematch.ts';
import { MOB_TYPES } from '../../game/mobTypes.ts';
import { act as request, leadsWorld, onAct } from '../../net/role.js';
import { me, players } from '../../net/players.js';

export const REWARD = Object.freeze({ power: { xp: 140 }, keeper: { xp: 180 }, treasure: { xp: 350, coins: 200 } });
const DOOR_KEYS = Object.keys(DOORS) as DoorKey[];
/** Every door, and whether a record leaves it shut: shut, it stops the light. */
const SHUT: { door: Door; shut(r: MirrorStory): boolean }[] = [
  ...DOOR_KEYS.map((k) => ({ door: DOORS[k].door, shut: (r: MirrorStory) => !r[k] })),
  { door: PAST, shut: (r) => !r.keeper }, { door: OUT, shut: (r) => !r.done },
];
const inDoor = ({ at, across, width, height }: Door, x: number, h: number, z: number) => h >= 0 && h < height && (across === 'z'
  ? x === Math.floor(at.x) && Math.abs(z + 0.5 - at.z) < width / 2 + 0.1
  : z === Math.floor(at.z) && Math.abs(x + 0.5 - at.x) < width / 2 + 0.1);
const inCourt = (p: Local, by = 0) => p.x > COURT.x[0] - by && p.x < COURT.x[1] + by && p.z > COURT.z[0] - by && p.z < COURT.z[1] - 1 + by && p.h > -1 && p.h < 11;
/** The keeper of the court: how long the light must hold it before its dark tears, how long it then stays bare, and how
 *  much it can take. */
export const KEEP = Object.freeze({ tearMs: 450, bareMs: 4200, wakeMs: 1200, health: 300, perLevel: 22 });
/** Where the light falls in the court, by how much of the keeper is left: it moves as the keeper weakens. */
export const SPOTS = Object.freeze([SHAFT.at.x, -4.5, 5.5]);
const USE_M = 2.6;
const TURN_REST_MS = 260;
const REACH_M = 75;

type Game = Pick<GameState, 'missions' | 'missionHere'> & Partial<Pick<GameState, 'worldBlocks' | 'isAlive' | 'beastFormActive' | 'level' | 'addNotification' | 'playSpatialSound'>>;
export type MirrorRun = ReturnType<typeof makeMirror>;

export function makeMirror(deps: MissionDeps<Game>) {
  const { getState, now, mobs, remove } = deps;
  const id = 'mirror';
  const kit: MissionKit<MirrorStory, BuiltSite, MirrorEvent> = missionKit(id, { sanitize, step, fresh: FRESH }, deps, changedTo);
  const { record, ask, site, near, local, world } = kit;
  const turnedAt = Object.fromEntries(MIRROR_KEYS.map((k) => [k, -Infinity])) as Record<MirrorKey, number>;
  let beams: Beam[] = []; // as last traced here
  let keeperAt = 0;
  let hurt = Infinity; // the health a keeper that left its dark comes back with
  let litSince: number | null = null; // when this browser's light first fell on the keeper, without a break

  function changedTo(before: MirrorStory, after: MirrorStory) {
    const won = (f: keyof MirrorStory) => after[f] && !before[f];
    if (won('heard') && !after.seen) getState().addNotification?.('mission.mirror.heard', 'quest');
    if (won('seen')) kit.card('mission.mirror.card.seen');
    for (const k of MIRROR_KEYS) if (after.turns[k] !== before.turns[k]) { turnedAt[k] = now(); kit.sound('mirrorTurn', MIRRORS[k].at, 1, 24); }
    for (const d of DOOR_KEYS) if (won(d)) { kit.sound('eyeOpen', DOORS[d].eye, 1, 40); kit.sound('gateOpen', DOORS[d].door.at, 1.2, 40); }
    if (won('power')) { kit.pay(REWARD.power); kit.sound('missionWon', POWER_CHEST); kit.card('mission.mirror.card.power'); }
    if (won('court')) kit.card('mission.mirror.card.keeper');
    if (won('keeper')) { kit.pay(REWARD.keeper); kit.sound('gateOpen', PAST.at, 1, 60); kit.say('mission.mirror.said.keeper'); }
    if (won('done')) { kit.pay(REWARD.treasure); kit.sound('missionWon', TREASURE); kit.sound('gateOpen', OUT.at, 1, 40); kit.card('mission.mirror.card.done'); }
  }

  const solid = ((): Solid => {
    const plan = mirrorPlan();
    return (x, h, z) => {
      const c = planCell(plan, x, h, z);
      if (c !== AIR && c !== UNTOUCHED) return true;
      for (const d of SHUT) if (d.shut(record()) && inDoor(d.door, x, h, z)) return true;
      const w = world({ x: x + 0.5, h, z: z + 0.5 });
      return (getState().worldBlocks?.get(`${Math.floor(w.x)}_${w.y}_${Math.floor(w.z)}`) ?? 0) > 0;
    };
  })();

  const keeper = () => { for (const e of mobs()) if (e.mission === id && e.keeper && e.health > 0 && !e.dyingUntil) return e; return null; };
  const spotOf = (e: Mob | null) => (e ? Math.min(2, Math.floor((1 - e.health / e.maxHealth) * 3)) : 0);

  /** Trace the light this browser's player sees, and ask for what it wakes. `look` is the camera's direction. */
  let tracedFor: MirrorStory | null = null;
  const shine = (look: Point) => {
    const r = record();
    const p = kit.me();
    // From the hillside the light is a still picture: it is traced again only when a mirror or a door has moved.
    const inside = p.x > -15 && p.x < 21 && p.z > -40 && p.z < 20 && p.h > -3 && p.h < 14;
    if (!inside && tracedFor === r) return;
    tracedFor = r;
    const e = keeper();
    const body = e ? local(e.position.x, e.position.y, e.position.z) : null;
    const bodies = body ? [{ id: 'keeper', at: { x: body.x, h: body.h + 0.6, z: body.z }, r: 1.1 }] : [];
    let holder: Holder | null = null;
    if (r.power && getState().isAlive !== false && !getState().beastFormActive) {
      const at = { x: p.x, h: p.h - 0.35, z: p.z };
      holder = { at, look: aimFrom(at, p, kit.localDir(look), { bodies, solid }), r: 0.75 };
    }
    const hall: Hall = {
      mirrors: MIRROR_KEYS.map((k) => ({ id: k, at: MIRRORS[k].at, turn: r.turns[k] })),
      eyes: DOOR_KEYS.filter((d) => !r[d]).map((d) => ({ id: d, at: DOORS[d].eye })),
      bodies, holder, solid,
    };
    beams = [traceBeam(LENS, hall)];
    if (r.court) beams.push(traceBeam({ at: { ...SHAFT.at, x: SPOTS[spotOf(e)] }, dir: SHAFT.dir }, hall));
    let onKeeper = false;
    for (const b of beams) {
      for (const d of b.lit) ask('lit', d);
      if (b.thrown.has('keeper')) onKeeper = true;
    }
    if (!onKeeper) litSince = null;
    else if (litSince === null) litSince = now();
    else if (now() - litSince > KEEP.tearMs) { litSince = now(); request('missions.mirror.light'); }
  };

  onAct('missions.mirror.light', () => { const e = keeper(); if (e) tear(e); });
  /** Light on the keeper: its dark comes off, for a while. */
  function tear(e: Mob) {
    if (e.crusted) {
      e.crusted = false;
      e.staggerUntil = Math.max(e.staggerUntil || 0, now() + 1600);
      e.windupUntil = 0;
      getState().playSpatialSound?.('shadeTear', [e.position.x, e.position.y, e.position.z], 1, 40);
    }
    e.bareUntil = now() + KEEP.bareMs;
  }

  /** The mirror a hand or a blow at `p` (local, eye height) reaches, by key, or null. `dir` limits it to what is ahead. */
  const mirrorBy = (p: Local, reach: number, dir: Local | null = null) => {
    let best: MirrorKey | null = null, bestD = reach;
    for (const k of MIRROR_KEYS) {
      const m = MIRRORS[k].at;
      const dx = m.x - p.x, dz = m.z - p.z, d = Math.hypot(dx, dz);
      if (d >= bestD || Math.abs(m.h - p.h) > 2.5) continue;
      if (dir && (dx * dir.x + dz * dir.z) / (d || 1) < 0.6) continue;
      best = k; bestD = d;
    }
    return best;
  };
  const turn = (k: MirrorKey) => { if (now() - turnedAt[k] > TURN_REST_MS) ask('turn', k); return true; };

  /** The chest in reach, as the event that opens it. */
  const chestNear = (): 'power' | 'treasure' | null => {
    if (!near(me(), REACH_M)) return null;
    const p = kit.me(), r = record();
    const by = (c: Local) => Math.hypot(c.x - p.x, c.h + 0.6 - p.h, c.z - p.z) < 3.2;
    if (r.hand && !r.power && by(POWER_CHEST)) return 'power';
    return r.keeper && !r.done && by(TREASURE) ? 'treasure' : null;
  };
  const maxHealth = () => KEEP.health + KEEP.perLevel * Math.max(1, getState().level || 1);
  const rise = (tag: Partial<Mob>) => {
    kit.place('duskhound', KEEPER, { keeper: true, crusted: true, bareUntil: 0, npcName: 'The Gloam', ...tag });
    kit.sound('shadeWake', KEEPER, 1, 50);
  };
  /** The Gloam again, once the game is won (missions/rematch.ts): its stone stands by the court's east wall. */
  const rematch: Rematch = {
    name: 'rematch.mirror',
    at: () => (site() ? world({ x: 9, h: 0, z: -19.5 }) : null),
    live: () => !!keeper(),
    start: (tier) => { const by = strength(tier), health = Math.round(maxHealth() * by.health); rise({ again: tier, health, maxHealth: health, damage: Math.round(MOB_TYPES.duskhound.damage * by.damage) }); },
  };
  const ahead = (at: Point, dir: Point) => (near(at, REACH_M) ? mirrorBy(local(at.x, at.y, at.z), 4.2, kit.localDir(dir)) : null);

  return {
    id, site, world, local, record, ask, rematch, changed: kit.changed, shine, keeper, spotOf,
    beams: () => beams,
    turnedAt: (k: MirrorKey) => turnedAt[k],
    middle: () => (site() ? world({ x: 3, h: 0, z: -10 }) : null),
    goal: () => (chestNear() ? 'mission.open' : objective(record())),
    waterFace: () => null,
    struckBySpell(p: Point) {
      if (!near(p, REACH_M)) return false;
      const at = local(p.x, p.y, p.z);
      const k = MIRROR_KEYS.find((m) => Math.hypot(MIRRORS[m].at.x - at.x, MIRRORS[m].at.h - at.h, MIRRORS[m].at.z - at.z) < 0.9);
      return !!k && turn(k);
    },
    bellAhead: ahead,
    swing(at: Point, dir: Point) { const k = ahead(at, dir); return !!k && turn(k); },
    clang(mob: Mob, source?: string) {
      if (mob.mission !== id || (source !== 'player' && source !== undefined)) return;
      const t = now();
      if (t - (mob.clangAt || 0) < 500) return;
      mob.clangAt = t;
      getState().playSpatialSound?.('shadePass', [mob.position.x, mob.position.y, mob.position.z], 1, 24);
      kit.say('mission.mirror.said.shade');
    },
    use() {
      const event = chestNear();
      if (event) return ask(event);
      if (!near(me(), REACH_M)) return false;
      const k = mirrorBy(kit.me(), USE_M);
      return !!k && turn(k);
    },
    riseAt(fell: Point) {
      const s = site();
      if (!s || !record().seen || !near(fell, 60)) return null;
      const p = local(fell.x, fell.y, fell.z);
      if (p.z > 14 || p.z < -38 || p.x < -14 || p.x > 20 || p.h > 12) return null;
      const w = world({ x: 0.5, h: 0, z: 18.5 });
      return { kind: 'mission', x: w.x, z: w.z, y: w.y };
    },
    mark() { const s = site(); return s && !record().done ? { x: s.x, z: s.z, key: 'compass.mirror', hideWithin: 14 } : null; },
    /** A flash of the sunstone (missions/sunstone.ts) is light too. */
    flashed(e: Mob) { if (e.mission !== id || !e.keeper) return false; tear(e); return true; },
    killed(e: Mob | undefined) { if (e?.mission !== id || !e.keeper) return; if (e.again) kit.beaten(); else ask('keeper'); },

    tick() {
      if (!site() || !leadsWorld()) return;
      const r = record(), t = now();
      kit.hearOfIt();
      const all = players().filter((p) => p.alive && near(p, 110));
      const e = keeper();
      if (!all.length) { if (e) kit.sweep(() => true); keeperAt = 0; hurt = Infinity; return; }
      const inside = all.map((p) => local(p.x, p.y, p.z));
      if (!r.seen && inside.some((p) => p.z < 16 && p.z > 0 && Math.abs(p.x) < 9 && p.h > 0 && p.h < 7)) ask('seen');
      // It is made of the court's dark, so it cannot leave it: past the door it comes apart, and forms again inside as hurt
      // as it was.
      if (e && !inCourt(local(e.position.x, e.position.y, e.position.z), 1.5)) { hurt = e.again ? Infinity : e.health; remove(e); keeperAt = 0; return; }
      if (r.court && !r.keeper && !e && inside.some((p) => inCourt(p))) {
        keeperAt ||= t + KEEP.wakeMs;
        if (t > keeperAt) {
          rise({ health: Math.min(hurt, maxHealth()), maxHealth: maxHealth() });
          keeperAt = 0;
        }
      }
      if (e && !e.crusted && t > (e.bareUntil ?? 0)) e.crusted = true;
    },
    frame(_dt: number, _feet: Point | null, look?: Point) { if (look) shine(look); },
    reset() { keeperAt = 0; litSince = null; hurt = Infinity; beams = []; tracedFor = null; kit.reset(); },
  };
}
