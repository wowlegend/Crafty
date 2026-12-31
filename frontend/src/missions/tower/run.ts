// run.ts — the Upside-Down Tower in the running game: it turns the tower and everyone in it, rolls the works' stone, frees the
// hatches, and keeps the tortoise. The story's record is the store's `missions.tower` (rules.ts moves it).
//
// A TURN is a request (.claude/rules/coop.md): the world's leader counts it in the record and carries the creatures over;
// each browser hears of it from the record and carries its own player, before anything else in that frame has looked at where
// they are (`before`). Which way up a player is lives nowhere but in where they stand: plan.ts's two copies.
import { isPlayersBlow } from '../../combat/damageSource.ts';
import type { DamageSource } from '../../GameMethods.ts';
import { unseeFight } from '../../fight/fightView.ts';
import type { VoiceName } from '../../audio/voiceNames.ts';
import type { Camera } from 'three';
import { FRESH, objective, sanitize, step, stoneHome, type TowerStory } from './rules.ts';
import {
  ALCOVE, DOOR_Z, ENTRY, FRONT, GATE, GLASSES, GREAT_GLASS, HATCHES, KEEPER, PLATE, PRESS, RAIL, ROOMS, STONE_SIZE, THORNS, TREASURE, copyOf, glassMiddle, inOctagon, otherCopy,
  roomAt, stoneAt, stoneIn, toCopy, toOwn, type Copy, type Own, type RoomName,
} from './plan.ts';
import { CLEAR_MS, DIM_MS, ROLL_MS, rollLeft, rollSide, turnVector, turnView } from './turn.ts';
import { missionKit } from '../kit.ts';
import { endShot } from '../shot.ts';
import { shotBegin } from '../../render/shotView.ts';
import { toWorld } from '../sites.ts';
import type { BuiltSite, CompassMark, MissionDeps, MissionKit, Rematch } from '../types.ts';
import { strength } from '../rematch.ts';
import { holdGreat } from '../../game/greatOnes.ts';
import { madeFor, type Reads } from '../../night/might.ts';
import type { Mob } from '../../ecs/entity.ts';
import type { GameState } from '../../store/gameState.ts';
import { act as request, leadsWorld, onAct } from '../../net/role.js';
import { me, players } from '../../net/players.js';
import { placeBody, type PhysicsWorld } from '../../game/kinematicMove.ts';
import { leaveTravel } from '../../travel/travel.ts';
import { EYE_HEIGHT_M } from '../../combat/swingOrigin.js';
import { STANDING } from './solids.ts';
import type { Line } from '../../i18n/i18n.ts';

interface Xyz { x: number; y: number; z: number }
type TowerGame = Partial<Pick<GameState, 'missions' | 'missionHere' | 'level' | 'isAlive' | 'juiceIntensity' | 'damagePlayer' | 'playSpatialSound' | 'triggerCameraShake' | 'addNotification' | 'playerRigidBodyRef'>>;
/** The tortoise as the mob it is. */
export type Keeper = Mob;
interface Body { translation(): Xyz; setTranslation(to: Xyz, wakeUp: boolean): void }
/** What the frame hands over before anything else in it has run: the scene's own useFrame, or a test. */
export interface Stage { camera: Camera; world: PhysicsWorld; body: Body | null }

export const REWARD = Object.freeze({ library: { xp: 100 }, works: { xp: 140 }, keeper: { xp: 260 }, treasure: { xp: 450, coins: 300 } });
/** How long the sand runs before the tower turns again: a moment, and longer over the tortoise's hall so a blow is worth more
 *  than another turn. */
export const SAND_MS = 1900, HALL_SAND_MS = 11000;
/** The tortoise: how long it lies on its back at each third of its health, how long it takes to get up, and the wave its
 *  landing sends over the floor. */
export const SLABBACK = Object.freeze({
  /** Light blows of whoever is here, and what of their health its plainest blow costs them (night/might.ts); its wave costs as much again and a little.
   *  Blows count only while it lies on its back: 165 of them were twelve turns of the tower to a robot that never fell, 110 are seven. */
  blows: 110, share: 0.09, waveHurt: 1.1, overMs: Object.freeze([6600, 6000, 5400]), riseMs: 1500, landsMs: 1150, wakeM: 5,
  waveMps: 8, waveReach: 17, shellM: 1.75, standsM: 2.5, tallM: 2.5,
});
/** What it is born with, for whoever is here, called back for the `again`th time. */
export function slabTag(s: Reads, again = 0): Partial<Mob> {
  const by = strength(again), { health, damage } = madeFor(s, players(), { blows: SLABBACK.blows * by.health, share: SLABBACK.share * by.damage }, 'tower');
  return { great: 'tower', health, maxHealth: health, damage };
}
const SHELL = Object.freeze([3.4, 2.4, 3.4] as const);
const FALL = 26; // m/s^2, how the stone falls when the tower turns
const PUSH_REST_MS = 420;
/** Before the way in, clear of the balcony over it. */
export const RISE_Z = 19;
export const SLIDE_MS = 380;
const REACH_M = 40, USE_M = 3.2;
const THORN_REST_MS = 800, THORN_DAMAGE = 9, CRUSH_DAMAGE = 16;

const BODY_M = 0.45; // half the width a player needs to stand: their capsule and the gap the controller keeps (game/kinematicMove.ts)

/** Whoever is no further over a hole than this still stands on its edge. */
const LIP_M = 0.25;
/** How far from its middle the works' stone leaves a body room to stand. */
const BESIDE_M = STONE_SIZE / 2 + BODY_M;
/** Nearer than this they are in it: whoever leans on it stands further off. */
const IN_STONE_M = BESIDE_M - 0.12;

const between = (v: number, [a, b]: readonly [number, number], pad = 0) => v > a - pad && v < b + pad;
const inAlcove = (p: Own, pad = 0) => between(p.x, ALCOVE.x, pad) && p.z > ALCOVE.z[0] - pad && p.z < -8 && between(p.n, ALCOVE.n, 0.3);
/** Whether a turn takes someone at `p` with it: in a room, the alcove or a hatch's shaft, not in a doorway the other copy walls up. */
const carried = (p: Own) => {
  const room = roomAt(p);
  if (!room) return false;
  return inOctagon(ROOMS[room].a, p.x, p.z, -0.3) || inAlcove(p, -0.3);
};
export type TowerRun = ReturnType<typeof makeTower>;

export function makeTower(deps: MissionDeps<TowerGame>) {
  const { getState, now, mobs, remove } = deps;
  const id = 'tower';
  const kit: MissionKit<TowerStory, BuiltSite> = missionKit(id, { sanitize, step, fresh: FRESH, leads: ['heard', 'seen', 'turn', 'works', 'hall', 'keeper'] }, deps, changedTo);
  const { record, ask, site, near, world } = kit;

  // What this browser is showing, none of it saved: `carry` a turn it has heard of and its player has not made yet.
  let carry: { from: Copy; at: number } | null = null;
  let turnedAt = -Infinity, ledAt = -Infinity, dimAt: number | null = null, pushedAt = -Infinity, stoneFrom: Own | null = null;
  let roll: { at: number; side: number } | null = null; // the view on its way back upright
  let struck = { id: '', at: -Infinity }, framedAt = 0;
  let thornAt = -Infinity, landed = true, waveHit: number | null = null, waveRan = { t: 0, r: 0 }; // `waveRan`: how far the wave had come when it was last looked at
  let overUntil = 0, stompAt = 0, hurt = Infinity, pressAt: number | null = null;
  let films: { at: number; roll: () => void }[] = [], slept = false, skySeen = false, called = 0; // `called`: which time the tortoise that is up was called back
  let show: ((copy: Copy) => void) | null = null; // the scene's: which copy its one tower stands in

  const ownOf = (p: Xyz): { copy: Copy; at: Own } => { const l = kit.local(p.x, p.y, p.z), copy = copyOf(l); return { copy, at: toOwn(copy, l) }; };
  const mine = () => { const l = kit.me(), copy = copyOf(l); return { copy, at: toOwn(copy, l) }; };
  const place = (copy: Copy, p: Own) => world(toCopy(copy, p));
  const sound = (name: VoiceName, p: Own, rate = 1, reach = 40) => { if (kit.here()) kit.sound(name, toCopy(mine().copy, p), rate, reach); };
  const calm = () => (getState().juiceIntensity ?? 1) === 0;
  const keeper = (): Keeper | null => { for (const e of mobs()) if (e.mission === id && e.keeper && e.health > 0 && !e.dyingUntil) return e; return null; };
  /** The tortoise as it is drawn: the one that fights, or the one still falling dead. */
  const body = (): Keeper | null => keeper() ?? mobs().find((e) => e.mission === id && e.keeper) ?? null;
  /** The level line a copy is turned round, in the world: the tower's own z. */
  const axis = () => { const a = toWorld({ x: 0, z: 0, turn: site()!.turn }, 0, 1); return { x: a.x, z: a.z }; };
  const awake = () => { const e = keeper(); return !!e && !e.missionAsleep; };
  /** How long the sand of the last turn runs: a turn with the tortoise up runs long, until it is beaten. */
  let sand = SAND_MS;
  const sandMs = () => (keeper() ? sand : SAND_MS);

  // The great moments, filmed for whoever is here (missions/shot.ts), each once the view has come upright again.
  const later = (ms: number, roll: () => void) => { if (kit.here()) films.push({ at: now() + ms, roll }); };
  interface Seen { from: Own; to: Own; look: Own; lookTo?: Own; ms: number; title?: Line }
  /** Film `cuts`, given in the tower's own frame, in the copy this browser's player is in. */
  const filmHere = (cuts: Seen[]) => {
    const { copy } = mine(), at = (p: Own) => toCopy(copy, p);
    kit.film(cuts.map((c) => ({ from: at(c.from), to: at(c.to), look: at(c.look), ...(c.lookTo && { lookTo: at(c.lookTo) }), ms: c.ms, ...(c.title && { title: c.title }) })));
  };
  const own = (x: number, n: number, z: number): Own => ({ x, n, z });
  /** The room as it is found: the great hourglass, then up to the floor over it with everything still standing there. */
  const seeAttic = () => filmHere([{ from: own(-3.6, 41.2, 4.4), to: own(-3, 41.9, 3.4), look: own(0, 40.6, 0), lookTo: own(0.8, 37.6, -1.4), ms: 3800, title: 'mission.tower.card.seen' }]);
  const seeLibrary = () => filmHere([{ from: own(3.6, 28.4, 0.4), to: own(2.4, 26.8, 1.6), look: own(0.5, 24, 4.5), ms: 2400 }]);
  const seeWorks = () => filmHere([
    { from: own(0.6, 14.6, 1.6), to: own(1.2, 14.2, 2), look: own(PRESS.x, 12.8, PRESS.z), ms: 1300 },
    { from: own(0.2, 15.4, 0), to: own(-0.8, 14.6, 0.8), look: own(-3.5, 12, 2.5), ms: 2100 },
  ]);
  /** The old stone gets up: seen from low beside it, wherever in the hall it lay. */
  const seeKeeper = () => {
    const e = body();
    if (!e) return;
    const { copy, at } = ownOf(e.position), low = copy === 'up' ? -1 : 1, foot = copy === 'up' ? ROOMS.hall.n[1] : 0;
    const side = at.x > 0 ? -1 : 1, on_ = (x: number, h: number, z: number) => own(at.x + side * x, foot + low * h, at.z + z);
    filmHere([{ from: on_(3.6, 0.7, 5), to: on_(2.8, 1.1, 4.2), look: on_(0, 0.9, 0), lookTo: on_(0, 1.7, 0), ms: 2800, title: 'mission.tower.card.keeper' }]);
  };
  const seeGate = () => filmHere([{ from: own(2.8, 2, -3.6), to: own(1.2, 2.2, -5), look: own(0, 2.4, GATE.z), lookTo: own(0, 1.4, TREASURE.z), ms: 3000 }]);
  const seeHook = () => filmHere([{ from: own(1, 1.5, TREASURE.z + 2.7), to: own(-0.3, 1.75, TREASURE.z + 2.1), look: own(0, 0.8, TREASURE.z), lookTo: own(0, 1.3, TREASURE.z), ms: 3300, title: 'mission.tower.card.done' }]);
  /** The front door, open on the sky: where the hook is to be thrown. */
  const seeSky = () => filmHere([{ from: own(-2.6, 7.6, -3), to: own(-1.2, 6.4, 0.6), look: own(0, 3, DOOR_Z), ms: 3400 }]);

  function changedTo(before: TowerStory, after: TowerStory) {
    const won = (f: keyof TowerStory) => after[f] && !before[f];
    if (won('heard') && !after.seen) kit.announce();
    if (won('seen')) { kit.card('mission.tower.card.seen'); later(300, seeAttic); }
    if (after.turns !== before.turns) {
      const t = now();
      turnedAt = t;
      sand = keeper() ? HALL_SAND_MS : SAND_MS;
      landed = false;
      stoneFrom = null; // a roll still going is over: it falls
      pressAt = null;
      throwOver(after.from);
      if (near(me(), REACH_M)) {
        const m = mine();
        if (after.done && !skySeen && after.from === 'down' && roomAt(m.at) === 'hall') { skySeen = true; later(ROLL_MS + 500, seeSky); }
        sound('towerTurn', m.at, 1, 60);
        if (m.copy === after.from && carried(m.at) && getState().isAlive !== false) { carry = { from: after.from, at: t }; dimAt = calm() ? t : null; }
      }
    }
    if (after.stone.ix !== before.stone.ix || after.stone.iz !== before.stone.iz) { // by its places: the record is made anew at every step
      pushedAt = now();
      if (after.turns === before.turns) stoneFrom = stoneAt(before.stone, mine().copy);
      sound('stoneRoll', stoneAt(after.stone, mine().copy), 1, 30);
    }
    if (won('library')) { kit.pay(REWARD.library); sound('plateDown', PLATE, 1, 30); sound('gateOpen', { x: 0.5, n: 24, z: 4.5 }, 1.2, 40); kit.say('mission.tower.said.library'); later(250, seeLibrary); }
    if (won('works')) { kit.pay(REWARD.works); sound('plateDown', { x: 4, n: 12, z: 4 }, 0.8, 30); sound('gateOpen', { x: -3.5, n: 12, z: 2.5 }, 1, 40); kit.say('mission.tower.said.works'); later(250, seeWorks); }
    if (won('keeper')) { kit.pay(REWARD.keeper); sound('gateOpen', GATE, 0.9, 60); kit.say('mission.tower.said.keeper'); later(1300, seeGate); }
    if (won('done')) { kit.pay(REWARD.treasure); sound('missionWon', TREASURE); sound('gateOpen', { x: 0, n: 0, z: FRONT.z[0] }, 0.8, 60); kit.card('mission.tower.card.done'); later(0, seeHook); }
  }

  /** Whether a hatch's bars are across it: until its puzzle is done, and the hall's while its tortoise is up. */
  const shut = (h: 'library' | 'works') => {
    if (!record()[h]) return true;
    return h === 'works' && awake() && !players().some((p) => p.alive && near(p, REACH_M) && roomAt(ownOf(p).at) === 'works');
  };

  /** Turn the tower for everyone in the copy `from`, on the world's leader. */
  onAct('missions.tower.turn', (args, by) => {
    const from: Copy = args?.from === 'down' ? 'down' : 'up';
    const t = now();
    if (!near(by, REACH_M) || t - ledAt < sandMs() * 0.9) return;
    ledAt = t;
    ask('turn', from);
  });

  /** The tortoise is thrown on its back by a turn, in the browser that runs it: a friend's, when they are here alone. */
  function throwOver(from: Copy) {
    const e = keeper(), t = now();
    if (!e || e.remote || !site()) return;
    const p = ownOf(e.position);
    if (p.copy !== from) return;
    const facing = turnVector({ x: Math.sin(e.rotation), y: 0, z: Math.cos(e.rotation) }, axis());
    setDown(e, otherCopy(from), { x: p.at.x, z: p.at.z }, Math.atan2(facing.x, facing.z));
    e.missionAsleep = false;
    e.crusted = false;
    e.windupUntil = 0;
    e.waveAt = 0;
    const third = Math.min(2, Math.floor((1 - e.health / e.maxHealth) * 3));
    overUntil = t + 500 + SLABBACK.overMs[third];
    stompAt = 0;
    holdGreat(e, overUntil + SLABBACK.riseMs);
  }

  /** Stand the tortoise on the hall's floor of `copy`. */
  function setDown(e: Keeper, copy: Copy, p: { x: number; z: number }, rotation: number) {
    const w = place(copy, { x: p.x, z: p.z, n: copy === 'up' ? ROOMS.hall.n[1] : ROOMS.hall.n[0] });
    e.position.set(w.x, w.y + 0.5, w.z);
    e.rotation = rotation;
    e.setDownAt = now();
    e.snapSync = true;
  }

  /** The glass within `reach` of an eye at `p`, facing `dir` when given. */
  const glassBy = (p: Own, reach: number, dir: Own | null = null) => {
    let best: string | null = null, bestD = reach;
    for (const g of [GREAT_GLASS, ...GLASSES]) {
      const m = glassMiddle(g), great = g === GREAT_GLASS;
      const dx = m.x - p.x, dz = m.z - p.z, flat = Math.hypot(dx, dz), dn = great ? 0 : m.n - p.n;
      if (great && Math.abs(m.n - p.n) > 3.2) continue;
      const d = Math.hypot(flat, dn) - (great ? GREAT_GLASS.radius : 0);
      if (d >= bestD) continue;
      if (dir && (dx * dir.x + dz * dir.z) / ((flat || 1) * (Math.hypot(dir.x, dir.z) || 1)) < 0.55) continue;
      best = g.id; bestD = d;
    }
    return best;
  };
  /** Strike a glass: the tower turns if its sand has run out. */
  const strike = (glass: string, copy: Copy) => {
    const t = now();
    if (t - struck.at < 250) return true;
    struck = { id: glass, at: t };
    const g = GLASSES.find((x) => x.id === glass) ?? GREAT_GLASS;
    const ready = t - turnedAt >= sandMs();
    sound('glassRing', glassMiddle(g), ready ? 1 : 0.6, 40);
    if (ready) request('missions.tower.turn', { from: copy });
    return true;
  };

  /** Lean on the works' stone from `p`: it rolls a place along the rail of this face, away from the pusher. */
  const push = (p: Own, copy: Copy, dir: Own | null = null) => {
    const s = record().stone, c = stoneAt(s, copy);
    const dx = c.x - p.x, dz = c.z - p.z, half = STONE_SIZE / 2;
    if (Math.abs(p.n - c.n) > 1.6) return false;
    const gap = Math.max(Math.abs(dx), Math.abs(dz)) - half;
    if (gap > 1.9 || (Math.abs(dx) > half + 1.9) || (Math.abs(dz) > half + 1.9)) return false;
    if (dir && (dx * dir.x + dz * dir.z) / ((Math.hypot(dx, dz) || 1) * (Math.hypot(dir.x, dir.z) || 1)) < 0.35) return false;
    const t = now();
    if (t - pushedAt < PUSH_REST_MS) return true;
    const along = copy === 'down' ? dx : dz, across = copy === 'down' ? dz : dx;
    if (!record().works && Math.abs(along) > Math.abs(across) && ask('push', { copy, by: Math.sign(along) })) return true;
    pushedAt = t;
    stoneFrom = null;
    sound('clang', c, 0.55, 20);
    if (!record().works) {
      const railed = copy === 'down' ? s.iz === 0 : s.ix === RAIL.steps;
      kit.say(railed ? 'mission.tower.said.rail' : 'mission.tower.said.norail');
    }
    return true;
  };

  /** Where the step `goal` is done from `room`, for a player who has not found it (missions/guide.ts). */
  const whereOf = (goal: Line, room: RoomName, copy: Copy): Own | null => {
    const hole = (h: keyof typeof HATCHES) => own((HATCHES[h].x[0] + HATCHES[h].x[1]) / 2, HATCHES[h].n[0], (HATCHES[h].z[0] + HATCHES[h].z[1]) / 2);
    switch (goal.slice('mission.tower.go.'.length)) {
      case 'drop': return hole('attic');
      case 'plate': return PLATE;
      case 'hatch': return hole('library');
      case 'hall': return hole('works');
      case 'stone': return stoneAt(record().stone, copy);
      case 'wake': { const e = body(); return e && ownOf(e.position).at; }
      case 'treasure': return TREASURE;
      case 'turn': case 'turnback': case 'stone2': case 'stone3': case 'keeper': {
        // The nearest glass that stands on this floor.
        const m = mine().at, stands = GLASSES.filter((g) => g.room === room && (g.up > 0) === (copy === 'down'));
        const far = (g: Own) => Math.hypot(g.x - m.x, g.z - m.z);
        return room === 'attic' ? GREAT_GLASS : stands.sort((a, b) => far(a) - far(b))[0] ?? null;
      }
      default: return null;
    }
  };
  const chestNear = (m = mine()) => record().keeper && !record().done && m.copy === 'down' && Math.hypot(TREASURE.x - m.at.x, 0.6 - m.at.n, TREASURE.z - m.at.z) < USE_M;

  /** What is under someone standing at own (x, z) whose head is at `n`, in the copy they are carried to: the new floor, or the furniture on it. */
  const floorUnder = (copy: Copy, p: Own) => {
    const down = copy === 'up' ? 1 : -1;
    let n = stoneUnder(copy, p);
    for (const { half, at, turnY = 0 } of STANDING[copy]) {
      const top = at[1] - down * half[1], dx = p.x - at[0], dz = p.z - at[2], c = Math.cos(turnY), s = Math.sin(turnY);
      if ((top - p.n) * down > 0 && (n - top) * down > 0 && Math.abs(dx * c - dz * s) < half[0] + BODY_M && Math.abs(dx * s + dz * c) < half[2] + BODY_M) n = top;
    }
    return n;
  };
  const stoneUnder = (copy: Copy, p: Own) => {
    const down = copy === 'up' ? 1 : -1;
    for (const h of ['library', 'works'] as const) {
      const v = HATCHES[h], mid = (v.n[0] + v.n[1]) / 2;
      if (shut(h) && between(p.x, v.x) && between(p.z, v.z) && (mid - p.n) * down > 0 && Math.abs(mid - p.n) < 14) return mid - down * 0.2;
    }
    for (let k = 0; k < 14; k++) {
      const n = p.n + down * k;
      if (stoneIn(copy, { ...p, n })) return down > 0 ? Math.floor(n) : Math.ceil(n);
    }
    return p.n + down * 3;
  };

  /** Carry this browser's player over: their body, their view, and what they see round them, all at once. */
  const over = ({ camera, world: physics, body: player }: Stage) => {
    // It is the hero's eye that goes over, wherever the picture is taken from; and a film was of a place the rooms leave now.
    unseeFight();
    shotBegin(camera);
    endShot();
    const from = carry!.from, to = otherCopy(from), s = site();
    carry = null;
    if (!player || !s) return;
    // The body's own place: a beast's view stands well behind it.
    const was = player.translation(), eye = kit.local(camera.position.x, camera.position.y, camera.position.z);
    const at = toOwn(from, kit.local(was.x, was.y + EYE_HEIGHT_M, was.z)), eyeAt = toOwn(from, eye);
    // Under the works' stone is no place to come down.
    const stone = stoneAt(record().stone, to);
    if (roomAt(at) === 'works' && Math.abs(at.x - stone.x) < BESIDE_M && Math.abs(at.z - stone.z) < BESIDE_M) {
      const x = stone.x - Math.sign(stone.x || 1) * (BESIDE_M + 0.05); // on the room's side of it
      eyeAt.x += x - at.x; at.x = x;
    }
    const ground = toCopy(to, { x: at.x, z: at.z, n: floorUnder(to, at) }).h;
    const seen = toCopy(to, at);
    const h = calm() ? ground + 0.97 : Math.max(ground + 0.97, seen.h - EYE_HEIGHT_M);
    const w = world({ x: seen.x, h, z: seen.z });
    placeBody(physics, player, w);
    leaveTravel();
    turnView(camera, axis());
    const view = world(toCopy(to, eyeAt));
    if (calm()) { camera.rotation.z = 0; camera.position.set(w.x, w.y + EYE_HEIGHT_M, w.z); }
    else { roll = { at: now(), side: rollSide(camera) }; camera.position.set(view.x, view.y, view.z); }
    camera.updateMatrixWorld();
    show?.(to);
  };

  /** The stone as it is drawn now, in the copy this browser's player is in: rolling, falling after a turn, or at rest. */
  function stone(): Own & { fallen: boolean } {
    const { copy } = near(me(), 110) && site() ? mine() : { copy: 'up' as Copy };
    const rest = stoneAt(record().stone, copy), t = now();
    const k = Math.min(1, (t - pushedAt) / SLIDE_MS);
    if (stoneFrom && k < 1) { const e = k * k * (3 - 2 * k); return { x: stoneFrom.x + (rest.x - stoneFrom.x) * e, n: rest.n, z: stoneFrom.z + (rest.z - stoneFrom.z) * e, fallen: true }; }
    const top = stoneAt(record().stone, otherCopy(copy)).n, s = Math.max(0, (t - turnedAt - 120) / 1000), drop = 0.5 * FALL * s * s;
    if (drop >= Math.abs(top - rest.n)) return { ...rest, fallen: true };
    return { ...rest, n: top + Math.sign(rest.n - top) * drop, fallen: false };
  }

  type Here = { copy: Copy; at: Own; room: string | null };
  /** The fight, in the browser that runs the tortoise. */
  function fight(e: Keeper, inside: Here[], inHall: Here[]) {
    const t = now();
    if (!inside.length) { hurt = e.again ? Infinity : e.health; remove(e); return; }
    if (!inHall.length) return;
    // The hall it lies in is the hall they stand in, whichever way up they came.
    const p = ownOf(e.position);
    // The hatch in its floor is open while a friend is still in the works under it: a step into that, and it would be out of everybody's reach.
    if (p.at.n > ROOMS.hall.n[1] + 1) { setDown(e, inHall[0].copy, KEEPER, e.rotation); return; }
    if (!inHall.some((q) => q.copy === p.copy)) { setDown(e, inHall[0].copy, { x: p.at.x, z: p.at.z }, e.rotation); return; }
    if (e.missionAsleep) {
      holdGreat(e, t + 1200);
      if (inHall.some((q) => Math.hypot(q.at.x - p.at.x, q.at.z - p.at.z) < SLABBACK.wakeM && q.copy === p.copy && Math.abs(q.at.n - p.at.n) < 3)) {
        e.missionAsleep = false;
        holdGreat(e, t + 3000); // it is filmed getting up
        getState().playSpatialSound?.('tortoiseWake', [e.position.x, e.position.y, e.position.z], 1, 50);
      }
      return;
    }
    if (!e.crusted && !overUntil) overUntil = t + 2500; // it lay on its back when its last browser let it go
    if (overUntil && t > overUntil) { overUntil = 0; e.crusted = true; stompAt = t + SLABBACK.landsMs; holdGreat(e, t + SLABBACK.riseMs); }
    if (stompAt && t > stompAt) {
      stompAt = 0;
      Object.assign(e, { waveAt: t, waveX: e.position.x, waveZ: e.position.z });
      getState().playSpatialSound?.('tortoiseStomp', [e.position.x, e.position.y, e.position.z], 1, 60);
      getState().triggerCameraShake?.(1.6);
    }
    e.speed = 1.5 + 0.7 * (1 - e.health / e.maxHealth);
  }

  /** The tortoise, on the hall's floor of `copy`. */
  function lay(copy: Copy, tag: Partial<Mob>) {
    kit.place('moss_brute', toCopy(copy, { ...KEEPER, n: copy === 'up' ? ROOMS.hall.n[1] : 0 }), { keeper: true, missionBody: true, crusted: true, npcName: 'The Slabback', nameKey: 'mission.tower.card.keeper', speed: 1.5, missionStandoff: SLABBACK.standsM, ...tag });
    overUntil = 0;
    stompAt = 0;
  }
  /** The Slabback again, once the game is won (missions/rematch.ts): its stone stands in the hall, whichever way up that is. */
  const rematch: Rematch = {
    name: 'mission.tower.card.keeper',
    at() {
      if (!site() || !near(me(), 110)) return null;
      const { copy } = mine();
      return place(copy, { x: 4.4, z: 5, n: ROOMS.hall.n[copy === 'up' ? 1 : 0] });
    },
    live: () => !!keeper(),
    start(tier) {
      const who = players().find((p) => p.alive && near(p, REACH_M) && roomAt(ownOf(p).at) === 'hall');
      lay(who ? ownOf(who).copy : 'down', { again: tier, ...slabTag(getState(), tier), staggerUntil: now() + 3000, downUntil: now() + 3000 });
    },
  };

  /** The tortoise is as solid as it looks: whoever its shell comes against is pushed out of its way. */
  function shove(copy: Copy, dt: number) {
    const e = keeper();
    if (!e) return;
    e.bodySize ??= SHELL;
    const m = me(), feet = m.y - EYE_HEIGHT_M - 0.9 - (e.position.y - 0.5);
    if (ownOf(e.position).copy !== copy || feet > SLABBACK.tallM || feet < -1) return;
    const dx = m.x - e.position.x, dz = m.z - e.position.z, d = Math.hypot(dx, dz), deep = SLABBACK.shellM + 0.4 - d;
    if (deep > 0) nudge({ x: d > 0.05 ? dx / d : 1, z: d > 0.05 ? dz / d : 0 }, deep, dt);
  }
  /** Push this browser's player along `dir`, `deep` metres to go. A shove dies away at 8 a second (player/stride.ts), so this much a frame holds its speed. */
  const nudge = (dir: { x: number; z: number }, deep: number, dt: number) => {
    const by = Math.min(11, 2 + deep * 14) * (1 - Math.exp(-8 * dt));
    getState().playerRigidBodyRef?.current?.applyImpulse?.({ x: dir.x * by, y: 0, z: dir.z * by });
  };

  /** Whoever a friend rolls the works' stone at is pushed along before it or out beside it, whichever is nearer, and not back the way it came. */
  function clearOfStone(copy: Copy, at: Own, foot: number, dt: number) {
    const c = stoneAt(record().stone, copy), dx = at.x - c.x, dz = at.z - c.z;
    if (Math.abs(dx) >= IN_STONE_M || Math.abs(dz) >= IN_STONE_M || Math.abs(foot - ROOMS.works.n[copy === 'up' ? 1 : 0]) > STONE_SIZE - 0.1) return;
    let way = { x: 0, z: 0 }, least = Infinity;
    for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const deep = BESIDE_M - dx * x - dz * z, came = stoneFrom && (stoneFrom.x - c.x) * x + (stoneFrom.z - c.z) * z > 0.1;
      if (deep < least && !came) { least = deep; way = { x, z }; }
    }
    const a = place(copy, at), b = place(copy, { ...at, x: at.x + way.x, z: at.z + way.z });
    nudge({ x: b.x - a.x, z: b.z - a.z }, least, dt);
  }

  /** The wave of the tortoise's landing as it runs, or null: read off its own fields, which every browser holds. */
  function wave() {
    const e = keeper();
    if (!e?.waveAt) return null;
    const r = ((now() - e.waveAt) / 1000) * SLABBACK.waveMps;
    return r >= 0 && r < SLABBACK.waveReach ? { x: e.waveX ?? 0, y: e.position.y - 0.5, z: e.waveZ ?? 0, t: e.waveAt, r, k: r / SLABBACK.waveReach, copy: ownOf(e.position).copy, hurts: e.damage * SLABBACK.waveHurt } : null;
  }

  return {
    id, site, world, local: kit.local, record, ask, changed: kit.changed, keeper, body, awake, shut, mine, place, stone, wave,
    turnedAt: () => turnedAt, sandMs, struck: () => struck,
    rematch,
    middle: () => { const s = site(); return s ? { x: s.x, z: s.z } : null; },
    goal(): Line | null {
      const r = record(), m = near(me(), REACH_M) ? mine() : null, room = m && roomAt(m.at);
      if (m && chestNear(m)) return 'mission.open';
      if (r.done && awake()) return room === 'hall' ? 'mission.tower.go.keeper' : null;
      if (r.done) return room === 'hall' ? (m!.copy === 'up' ? 'mission.tower.go.out' : 'mission.tower.go.last') : null;
      if (room === 'hall' && !r.keeper && !awake()) return 'mission.tower.go.wake';
      return objective(r, room, m?.copy ?? 'up');
    },
    leaving() { return record().done && !awake() && this.goal() !== null; },
    /** How the scene shows a copy, so a turn moves the picture in the same frame as the player. */
    stage(how: ((copy: Copy) => void) | null) { show = how; },

    struckBySpell(p: Xyz) {
      if (!near(p, REACH_M)) return false;
      const { copy, at } = ownOf(p);
      if (!roomAt(at)) return false;
      const glass = glassBy(at, 0.95);
      return !!glass && strike(glass, copy);
    },
    bellAhead(at: Xyz, dir: Xyz) { return aimed(at, dir) !== null; },
    swing(at: Xyz, dir: Xyz) {
      const a = aimed(at, dir);
      if (!a) return false;
      return a.glass ? strike(a.glass, a.copy) : push(a.at, a.copy, a.dir);
    },
    clang(mob: Keeper, source?: DamageSource) {
      if (mob.mission !== id || (source !== undefined && !isPlayersBlow(source))) return;
      const t = now();
      if (t - (mob.clangAt || 0) < 400) return;
      mob.clangAt = t;
      if (mob.missionAsleep) mob.missionAsleep = false;
      getState().playSpatialSound?.('clang', [mob.position.x, mob.position.y, mob.position.z], 0.8, 24);
      kit.say('mission.tower.said.shell');
    },
    use() {
      if (!near(me(), REACH_M)) return false;
      const m = mine();
      if (chestNear(m)) return ask('treasure');
      const room = roomAt(m.at);
      if (!room) return false;
      const glass = glassBy(m.at, USE_M - 0.6);
      if (glass) return strike(glass, m.copy);
      return room === 'works' && push(m.at, m.copy);
    },
    offer() {
      if (!near(me(), REACH_M)) return null;
      const m = mine();
      if (chestNear(m)) return 'act.chest';
      return roomAt(m.at) && glassBy(m.at, USE_M - 0.6) ? 'act.glass' : null;
    },
    /** The holes are 3 m wide, and at a run nobody falls far in that. */
    dropsAt(p: Xyz) {
      if (!near(p, REACH_M)) return false;
      const { copy, at } = ownOf(p);
      return copy === 'down' && (Object.keys(HATCHES) as (keyof typeof HATCHES)[]).some((h) => {
        const v = HATCHES[h];
        return between(at.x, v.x, -LIP_M) && between(at.z, v.z, -LIP_M) && between(at.n, v.n, 1) && (h === 'attic' || !shut(h));
      });
    },
    /** Nothing a player sets down stays put in a tower that turns (world/placeAtHit.js). */
    sheds(x: number, y: number, z: number) {
      if (!near({ x, z }, REACH_M)) return false;
      const p = ownOf({ x: x + 0.5, y: y + 0.5, z: z + 0.5 }).at;
      return roomAt(p) !== null && (Math.abs(p.z) < ROOMS.hall.a || inAlcove(p, 0.5));
    },
    riseAt(fell: Xyz) {
      const s = site();
      if (!s || !record().seen || !near(fell, 22) || (ownOf(fell).copy === 'up' && !roomAt(ownOf(fell).at))) return null;
      const w = world({ x: 0, h: 0, z: RISE_Z });
      return { kind: 'mission', x: w.x, z: w.z, y: w.y };
    },
    mark(): CompassMark | null {
      if (!site() || record().done) return null;
      const door = world({ x: 0, h: 0, z: ENTRY.z[1] }), at = { x: door.x, z: door.z, key: 'compass.tower', hideWithin: 3 } as const;
      const room = near(me(), REACH_M) && roomAt(mine().at);
      return room ? kit.mark(at, this.goal(), (goal) => { const p = whereOf(goal, room, mine().copy); return p && toCopy(mine().copy, p); }) : at;
    },
    killed(e: Keeper) { if (e?.mission !== id || !e.keeper) return; if (e.again) kit.beaten(); else ask('keeper'); },

    tick() {
      if (!site()) return;
      kit.calls('towerCalls', { x: 0, h: 30, z: RISE_Z }, 0.6);
      const r = record(), t = now(), leads = leadsWorld();
      if (leads) kit.hearOfIt();
      const film = roll || carry ? null : films.find((f) => t >= f.at);
      if (film) { films = films.filter((f) => f !== film); film.roll(); }
      const up = awake();
      const again = keeper()?.again ?? 0;
      if ((slept || again > called) && up && kit.here() && roomAt(mine().at) === 'hall') later(0, seeKeeper);
      called = again;
      slept = !!keeper()?.missionAsleep;
      const all = players().filter((p) => p.alive && near(p, 110));
      const e = keeper();
      if (!all.length) { if (e && leads) { hurt = Infinity; kit.sweep(() => true); } return; }
      const inside = all.filter((p) => near(p, REACH_M)).map((p) => ownOf(p)).map((p) => ({ ...p, room: roomAt(p.at) }));
      const inHall = inside.filter((p) => p.room === 'hall');
      if (e && !e.remote) fight(e, inside, inHall);
      else if (e) hurt = e.health; // the friend whose browser runs it may leave, and it comes back as hurt as it was
      if (!leads) return;
      if (!r.seen && inside.some((p) => p.room === 'attic')) ask('seen');
      if (!r.works && stoneHome(r) && inside.some((p) => p.copy === 'down')) { pressAt ??= t; if (t - Math.max(pressAt, turnedAt) > 700) ask('works'); }
      // Whoever is in the hall came by its hatch, whatever a save says: nobody is to be shut in it.
      if (!r.works && inHall.length) ask('works');
      if (!record().works || r.keeper || !inHall.length) return;
      ask('hall');
      if (!e) {
        const tag = slabTag(getState());
        lay(inHall[0].copy, { ...tag, missionAsleep: true, health: Math.min(hurt, tag.health!), staggerUntil: t + 1500, downUntil: t + 1500 });
      }
    },

    /** The head of the frame, before the lights, the player and the picture: a turn heard of is made here. */
    before(stage: Stage) {
      const t = now(), veil = { full: 0, edge: 0 };
      if (carry && (!calm() || dimAt === null || t - carry.at >= DIM_MS)) over(stage);
      if (dimAt !== null) {
        const d = t - dimAt;
        veil.full = d < DIM_MS ? d / DIM_MS : Math.max(0, 1 - (d - DIM_MS - 60) / CLEAR_MS);
        if (d > DIM_MS + 60 + CLEAR_MS) dimAt = null;
      }
      if (roll) {
        const left = rollLeft(t - roll.at, roll.side);
        stage.camera.rotation.order = 'YXZ';
        stage.camera.rotation.z = left ?? 0;
        // The player's loop leaves the view's roll alone while this holds it (player/view.ts).
        stage.camera.userData.rolling = left !== null;
        veil.edge = Math.sin(Math.min(1, (t - roll.at) / ROLL_MS) * Math.PI);
        if (left === null) { roll = null; veil.edge = 0; }
      }
      return veil;
    },

    /** The rest of the frame: the ground this browser's player stands on, and what falls on them. */
    frame() {
      if (!near(me(), REACH_M)) return;
      const t = now(), { copy, at } = mine(), room = roomAt(at), s = getState(), dt = Math.min(0.05, Math.max(0, (t - framedAt) / 1000));
      framedAt = t;
      const down = copy === 'up' ? 1 : -1, foot = at.n + down * (EYE_HEIGHT_M + 0.9);
      if (room === 'library' && copy === 'up') {
        if (!record().library && Math.abs(foot - PLATE.n) < 0.5 && Math.hypot(at.x - PLATE.x, at.z - PLATE.z) < PLATE.radius) ask('library');
        if (Math.abs(foot - THORNS.n) < 0.45 && between(at.x, THORNS.x) && between(at.z, THORNS.z) && t - thornAt > THORN_REST_MS && s.isAlive !== false) {
          thornAt = t;
          const w = place(copy, at), out = place(copy, { ...at, z: at.z + 1 });
          s.damagePlayer?.(THORN_DAMAGE, 'Thorns', w, 'tower-thorns');
          s.playerRigidBodyRef?.current?.applyImpulse?.({ x: (out.x - w.x) * 15, y: 7, z: (out.z - w.z) * 15 });
          kit.say('mission.tower.said.thorns');
        }
      }
      const fell = stone().fallen;
      if (!landed && fell) {
        landed = true;
        if (room === 'works') {
          const c = stoneAt(record().stone, copy);
          sound('stoneLand', c, 1, 50);
          s.triggerCameraShake?.(1.2);
          if (Math.abs(at.x - c.x) < 1.25 && Math.abs(at.z - c.z) < 1.25 && Math.abs(foot - c.n) < 1.6) {
            const w = place(copy, at), out = place(copy, { ...at, x: at.x - Math.sign(c.x) });
            s.damagePlayer?.(CRUSH_DAMAGE, 'The rolling stone', w, 'tower-stone');
            s.playerRigidBodyRef?.current?.applyImpulse?.({ x: (out.x - w.x) * 16, y: 5, z: (out.z - w.z) * 16 });
          }
        }
      }
      if (room === 'hall') shove(copy, dt);
      if (room === 'works') clearOfStone(copy, at, foot, dt);
      const w = wave(), ranFrom = w && w.t === waveRan.t ? waveRan.r : 0;
      if (w) waveRan = { t: w.t, r: w.r };
      if (w && room === 'hall' && w.copy === copy && waveHit !== w.t) {
        const m = me(), far = Math.hypot(m.x - w.x, m.z - w.z), over_ = m.y - EYE_HEIGHT_M - 0.9 - w.y;
        if (far > ranFrom - 0.45 && far < w.r + 0.45 && over_ < 0.55 && over_ > -1) { waveHit = w.t; s.damagePlayer?.(Math.round(w.hurts), 'The Slabback', w, `wave:${body()?.id}`); }
      }
    },

    reset() {
      carry = null; roll = null; turnedAt = ledAt = pushedAt = thornAt = -Infinity; dimAt = null; stoneFrom = null; landed = true; waveHit = null; overUntil = stompAt = 0; hurt = Infinity; pressAt = null; films = []; slept = skySeen = false; called = 0;
      struck = { id: '', at: -Infinity };
      kit.reset();
    },
  };

  /** What a blow from `at` along `dir` meets of the tower's: a glass or the stone. */
  function aimed(at: Xyz, dir: Xyz): { glass: string | null; copy: Copy; at: Own; dir: Own } | null {
    if (!near(at, REACH_M)) return null;
    const p = ownOf(at), d = kit.localDir(dir), own = { x: p.copy === 'up' ? -d.x : d.x, n: p.copy === 'up' ? -d.h : d.h, z: d.z };
    const room = roomAt(p.at);
    if (!room) return null;
    const glass = glassBy(p.at, 4, own);
    if (glass) return { glass, copy: p.copy, at: p.at, dir: own };
    if (room !== 'works') return null;
    const c = stoneAt(record().stone, p.copy), dx = c.x - p.at.x, dz = c.z - p.at.z;
    const ahead = (dx * own.x + dz * own.z) / ((Math.hypot(dx, dz) || 1) * (Math.hypot(own.x, own.z) || 1)) > 0.5;
    return ahead && Math.max(Math.abs(dx), Math.abs(dz)) < STONE_SIZE / 2 + 1.9 && Math.abs(p.at.n - c.n) < 1.6 ? { glass: null, copy: p.copy, at: p.at, dir: own } : null;
  }
}
