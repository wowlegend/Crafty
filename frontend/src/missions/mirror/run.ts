// run.ts — the Mirror Shrine in the running game: it traces the light, turns the mirrors a blow or a hand falls on, wakes the
// doors whose eyes the light finds, and keeps the court's keeper. The story's record is the store's `missions.mirror`
// (missions/mirror/rules.ts moves it). Each browser traces the light its player and the friends beside them bend, and asks for what it woke.
import { isPlayersBlow } from '../../combat/damageSource.ts';
import type { DamageSource } from '../../GameMethods.ts';
import type { Mob } from '../../ecs/entity.ts';
import type { GameState } from '../../store/gameState.ts';
import type { Point } from '../../types/place.ts';
import type { BuiltSite, Local, MissionDeps, MissionKit, Rematch } from '../types.ts';
import { FRESH, objective, sanitize, step, type MirrorEvent, type MirrorStory } from './rules.ts';
import {
  COURT, DOORS, KEEPER, LENS, MIRRORS, MIRROR_KEYS, OUT, PAST, POWER_CHEST, SHAFT, SUN_MIRROR, TREASURE, mirrorPlan,
  type Door, type DoorKey, type MirrorKey,
} from './plan.ts';
import { aimFrom, traceBeam, type Beam, type Hall, type Holder, type Solid } from './beam.ts';
import { AIR, UNTOUCHED, cellAt, planCell } from '../blueprint.ts';
import { missionKit } from '../kit.ts';
import { STORY, stepDone } from '../../game/story.ts';
import { hasPower } from '../powers.ts';
import { UNVEIL_MS } from '../shot.ts';
import { strength } from '../rematch.ts';
import { holdGreat } from '../../game/greatOnes.ts';
import { madeFor, type Reads } from '../../night/might.ts';
import { act as request, leadsWorld, onAct } from '../../net/role.js';
import { me, players, type Player } from '../../net/players.js';
import { soon, tellsWay } from '../../net/ways.ts';
import type { Line } from '../../i18n/i18n.ts';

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
/** In the court, up to the very wall beside its door, or `by` metres past its walls; `door` the same through the door. */
const inCourt = (p: Local, by = 0, door = by) => p.x > COURT.x[0] - by && p.x < COURT.x[1] + by && p.z > COURT.z[0] - by && p.z < COURT.z[1] + door && p.h > -1 && p.h < 11;
/** The keeper of the court: how long the light must hold it before its dark tears, how long it then stays bare, and how
 *  much it can take. */
export const KEEP = Object.freeze({ tearMs: 450, bareMs: 4200, wakeMs: 1200, /** Light blows of whoever is here. */ blows: 165, /** Of their health, its plainest blow. */ share: 0.105 });
/** Where the light falls in the court, by how much of the keeper is left: it moves as the keeper weakens. */
export const SPOTS = Object.freeze([SHAFT.at.x, -4.5, 5.5]);
/** The sun mirror's blaze: how long after the chest opens, and how long the beam stands over the land. */
export const BLAZE = Object.freeze({ afterMs: UNVEIL_MS + 400, ms: 9000 });
/** What the keeper is born with, for whoever is here, called back for the `again`th time. */
export function gloamTag(s: Reads, here: readonly Player[], again = 0): Partial<Mob> {
  const by = strength(again), { health, damage } = madeFor(s, here, { blows: KEEP.blows * by.health, share: KEEP.share * by.damage }, 'mirror');
  return { great: 'mirror', keeper: true, crusted: true, bareUntil: 0, npcName: 'The Gloam', nameKey: 'rematch.mirror', health, maxHealth: health, damage };
}
const USE_M = 2.6;
const TURN_REST_MS = 260;
const REACH_M = 75;
/** How far under the eye the hand mirror is held, and how near its holder's middle the light still meets it. */
const HELD_M = 0.35, HOLDER_M = 0.75;

type Game = Pick<GameState, 'missions' | 'missionHere'> & Partial<Pick<GameState, 'worldBlocks' | 'isAlive' | 'missionShot' | 'level' | 'addNotification' | 'playSpatialSound'>>;
export type MirrorRun = ReturnType<typeof makeMirror>;

export function makeMirror(deps: MissionDeps<Game>) {
  const { getState, now, mobs, remove, sites } = deps;
  const id = 'mirror';
  const kit: MissionKit<MirrorStory, BuiltSite, MirrorEvent> = missionKit(id, { sanitize, step, fresh: FRESH, leads: ['heard', 'seen', 'keeper'] }, deps, changedTo);
  const { record, ask, site, near, local, world } = kit;
  const turnedAt = Object.fromEntries(MIRROR_KEYS.map((k) => [k, -Infinity])) as Record<MirrorKey, number>;
  let beams: Beam[] = []; // as last traced here
  let keeperAt = 0;
  let hurt = Infinity; // the health a keeper that left its dark comes back with
  /** When the court's dark broke, when the sun mirror blazed, and whither. */
  const fx: { dawn: number; blaze: number; over: Local | null } = { dawn: -1, blaze: -1, over: null };
  let due: { at: number; then(): void } | null = null; // a film that waits its moment
  let filmed: number | null = null; // which of the keeper's fights this browser has seen begin: it re-forms in the middle of one
  let litSince: number | null = null; // when this browser's light first fell on the keeper, without a break

  function changedTo(before: MirrorStory, after: MirrorStory) {
    const won = (f: keyof MirrorStory) => after[f] && !before[f];
    if (won('heard') && !after.seen) kit.announce();
    if (won('seen')) kit.card('mission.mirror.card.seen');
    for (const k of MIRROR_KEYS) if (after.turns[k] !== before.turns[k]) { turnedAt[k] = now(); kit.sound('mirrorTurn', MIRRORS[k].at, 1, 24); }
    for (const d of DOOR_KEYS) if (won(d)) { kit.sound('eyeOpen', DOORS[d].eye, 1, 40); kit.sound('gateOpen', DOORS[d].door.at, 1.2, 40); }
    if (won('hand') && inRooms()) kit.film([{ from: { x: 7.3, h: 2.3, z: -5 }, to: { x: 7.7, h: 1.9, z: -6.4 }, look: { ...DOORS.hand.eye, h: 1.7 }, ms: 2300 }]);
    if (won('power')) { kit.pay(REWARD.power); kit.sound('missionWon', POWER_CHEST); kit.card('mission.mirror.card.power'); if (inRooms()) kit.unveil(POWER_CHEST, 'mission.mirror.card.power', -Math.PI / 2); }
    if (won('keeper')) { kit.pay(REWARD.keeper); kit.sound('gateOpen', PAST.at, 1, 60); kit.say('mission.mirror.said.keeper'); dawn(); }
    if (won('done')) { kit.pay(REWARD.treasure); kit.sound('missionWon', TREASURE); kit.sound('gateOpen', OUT.at, 1, 40); kit.card('mission.mirror.card.done'); if (inRooms()) kit.unveil(TREASURE, 'mission.mirror.card.done'); blaze(); }
  }

  const inRooms = (m: Point = me()) => { const p = local(m.x, m.y, m.z); return near(m, REACH_M) && p.x > -15 && p.x < 21 && p.z > -40 && p.z < 16 && p.h > -2 && p.h < 14; };
  /** The keeper's dark breaks and the sun comes down through the roof. */
  function dawn() {
    fx.dawn = now();
    if (inRooms()) kit.film([{ from: { x: 3.4, h: 1.5, z: -13.8 }, to: { x: 2.4, h: 4.6, z: -12.6 }, look: { x: 0.3, h: 1.6, z: -20 }, lookTo: { x: 0, h: 3.9, z: -21 }, ms: 3800 }]);
  }
  /** The treasure is lifted once its light has been seen, and the great mirror throws the sun over the land to the next one. */
  function blaze() {
    fx.blaze = now() + BLAZE.afterMs;
    const ahead = STORY.find((of) => of !== id && sites()[of] && !stepDone(getState(), of)), next = ahead && sites()[ahead];
    const p = next ? local(next.x, 0, next.z) : { x: 60, z: 90 };
    // Out of the glass's near face, no further aside than its frame lets it.
    const out = p.z < 7.5 ? -1 : 1, aside = Math.max(-0.75, Math.min(0.75, (p.x - 0.5) / Math.max(1, Math.abs(p.z - 7.5))));
    fx.over = { x: 0.5 + aside * 260, h: 44, z: 7.5 + out * 260 };
    if (!inRooms()) return;
    const by = aside > 0 ? -1 : 1;
    due = { at: fx.blaze - 500, then: () => kit.film([
      { from: { x: 0.5 + by * 7.5, h: 12.5, z: 7.5 + out * 15 }, to: { x: 0.5 + by * 6.5, h: 13.5, z: 7.5 + out * 12.5 }, look: { x: 0.5, h: 12.2, z: 7.5 }, ms: 2100 },
      { from: { x: 0.5 + by * 6, h: 14.5, z: 7.5 + out * 3 }, to: { x: 0.5 + by * 7.5, h: 16.5, z: 7.5 + out * 1.5 }, look: { x: 0.5 + aside * 22, h: 14.5, z: 7.5 + out * 26 }, lookTo: { x: 0.5 + aside * 30, h: 15.5, z: 7.5 + out * 36 }, ms: 3000 },
    ]) };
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

  // A friend who stands in the light with the hand mirror says which way they send it, in thousandths, in this place's own frame.
  let sends: Local | null = null;
  tellsWay('glass', () => sends && [Math.round(sends.x * 1000), Math.round(sends.h * 1000), Math.round(sends.z * 1000)]);
  const looks = new Map<number, Local>(); // as each friend's is followed here
  let shoneAt = 0;
  const friendsInIt = (): Holder[] => {
    const out: Holder[] = [], k = soon((now() - shoneAt) / 1000, 14);
    shoneAt = now();
    for (const f of players()) {
      const w = f.self || !f.alive || f.hidden ? null : f.ways?.glass;
      if (!w || w.length < 3 || !near(f, REACH_M)) { looks.delete(f.id); continue; }
      const len = Math.hypot(w[0], w[1], w[2]) || 1, to = { x: w[0] / len, h: w[1] / len, z: w[2] / len }, was = looks.get(f.id) ?? to;
      const d = { x: was.x + (to.x - was.x) * k, h: was.h + (to.h - was.h) * k, z: was.z + (to.z - was.z) * k }, l = Math.hypot(d.x, d.h, d.z);
      const look = l > 0.1 ? { x: d.x / l, h: d.h / l, z: d.z / l } : to, p = local(f.x, f.y, f.z);
      looks.set(f.id, look);
      out.push({ at: { x: p.x, h: p.h - HELD_M, z: p.z }, look, r: HOLDER_M });
    }
    return out;
  };

  /** Trace the light this browser's player sees, and ask for what it wakes. `look` is the camera's direction. */
  let tracedFor: MirrorStory | null = null;
  const shine = (look: Point) => {
    const r = record();
    const p = kit.me();
    // From the hillside the light is a still picture: it is traced again only when a mirror or a door has moved.
    const inside = p.x > -15 && p.x < 21 && p.z > -40 && p.z < 20 && p.h > -3 && p.h < 14;
    if (!inside && tracedFor === r) return;
    tracedFor = inside ? null : r; // and once more on the way out, with nobody in it
    const e = keeper();
    kit.hearCrack(e, 'shadeTear');
    const body = e ? local(e.position.x, e.position.y, e.position.z) : null;
    const bodies = body ? [{ id: 'keeper', at: { x: body.x, h: body.h + 0.6, z: body.z }, r: 1.1 }] : [];
    let holder: Holder | null = null;
    if (hasPower('mirror', getState()) && !getState().missionShot && getState().isAlive !== false) { // in whatever body the player is
      const at = { x: p.x, h: p.h - HELD_M, z: p.z };
      holder = { at, look: aimFrom(at, p, kit.localDir(look), { bodies, solid }), r: HOLDER_M };
    }
    const hall: Hall = {
      mirrors: MIRROR_KEYS.map((k) => ({ id: k, at: MIRRORS[k].at, turn: r.turns[k] })),
      eyes: DOOR_KEYS.filter((d) => !r[d]).map((d) => ({ id: d, at: DOORS[d].eye })),
      bodies, holder, others: inside ? friendsInIt() : [], solid,
    };
    beams = [traceBeam(LENS, hall)];
    if (r.court) beams.push(traceBeam({ at: { ...SHAFT.at, x: SPOTS[spotOf(e)] }, dir: SHAFT.dir }, hall));
    sends = inside && holder && beams.some((b) => b.held) ? holder.look : null;
    let onKeeper = false;
    for (const b of beams) {
      for (const d of b.lit) ask('lit', d);
      if (b.thrown.has('keeper')) onKeeper = true;
    }
    if (!onKeeper) litSince = null;
    else if (litSince === null) litSince = now();
    else if (now() - litSince > KEEP.tearMs) { litSince = now(); request('missions.mirror.light'); }
  };

  onAct('missions.mirror.light', (_, by) => { const e = keeper(); if (e && near(by, REACH_M)) tear(e); });
  /** Light on the keeper: its dark comes off, for a while. */
  function tear(e: Mob) {
    if (e.crusted) {
      e.crusted = false;
      holdGreat(e, now() + 1600);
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

  /** The last of the round's mirrors the light has got to: the one to turn next. */
  const nextMirror = () => {
    const ends = beams.flatMap((b) => b.segments.map((s) => s.to));
    const lit = (['b', 'c', 'd'] as const).filter((k) => ends.some((e) => Math.hypot(e.x - MIRRORS[k].at.x, e.z - MIRRORS[k].at.z) < 0.5));
    return MIRRORS[lit.at(-1) ?? 'a'].at;
  };
  /** The first room's mirror has been turned away since its door opened: no light comes into the long room, or to anybody in it. */
  const dark = () => beams.length > 0 && !beams[0].segments.some(({ from, to }) => Math.min(from.z, to.z) < 1);
  /** Where the step `goal` is done, for a player who has not found it (missions/guide.ts). */
  const whereOf = (goal: Line) => {
    switch (goal) {
      case 'mission.mirror.go.one': return MIRRORS.a.at;
      case 'mission.mirror.go.three': return nextMirror();
      case 'mission.mirror.go.chest': return POWER_CHEST;
      case 'mission.mirror.go.high': return dark() ? MIRRORS.a.at : { x: 0.5, z: -1 };
      case 'mission.mirror.go.keeper': return { x: SPOTS[spotOf(keeper())], z: SHAFT.at.z };
      case 'mission.mirror.go.treasure': return TREASURE;
      default: return null;
    }
  };

  /** The chest in reach, as the event that opens it. */
  const chestNear = (): 'power' | 'treasure' | null => {
    if (!near(me(), REACH_M)) return null;
    const p = kit.me(), r = record();
    if (cellAt(mirrorPlan(), p) !== AIR) return null; // through a wall
    const by = (c: Local) => Math.hypot(c.x - p.x, c.h + 0.6 - p.h, c.z - p.z) < 3.2;
    if (r.hand && !r.power && by(POWER_CHEST)) return 'power';
    return r.keeper && !r.done && by(TREASURE) ? 'treasure' : null;
  };
  const rise = (tag: Partial<Mob>) => {
    kit.place('duskhound', KEEPER, { staggerUntil: now() + 2300, downUntil: now() + 2300, ...tag });
    kit.sound('shadeWake', KEEPER, 1, 50);
  };
  /** The Gloam again, once the game is won (missions/rematch.ts): its stone stands by the court's east wall. */
  const rematch: Rematch = {
    name: 'rematch.mirror',
    at: () => (site() ? world({ x: 9, h: 0, z: -19.5 }) : null),
    live: () => !!keeper(),
    start: (tier) => rise({ again: tier, ...gloamTag(getState(), players().filter((p) => p.alive && near(p, REACH_M)), tier) }),
  };
  const ahead = (at: Point, dir: Point) => (near(at, REACH_M) ? mirrorBy(local(at.x, at.y, at.z), 4.2, kit.localDir(dir)) : null);

  return {
    id, site, world, local, record, ask, rematch, changed: kit.changed, shine, keeper, spotOf,
    beams: () => beams,
    turnedAt: (k: MirrorKey) => turnedAt[k],
    inside: inRooms,
    middle: () => (site() ? world({ x: 3, h: 0, z: -10 }) : null),
    goal: () => (chestNear() ? 'mission.open' : objective(record())),
    waterFace: () => null,
    struckBySpell(p: Point) {
      if (!near(p, REACH_M)) return false;
      const at = local(p.x, p.y, p.z);
      const k = MIRROR_KEYS.find((m) => Math.hypot(MIRRORS[m].at.x - at.x, MIRRORS[m].at.h - at.h, MIRRORS[m].at.z - at.z) < 0.9);
      return !!k && turn(k);
    },
    offer: () => (chestNear() ? 'act.chest' : near(me(), REACH_M) && mirrorBy(kit.me(), USE_M) ? 'act.mirror' : null),
    bellAhead: ahead,
    swing(at: Point, dir: Point) { const k = ahead(at, dir); return !!k && turn(k); },
    clang(mob: Mob, source?: DamageSource) {
      if (mob.mission !== id || (source !== undefined && !isPlayersBlow(source))) return;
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
    /** The front door, until the player has been through it. */
    mark() {
      if (!site() || record().done) return null;
      const w = world({ x: 0.5, h: 0, z: 17 });
      return kit.mark({ x: w.x, z: w.z, key: 'compass.mirror', hideWithin: 4 }, objective(record()), whereOf);
    },
    /** A flash of the sunstone (missions/sunstone.ts) is light too. */
    flashed(e: Mob) { if (e.mission !== id || !e.keeper) return false; request('missions.mirror.light'); return true; },
    killed(e: Mob | undefined) { if (e?.mission !== id || !e.keeper) return; if (e.again) kit.beaten(); else ask('keeper'); },

    fx,
    tick() {
      kit.calls('glassRing', SUN_MIRROR.at, 0.42); // its great mirror, as a struck bowl of glass
      if (due && now() >= due.at) { const { then } = due; due = null; then(); }
      const up = keeper();
      if (up && filmed !== (up.again || 0) && inCourt(kit.me(), 3, 2)) {
        filmed = up.again || 0;
        if (!up.again) kit.card('mission.mirror.card.keeper');
        kit.film([{ from: { x: 3.4, h: 2.6, z: -17.4 }, to: { x: 1.9, h: 1.1, z: -20.6 }, look: { ...KEEPER, h: 0.9 }, lookTo: { ...KEEPER, h: 1.2 }, ms: 2800, title: 'rematch.mirror' }]);
      }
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
      if (e && !inCourt(local(e.position.x, e.position.y, e.position.z), 1.5, 0.5)) { hurt = e.again ? Infinity : e.health; remove(e); keeperAt = 0; return; }
      if (r.court && !r.keeper && !e && inside.some((p) => inCourt(p))) {
        keeperAt ||= t + KEEP.wakeMs;
        if (t > keeperAt) {
          const tag = gloamTag(getState(), all);
          rise({ ...tag, health: Math.min(hurt, tag.health!) });
          keeperAt = 0;
        }
      }
      if (e && !e.crusted && t > (e.bareUntil ?? 0)) e.crusted = true;
    },
    frame(_dt: number, _feet: Point | null, look?: Point) { if (look) shine(look); },
    reset() { keeperAt = 0; litSince = null; hurt = Infinity; beams = []; tracedFor = sends = null; looks.clear(); due = null; filmed = null; Object.assign(fx, { dawn: -1, blaze: -1, over: null }); kit.reset(); },
  };
}
