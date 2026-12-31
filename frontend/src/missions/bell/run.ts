// run.ts — the Sunken Bell in the running game: it holds the water, hears the bells and the Toll, places the hall's
// guardians and opens its doors. The story's record is the store's `missions.bell` (missions/bell/rules.ts moves it); what
// is here beside it is only what this browser is showing, and starts again from the record on a load.
//
// FRIENDS (.claude/rules/coop.md): a blow on a bell, a Toll and an opened chest are requests the world's leader answers
// (net/role.ts act); only the leader places and removes guardians; every browser hears of a change from the record itself
// (`changed`), shows it, and pays its own player.
import type { DamageSource } from '../../GameMethods.ts';
import type { Mob } from '../../ecs/entity.ts';
import type { GameState } from '../../store/gameState.ts';
import type { Flat, Point } from '../../types/place.ts';
import type { BuiltSite, Local, MissionDeps, MissionKit, Rematch } from '../types.ts';
import { FRESH, objective, sanitize, step, type BellEvent, type BellStory } from './rules.ts';
import {
  BARRED, BELLS, GRATE, GREAT_BELL, HALL_Z, HIGH, LAND_H, MID, PLUG, POWER_CHEST, TIDES, TREASURE, WATER, WELL_FACE, bellPlan, type BellKey,
} from './plan.ts';
import { AIR, UNTOUCHED, cellAt, planCell } from '../blueprint.ts';
import { missionKit } from '../kit.ts';
import { hasPower } from '../powers.ts';
import { toWorld } from '../sites.ts';
import { BLOCK_ID } from '../../world/blockIds.js';
import { WARDEN, crackCrust, wardenFrame, wardenTag } from './warden.ts';
import { ringSeen } from '../thrown.ts';
import { NOTE } from '../../powers/notes.ts';
import { aside } from '../../powers/stage.ts';
import { holdGreat } from '../../game/greatOnes.ts';
import { act as request, leadsWorld, onAct } from '../../net/role.js';
import { me, players } from '../../net/players.js';
import type { Line } from '../../i18n/i18n.ts';

/** The Toll: how far its ring reaches, metres, what it does to what stands in it, and how long before a heavy rings again
 *  (a ring at every heavy would hold a whole siege still). */
export const TOLL = Object.freeze({ reach: 6.5, damage: 14, staggerMs: 1400, everyMs: 3500 });
/** How fast the water comes and goes, metres a second, and how fast it leaves for good. */
const FLOW_MPS = 2.6;
const DRAIN_MPS = 3.4;
/** A bell rung again within this rings nothing more. */
const BELL_REST_MS = 700;
/** How long a spell is on its way from the barred room to the low bell. */
const FLIES_MS = 350;
const USE_M = 3.2;
const DRY = -5;
/** How long after the first night the bell is first heard: the words about the ring are read first. */
const FIRST_TOLL_MS = 5000;
/** The hall's floor guard, once the water is out: where they stand. */
const GUARD = Object.freeze([['zombie', 4.5, -25.5], ['zombie', -3.5, -14.5], ['skeleton', 6.5, -14.5]] as const);
/** Where the Warden breaks out of the silt: in sight of whoever stands at the great bell. */
export const RISE = Object.freeze({ x: -4.5, h: 0, z: HALL_Z + 1.5 });
export const REWARD = Object.freeze({ power: { xp: 120 }, warden: { xp: 150 }, treasure: { xp: 300, coins: 150, item: 'Iron Sword' } } as const);

/** The Warden is this long out of its hall, ms, before it is put back. */
const OUT_MS = 1200;

/** Whether a local point is in the rooms or the way down to them, dug out or not: low ground beside them is neither. */
const inRooms = (p: Local) => cellAt(bellPlan(), p) !== UNTOUCHED;
const inBox = (v: { readonly x: readonly number[]; readonly z: readonly number[] }, p: Flat) => p.x >= v.x[0] && p.x < v.x[1] && p.z >= v.z[0] && p.z < v.z[1];
const BELL_KEYS = Object.keys(BELLS) as BellKey[];

type Game = Pick<GameState, 'missions' | 'missionHere'> & Partial<Pick<GameState,
  'worldBlocks' | 'setWorldBlocks' | 'isDay' | 'hearthLit' | 'level' | 'addNotification' | 'playSpatialSound' | 'triggerCameraShake' | 'damagePlayer'>>;
export type BellRun = ReturnType<typeof makeBell>;

export function makeBell(deps: MissionDeps<Game>) {
  const { getState, methods, mobs, now, deny } = deps;
  const id = 'bell';
  const kit: MissionKit<BellStory, BuiltSite, BellEvent> = missionKit(id, { sanitize, step, fresh: FRESH, leads: ['heard', 'seen', 'warden'] }, deps, changedTo);
  const { site, record, local, world, near, ask, sound, say, card, pay, mine, sweep } = kit;
  let face: number | null = null; // the water's face now, metres over the floor: on its way to the tide's mark
  let guarded = false;
  let wardenAt = 0, outAt = 0; // when it rises, and since when it is out of its hall
  let lastToll = -Infinity;
  let framedAt = -Infinity, tickedAt = 0;
  /** When a spell left this player's hand for the low bell, or null. */
  let aimedAt: number | null = null;
  const rungAt = { mid: -Infinity, high: -Infinity, low: -Infinity, great: -Infinity };
  // What the scene draws and this page alone sees: a bell's swing, the crust's burst.
  // `shed` is when the great bell threw off its coral, `rise` when the Warden breaks out of the silt.
  const fx = { shed: -1, rise: -1 };
  let riseHeard = true; // whether this browser's player has heard the Warden break out
  let waveHit: number | null = null; // the wave that has already hit this browser's player

  const target = () => (record().tolled ? DRY : TIDES[record().tide]);
  /** The water's face on its way to the tide's mark, `dt` seconds on. */
  const flow = (dt: number) => {
    const to = target();
    if (face === null) face = to;
    const rate = (record().tolled ? DRAIN_MPS : FLOW_MPS) * dt;
    face += Math.max(-rate, Math.min(rate, to - face));
  };

  /** Whether a way through the sand plug stands open, floor to lintel or any one lane of it. */
  let dugFor: Game['worldBlocks'] | null = null, dugIs = false;
  const dug = () => {
    const blocks = getState().worldBlocks;
    if (blocks === dugFor) return dugIs;
    dugFor = blocks;
    dugIs = false;
    for (let h = PLUG.h[0]; h <= PLUG.h[1] && !dugIs; h++) {
      for (let z = PLUG.z[0]; z <= PLUG.z[1] && !dugIs; z++) {
        dugIs = true;
        for (let x = PLUG.x[0]; x <= PLUG.x[1]; x++) {
          const w = world({ x: x + 0.5, h, z: z + 0.5 });
          if (blocks?.get(`${Math.floor(w.x)}_${w.y}_${Math.floor(w.z)}`) !== 0) { dugIs = false; break; }
        }
      }
    }
    return dugIs;
  };

  /** The record moved, here or on the leader: show it, and pay this browser's own player for what they were there for. */
  function changedTo(before: BellStory, after: BellStory) {
    if (after.heard && !before.heard && !after.seen) distantToll();
    for (const event of ['seen', 'power', 'tolled', 'warden', 'done'] as const) if (after[event] && !before[event]) happened(event);
    if (after.tide !== before.tide && !after.tolled) {
      sound('tideTurn', { x: 0, h: 4, z: HALL_Z }, 1, 60);
      say((['mission.bell.said.low', 'mission.bell.said.mid', 'mission.bell.said.high'] as const)[after.tide]);
      if (after.tide > before.tide) sweep((e) => !e.warden); // the water takes the hall's guard away
    }
  }

  const distantToll = () => {
    const s = getState(), c = site(), p = me();
    if (!c) return;
    kit.announce();
    const d = Math.hypot(c.x - p.x, c.z - p.z) || 1, k = Math.min(1, 30 / d);
    s.playSpatialSound?.('greatBell', [p.x + (c.x - p.x) * k, p.y - 6, p.z + (c.z - p.z) * k], 0.8, 60);
  };

  /** Whether a player at `m`, this browser's own when none is given, is down in the rooms. */
  const inHall = (m: Point = me()) => { const p = local(m.x, m.y, m.z); return near(m, 60) && p.h < LAND_H - 6 && p.z < -8 && inRooms(p); };

  function happened(event: 'seen' | 'power' | 'tolled' | 'warden' | 'done') {
    if (event === 'seen') card('mission.bell.card.seen');
    if (event === 'power') { pay(REWARD.power); sound('missionWon', POWER_CHEST); card('mission.bell.card.power'); if (inHall()) kit.unveil(POWER_CHEST, 'mission.bell.card.power', -Math.PI / 2); }
    if (event === 'tolled') {
      rungAt.great = now();
      sound('greatBell', GREAT_BELL.at, 1, 120);
      sound('tideTurn', { x: 0, h: 4, z: HALL_Z }, 0.7, 80);
      if (kit.here()) getState().triggerCameraShake?.(2.4);
      card('mission.bell.card.warden');
      wardenAt = now() + WARDEN.wakeMs;
      fx.shed = now();
      fx.rise = wardenAt - 250;
      riseHeard = !kit.here();
      // The bell from under it as its shell breaks, then the floor it woke.
      if (inHall()) {
        kit.film([
          { from: { x: 6, h: 3.6, z: HALL_Z + 6 }, to: { x: 5.2, h: 2.4, z: HALL_Z + 5 }, look: { ...GREAT_BELL.at, h: 7.6 }, ms: WARDEN.wakeMs - 250 },
          { from: { x: 1.6, h: 2.6, z: HALL_Z + 3.6 }, to: { x: -0.8, h: 0.8, z: HALL_Z + 3.4 }, look: { ...RISE, h: 0.9 }, lookTo: { ...RISE, h: 2 }, ms: 3000, title: 'rematch.bell' },
        ]);
      }
    }
    if (event === 'warden') { pay(REWARD.warden); sound('gateOpen', { x: 0.5, h: 2, z: HALL_Z - 10 }, 1, 60); say('mission.bell.said.gate'); }
    if (event === 'done') { pay(REWARD.treasure); sound('missionWon', TREASURE); card('mission.bell.card.done'); if (inHall()) kit.unveil(TREASURE, 'mission.bell.card.done'); }
  }

  const warden = kit.boss;
  /** It has the stair to walk up like anyone, after whoever fled or fell, and stood in the meadow then with its hall empty. Out there it goes back
   *  into the silt, and rises where it first rose, as hurt as it was. Whoever runs it sees to that (net/mobSync.ts). */
  function keptIn(e: Mob | null, t: number) {
    if (!e || e.remote || inHall(e.position)) { outAt = 0; return; }
    if (!outAt) outAt = t;
    if (t - outAt < OUT_MS) return;
    const w = world({ ...RISE, h: 0.5 });
    outAt = 0;
    e.position.set(w.x, w.y, w.z);
    Object.assign(e, { slide: null, knockback: null, snapSync: true, setDownAt: t, staggerUntil: t + 2600, downUntil: t + 2600 });
    sound('roar', { ...RISE, h: 2 }, 0.62, 90);
  }

  /** Ring the tide bell `key`, struck now. */
  const ring = (key: BellKey) => {
    const t = now();
    if (t - rungAt[key] < BELL_REST_MS) return true;
    rungAt[key] = t;
    sound('tideBell', BELLS[key].at, { mid: 1, high: 1.26, low: 0.75 }[key], 60);
    ask('ring', key);
    return true;
  };

  /** The Toll, from `at` (world): every bell, crust and creature its ring reaches. */
  const toll = (at: Point) => {
    const t = now();
    if (t - lastToll < TOLL.everyMs) return false;
    lastToll = t;
    ringSeen(at, t);
    aside(() => [NOTE.toll, at.x, at.y, at.z]); // friends see and hear it from where it was rung
    const s = getState();
    s.playSpatialSound?.('toll', [at.x, at.y, at.z], 1, 40);
    s.triggerCameraShake?.(1.2);
    for (const e of [...mobs()]) {
      if (!(e.health > 0) || e.passive || e.isAlly || e.type === 'villager') continue;
      if (Math.hypot(e.position.x - at.x, e.position.y - at.y, e.position.z - at.z) > TOLL.reach) continue;
      if (e.crusted) { if (e.mission === id) request('missions.bell.crack'); continue; } // another mission's keeper only its own trick opens
      methods.damageMob?.(e.id, TOLL.damage, 'arcane', 'player');
      e.staggerUntil = Math.max(e.staggerUntil || 0, t + TOLL.staggerMs);
      e.windupUntil = 0;
    }
    if (!site() || !near(at, 60)) return true;
    const p = local(at.x, at.y, at.z);
    const reach = (b: Local, more = 0) => Math.hypot(b.x - p.x, b.h - p.h, b.z - p.z) <= TOLL.reach + more;
    for (const key of BELL_KEYS) if (key !== 'low' && reach(BELLS[key].at)) ring(key);
    crackWalls(p);
    if (reach({ ...GREAT_BELL.at, h: GREAT_BELL.at.h + 1.5 }, 0.5) && !ask('toll')) {
      rungAt.great = t;
      sound('greatBell', GREAT_BELL.at, 1, 120);
    }
    return true;
  };

  /** A Toll rang by the Warden: its crust is the leader's to crack, and to grow back. */
  onAct('missions.bell.crack', (_, by) => {
    const e = warden(), t = now();
    // The ring reached it on the screen of whoever rang it; here either may stand a stride from where they did.
    if (!e || Math.hypot(e.position.x - by.x, e.position.z - by.z) > TOLL.reach + 4 || !crackCrust(e, t)) return;
    holdGreat(e, t + TOLL.staggerMs);
  });

  /** Break the crusted stone round a local point, by the same edit a pick makes, so the save holds the hole. */
  const crackWalls = (p: Local) => {
    const plan = bellPlan();
    const s = getState();
    const cells: Point[] = [];
    const r = Math.ceil(TOLL.reach);
    for (let h = Math.floor(p.h) - r; h <= p.h + r; h++) {
      for (let z = Math.floor(p.z) - r; z <= p.z + r; z++) {
        for (let x = Math.floor(p.x) - r; x <= p.x + r; x++) {
          if (planCell(plan, x, h, z) !== BLOCK_ID.crackstone) continue;
          if (Math.hypot(x + 0.5 - p.x, h + 0.5 - p.h, z + 0.5 - p.z) > TOLL.reach) continue;
          const w = world({ x: x + 0.5, h, z: z + 0.5 });
          const cell = { x: Math.floor(w.x), y: w.y, z: Math.floor(w.z) };
          if (!s.worldBlocks?.has(`${cell.x}_${cell.y}_${cell.z}`)) cells.push(cell);
        }
      }
    }
    if (!cells.length || !methods.editCells) return;
    // The whole wall goes with any of it: a hole at head height is no door.
    methods.editCells({ blockType: 0, cells }, (applied, recordable = applied) => {
      if (!applied.length) return;
      const blocks = new Map(getState().worldBlocks);
      for (const i of recordable) blocks.set(`${cells[i].x}_${cells[i].y}_${cells[i].z}`, 0);
      getState().setWorldBlocks?.(blocks);
      getState().playSpatialSound?.('crustCrack', [cells[0].x, cells[0].y, cells[0].z], 0.8, 30);
    });
  };

  /** The tide bell a swing from `at` along `dir` would strike, by name, or null. */
  const bellAhead = (at: Point, dir: Point): BellKey | null => {
    if (!near(at, 60)) return null;
    const p = local(at.x, at.y, at.z);
    const d = kit.localDir(dir);
    for (const key of BELL_KEYS) {
      const b = BELLS[key].at;
      const dx = b.x - p.x, dh = b.h - p.h - 0.6, dz = b.z - p.z;
      const far = Math.hypot(dx, dh, dz);
      if (far <= 4.5 && (dx * d.x + dh * d.h + dz * d.z) / (far || 1) > 0.6) return key;
    }
    return null;
  };

  /** The chest the player can open from where they stand, as the event that opens it, or null. */
  const chestNear = (): 'power' | 'treasure' | null => {
    const at = me();
    if (!near(at, 60)) return null;
    const p = local(at.x, at.y, at.z), r = record();
    if (cellAt(bellPlan(), p) !== AIR) return null; // in the rock beside the room: the wall is between
    const by = (c: Local) => Math.hypot(c.x - p.x, c.h + 0.6 - p.h, c.z - p.z) < USE_M;
    if (!r.power && by(POWER_CHEST)) return 'power';
    return r.warden && !r.done && by(TREASURE) ? 'treasure' : null;
  };

  /** Where the step `goal` is done, for a player who has not found it (missions/guide.ts). */
  const whereOf = (goal: Line) => {
    const at = me(), p = local(at.x, at.y, at.z);
    switch (goal) {
      case 'mission.bell.go.ring': return BELLS.mid.at;
      case 'mission.bell.go.bars': return { x: -15, z: HALL_Z - 1.5 };
      case 'mission.bell.go.plug': return { x: PLUG.x[0], z: HALL_Z + 0.5 };
      case 'mission.bell.go.rise': return { x: 13.5, z: HALL_Z + 0.5 };
      case 'mission.bell.go.toll': return p.x > 9.5 ? { x: 10, z: HALL_Z + 0.5 } : { x: 0.5, z: HALL_Z + 5 };
      case 'mission.bell.go.treasure': return TREASURE;
      default: return null;
    }
  };

  /** Which water a local point is in, as its face over the floor, or null. */
  const faceIn = (p: Local): number | null => {
    const f = face ?? target();
    if (p.h > LAND_H + 3 || p.h < -1.5) return null;
    // The well stands full whatever the tide; under its grate there is water only once the grate has gone.
    if (inBox(WATER.well, p) && (record().done || p.h > GRATE.h)) return WELL_FACE;
    if (f <= 0) return null;
    if (inBox(WATER.hall, p)) return f;
    // The barred room keeps the air under its ceiling, so high water never holds a swimmer against it.
    if (inBox(WATER.west, p)) return f > WATER.west.floor ? Math.min(f, MID + 3.6) : null;
    if (!dug()) return null;
    if (inBox(WATER.shaft, p)) return f;
    return inBox(WATER.shelf, p) && f > HIGH ? f : null;
  };

  /** The Warden again, once the game is won (missions/rematch.ts): its stone stands under the south gallery. */
  const rematch: Rematch = {
    name: 'rematch.bell',
    at: () => (site() ? world({ x: 3.5, h: 0, z: HALL_Z + 4.5 }) : null),
    live: () => !!warden(),
    start: (tier) => {
      kit.place('moss_brute', { x: -3.5, z: HALL_Z - 2.5 }, wardenTag(getState(), players().filter((p) => p.alive && inHall(p)), now(), tier));
      sound('greatBell', GREAT_BELL.at, 1, 120);
    },
  };

  return {
    id, fx, rematch, ask, changed: kit.changed, site, world, local, record, dug, toll,
    face: () => face ?? target(),
    rungAt: (key: BellKey | 'great') => rungAt[key],
    inside: inHall,
    middle: () => { const s = site(); return s ? world({ x: 0, h: 0, z: -18 }) : null; },
    /** What to do next, as a line key, or null when the mission is over. */
    /** Its work is done and they still stand in it: the well is the way up, and a hole in a ceiling is no well to whoever has not swum in one. */
    leaving: () => record().done && inHall(),
    goal(): Line | null {
      if (chestNear()) return 'mission.open';
      if (this.leaving()) return 'mission.bell.go.out';
      const at = me(), p = near(at, 60) ? local(at.x, at.y, at.z) : null;
      return objective(record(), dug(), !!p && (inBox(WATER.shaft, p) || inBox(WATER.shelf, p)));
    },

    waterFace(x: number, y: number, z: number) {
      if (!near({ x, z }, 60)) return null;
      const f = faceIn(local(x, y, z));
      return f === null ? null : world({ x: 0, h: f, z: 0 }).y;
    },

    struckBySpell(p: Point) {
      if (!near(p, 60)) return false;
      const at = local(p.x, p.y, p.z);
      for (const key of BELL_KEYS) {
        const b = BELLS[key].at;
        if (Math.hypot(b.x - at.x, b.h - at.h, b.z - at.z) < 1.25) return ring(key);
      }
      const g = GREAT_BELL;
      const r = Math.hypot(g.at.x - at.x, g.at.z - at.z);
      if (r < g.radius && at.h > g.at.h && at.h < g.at.h + g.height) {
        if (now() - rungAt.great > BELL_REST_MS) { rungAt.great = now(); sound('tideBell', g.at, 0.4, 60); if (!record().tolled) say('mission.bell.said.great'); }
        return true;
      }
      return false;
    },

    bellAhead,

    /** A spell for the low bell is read off where it was aimed: seen from behind the hero it leaves a hand no higher than the
     *  window's sill, and most of them broke on the sill with the mark full on the bell. */
    cast(from: Point, dir: Point) {
      if (!near(from, 60) || now() - rungAt.low < BELL_REST_MS) return;
      const p = local(from.x, from.y, from.z), d = kit.localDir(dir), b = BELLS.low.at;
      if (p.x < BARRED.x[0] || p.x > BARRED.x[1] || p.h < BARRED.h[0] || p.h > BARRED.h[1] || p.z < BARRED.z[0] || p.z > BARRED.z[1]) return;
      const dx = b.x - p.x, dh = b.h - p.h, dz = b.z - p.z, along = dx * d.x + dh * d.h + dz * d.z;
      if (along > 0 && Math.hypot(dx - d.x * along, dh - d.h * along, dz - d.z * along) < 1.6) aimedAt = now();
    },

    swing(at: Point, dir: Point, heavy?: boolean) {
      if (heavy && hasPower('toll', getState()) && toll(at)) return true;
      if (!near(at, 60)) return false;
      const key = bellAhead(at, dir);
      if (key) return ring(key);
      const p = local(at.x, at.y, at.z);
      const g = GREAT_BELL.at;
      if (Math.hypot(g.x - p.x, g.z - p.z) < 5.2 && Math.abs(p.h - g.h - 2) < 5 && !record().tolled) {
        if (now() - rungAt.great > BELL_REST_MS) { rungAt.great = now(); sound('tideBell', g, 0.4, 60); say('mission.bell.said.great'); }
        return true;
      }
      const hit = methods.castBuildRay?.();
      if (hit && hit.toi < 4.5 && methods.mission?.ward(hit.targetedX, hit.targetedY, hit.targetedZ) === 'crack') {
        sound('clang', { x: p.x, h: p.h, z: p.z }, 0.8, 20);
        deny?.('crusted-stone');
        return true;
      }
      return false;
    },

    clang(mob: Mob, source?: DamageSource) {
      // A friend's Toll cracks the crust when the leader answers it, a moment after their blow: it is no slip.
      if (now() - lastToll >= 400) kit.clang(mob, source, 350, 'clang', 'mission.bell.said.crust');
    },

    /** G, or Talk: open the chest beside the player. */
    use() {
      const event = chestNear();
      return !!event && ask(event);
    },
    offer: () => (chestNear() ? 'act.chest' : null),

    riseAt(fell: Point) {
      const s = site();
      if (!s || !record().seen || record().done || !near(fell, 60) || fell.y > s.y - 2 || !inRooms(local(fell.x, fell.y, fell.z))) return null;
      const w = toWorld(s, 0.5, 5.5);
      return { kind: 'mission', x: w.x, z: w.z, y: s.y - 3 };
    },

    mark() {
      const s = site();
      if (s && record().done) { const { x, z } = WATER.well, w = world({ x: (x[0] + x[1]) / 2, h: 0, z: (z[0] + z[1]) / 2 }); return inHall() ? kit.mark({ x: w.x, z: w.z, key: 'compass.bell', hideWithin: 1 }, this.goal(), whereOf) : null; }
      return !s || record().done ? null : kit.mark({ x: s.x, z: s.z, key: 'compass.bell', hideWithin: 10 }, this.goal(), whereOf);
    },

    /** A guardian fell. */
    killed(e: Mob | undefined) { kit.fell(e, 'warden'); },

    /** Four times a second, and only what the world's leader decides: who stands in the hall, and when. */
    tick() {
      if (!site()) return;
      // The water moves on with nobody near enough to draw it: a friend may be waiting on it here.
      const t = now();
      if (aimedAt !== null && t - aimedAt > FLIES_MS) { aimedAt = null; ring('low'); }
      if (t - framedAt > 500) flow(Math.min(1, (t - tickedAt) / 1000));
      tickedAt = t;
      keptIn(warden(), t);
      if (!leadsWorld()) return;
      const s = getState();
      const r = record();
      const all = players();
      kit.hearOfIt(FIRST_TOLL_MS, () => !!s.isDay && s.hearthLit !== false);
      if (!all.some((p) => near(p, 105))) {
        // Nothing of the mission walks while nobody is there; the Warden waits, whole again.
        if (mine().length) sweep(() => true);
        guarded = false;
        return;
      }
      const inside = all.filter((p) => p.alive && inHall(p)).map((p) => local(p.x, p.y, p.z));
      if (inside.length && !r.seen) ask('seen');
      if (r.tide > 0 && !r.tolled) guarded = false;
      const dry = face === null || face < 0.4;
      if (r.low && !r.tolled && r.tide === 0 && dry && !guarded && inside.some((p) => p.z > HALL_Z - 12)) {
        guarded = true;
        for (const [type, x, z] of GUARD) kit.place(type, { x, z }, {});
      }
      const e = warden();
      if (r.tolled && !r.warden && dry && inside.length && now() > wardenAt && !e) {
        kit.place('moss_brute', RISE, { ...wardenTag(s, all.filter((p) => p.alive && inHall(p)), now()), staggerUntil: now() + 2600, downUntil: now() + 2600 });
      }
      if (e) wardenFrame(e, { now: now(), targets: all });
    },

    /** The water's own frame, `dt` world seconds; and the Warden's wave, which this browser's player must be off the ground
     *  to clear. */
    frame(dt: number, feet: Point | null = null) {
      framedAt = now();
      flow(dt);
      kit.hearCrack(warden(), 'crustCrack');
      if (fx.rise > 0 && !riseHeard && now() > fx.rise) {
        riseHeard = true;
        sound('roar', { ...RISE, h: 2 }, 0.62, 90);
        getState().triggerCameraShake?.(2);
      }
      const w = feet && this.wave();
      if (!feet || !w || waveHit === w.t || Math.abs(feet.y - w.y) > 1.2) return;
      const far = Math.hypot(feet.x - w.x, feet.z - w.z);
      if (Math.abs(far - w.r) < 0.45 && feet.y < w.y + 0.55) {
        waveHit = w.t;
        getState().damagePlayer?.(Math.round(w.hurts), 'Silt Warden', { x: w.x, y: w.y, z: w.z }, `wave:${warden()?.id}`);
      }
    },

    /** The Warden's wave as it runs, `r` metres out since `t`: read off its own fields, which every browser holds. */
    wave(): (Point & { t: number; r: number; hurts: number }) | null {
      for (const e of mobs()) {
        if (e.mission !== id || !e.warden || !e.waveAt) continue;
        const r = ((now() - e.waveAt) / 1000) * WARDEN.waveMps;
        if (r >= 0 && r < WARDEN.waveReach) return { x: e.waveX ?? 0, y: world({ x: 0, h: 0, z: 0 }).y, z: e.waveZ ?? 0, t: e.waveAt, r, hurts: e.damage * WARDEN.waveHurt };
      }
      return null;
    },

    reset() {
      face = null; waveHit = null; guarded = false; dugFor = null; wardenAt = 0; lastToll = -Infinity; riseHeard = true;
      Object.assign(fx, { shed: -1, rise: -1 });
      for (const k of [...BELL_KEYS, 'great'] as const) rungAt[k] = -Infinity;
      aimedAt = null;
      kit.reset();
    },
  };
}
