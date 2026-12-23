// run.js — the Sunken Bell in the running game: it holds the water, hears the bells and the Toll, places the hall's
// guardians and opens its doors. The story's record is the store's `missions.bell` (missions/bell/rules.js moves it); what
// is here beside it is only what this browser is showing, and starts again from the record on a load.
//
// FRIENDS (.claude/rules/coop.md): a blow on a bell, a Toll and an opened chest are requests the world's leader answers
// (net/role.js act); only the leader places and removes guardians; every browser hears of a change from the record itself
// (`changed`), shows it, and pays its own player.
import { FRESH, objective, sanitize, step } from './rules.js';
import {
  BELLS, GRATE, GREAT_BELL, HALL_Z, HIGH, LAND_H, MID, PLUG, POWER_CHEST, TIDES, TREASURE, WATER, WELL_FACE, bellPlan,
} from './plan.js';
import { planCell } from '../blueprint.js';
import { toLocal, toWorld } from '../sites.js';
import { BLOCK_ID } from '../../world/blockIds.js';
import { WARDEN, crackCrust, wardenFrame, wardenTag } from './warden.js';
import { strength } from '../rematch.ts';
import { rematches } from '../live.js';
import { announce, makeEar } from '../calls.ts';
import { makeGuide } from '../guide.ts';
import { film, unveil } from '../shot.ts';
import { act as request, leadsWorld, onAct } from '../../net/role.js';
import { me, players } from '../../net/players.js';

/** The Toll: how far its ring reaches, metres, what it does to what stands in it, and how long before a heavy rings again
 *  (a ring at every heavy would hold a whole siege still). */
export const TOLL = Object.freeze({ reach: 6.5, damage: 14, staggerMs: 1400, everyMs: 3500 });
/** How fast the water comes and goes, metres a second, and how fast it leaves for good. */
const FLOW_MPS = 2.6;
const DRAIN_MPS = 3.4;
/** A bell rung again within this rings nothing more. */
const BELL_REST_MS = 700;
const USE_M = 3.2;
const DRY = -5;
/** How long into the first quiet day the bell is first heard. */
const FIRST_TOLL_MS = 45000;
/** The hall's floor guard, once the water is out: where they stand. */
const GUARD = Object.freeze([['zombie', 4, -26], ['zombie', -4, -15], ['skeleton', 6, -15]]);
/** Where the Warden breaks out of the silt: in sight of whoever stands at the great bell. */
export const RISE = Object.freeze({ x: -4.5, h: 0, z: HALL_Z + 1.5 });
export const REWARD = Object.freeze({ power: { xp: 120 }, warden: { xp: 150 }, treasure: { xp: 300, coins: 150, item: 'Iron Sword' } });

const inBox = (v, p, pad = 0) => p.x >= v.x[0] - pad && p.x < v.x[1] + pad && p.z >= v.z[0] - pad && p.z < v.z[1] + pad;

export function makeBell({ getState, setState, methods, sites, mobs, remove, now, deny = () => {} }) {
  const id = 'bell';
  let seen = null, seenRaw = null; // the record made safe, kept while the store's own is the same object
  let face = null; // the water's face now, metres over the floor: on its way to the tide's mark
  let guarded = false;
  let wardenAt = 0;
  let lastToll = -Infinity;
  const ear = makeEar(now, mobs), guide = makeGuide(now);
  let framedAt = -Infinity, tickedAt = 0;
  const rungAt = { mid: -Infinity, high: -Infinity, low: -Infinity, great: -Infinity };
  // What the scene draws and this page alone sees: the Toll's ring, a bell's swing, the crust's burst.
  // `shed` is when the great bell threw off its coral, `rise` when the Warden breaks out of the silt.
  const fx = { toll: null, shed: -1, rise: -1 };
  let shown = null; // the record this browser has told its player of
  let riseHeard = true; // whether this browser's player has heard the Warden break out
  let waveHit = null; // the wave that has already hit this browser's player

  const site = () => sites()[id] ?? null;
  const record = () => {
    const raw = getState().missions?.[id];
    if (!seen || raw !== seenRaw) { seenRaw = raw; seen = sanitize(raw ?? FRESH); }
    return seen;
  };
  const local = (x, y, z) => {
    const s = site();
    const p = toLocal(s, x, z);
    return { x: p.x, h: y - s.floor, z: p.z };
  };
  const world = (p) => {
    const s = site();
    const w = toWorld(s, p.x, p.z);
    return { x: w.x, y: s.floor + p.h, z: w.z };
  };
  const target = () => (record().tolled ? DRY : TIDES[record().tide]);
  /** @param {import('../../audio/voiceNames.ts').VoiceName} name @param {{ x: number, h: number, z: number }} p */
  const sound = (name, p, rate = 1, reach = 40) => {
    const w = world(p);
    getState().playSpatialSound?.(name, [w.x, w.y, w.z], rate, reach);
  };

  /** The water's face on its way to the tide's mark, `dt` seconds on. */
  const flow = (dt) => {
    const to = target();
    if (face === null) face = to;
    const rate = (record().tolled ? DRAIN_MPS : FLOW_MPS) * dt;
    face += Math.max(-rate, Math.min(rate, to - face));
  };

  /** Whether a way through the sand plug stands open, floor to lintel or any one lane of it. */
  let dugFor = null, dugIs = false;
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

  /** Ask for the story to move: everything that moves it comes through here, a friend's press too. */
  const ask = (event, arg = null) => {
    if (step(record(), event, arg) === record()) return false;
    return request('missions.bell', { event, arg });
  };
  onAct('missions.bell', (args) => {
    if (typeof args?.event !== 'string') return;
    const before = record();
    const after = step(before, args.event, args.arg);
    if (after === before) return;
    setState({ missions: { ...getState().missions, [id]: after } });
    changed();
  });

  /** The record moved, here or on the leader: show it, and pay this browser's own player for what they were there for. */
  const changed = () => {
    const after = record();
    const before = shown ?? after;
    shown = after;
    if (before === after) return;
    if (after.heard && !before.heard && !after.seen) distantToll();
    for (const event of ['seen', 'power', 'tolled', 'warden', 'done']) if (after[event] && !before[event]) happened(event);
    if (after.tide !== before.tide && !after.tolled) {
      sound('tideTurn', { x: 0, h: 4, z: HALL_Z }, 1, 60);
      say(['mission.bell.said.low', 'mission.bell.said.mid', 'mission.bell.said.high'][after.tide]);
      if (after.tide > before.tide) sweep(false);
    }
  };

  const pay = ({ xp, coins, item }) => {
    const s = getState();
    if (s.missionHere !== id) return;
    if (xp) s.grantXP?.(xp, 'Quest');
    if (coins) s.addCoins?.(coins);
    if (item) s.addToInventory?.(item, 1);
  };
  const card = (name) => { if (getState().missionHere === id) setState({ missionCard: { id: name, at: now() } }); };
  const say = (key) => { if (getState().missionHere === id) getState().addNotification?.(key, 'quest'); };
  const distantToll = () => {
    const s = getState(), c = site(), p = me();
    announce(id, setState, now());
    const d = Math.hypot(c.x - p.x, c.z - p.z) || 1, k = Math.min(1, 30 / d);
    s.playSpatialSound?.('greatBell', [p.x + (c.x - p.x) * k, p.y - 6, p.z + (c.z - p.z) * k], 0.8, 60);
  };

  /** Whether this browser's player is down in the rooms. */
  const inHall = (/** @type {{ x: number, y: number, z: number }} */ m = me()) => { const p = local(m.x, m.y, m.z); return near(m, 60) && p.h < LAND_H - 6 && p.z < -8; };

  function happened(event) {
    if (event === 'seen') card('mission.bell.card.seen');
    if (event === 'power') { pay(REWARD.power); sound('missionWon', POWER_CHEST); card('mission.bell.card.power'); if (inHall()) film(unveil(world, POWER_CHEST, 'mission.bell.card.power', -Math.PI / 2)); }
    if (event === 'tolled') {
      rungAt.great = now();
      sound('greatBell', GREAT_BELL.at, 1, 120);
      sound('tideTurn', { x: 0, h: 4, z: HALL_Z }, 0.7, 80);
      getState().triggerCameraShake?.(2.4);
      card('mission.bell.card.warden');
      wardenAt = now() + WARDEN.wakeMs;
      fx.shed = now();
      fx.rise = wardenAt - 250;
      riseHeard = false;
      // The bell from under it as its shell breaks, then the floor it woke.
      if (getState().missionHere === id && inHall()) {
        film([
          { from: world({ x: 6, h: 3.6, z: HALL_Z + 6 }), to: world({ x: 5.2, h: 2.4, z: HALL_Z + 5 }), look: world({ ...GREAT_BELL.at, h: 7.6 }), ms: WARDEN.wakeMs - 250 },
          { from: world({ x: 1.6, h: 2.6, z: HALL_Z + 3.6 }), to: world({ x: -0.8, h: 0.8, z: HALL_Z + 3.4 }), look: world({ ...RISE, h: 0.9 }), lookTo: world({ ...RISE, h: 2 }), ms: 3000, title: 'rematch.bell' },
        ]);
      }
    }
    if (event === 'warden') { pay(REWARD.warden); sound('gateOpen', { x: 0.5, h: 2, z: HALL_Z - 10 }, 1, 60); say('mission.bell.said.gate'); }
    if (event === 'done') { pay(REWARD.treasure); sound('missionWon', TREASURE); card('mission.bell.card.done'); if (inHall()) film(unveil(world, TREASURE, 'mission.bell.card.done')); }
  }

  /** The living guardians of this mission. */
  const mine = () => mobs().filter((e) => e.mission === id && e.health > 0 && !e.dyingUntil);
  /** The water, or an ending, takes the hall's guard away; `all` takes the Warden too. */
  const sweep = (all) => {
    if (!leadsWorld()) return;
    for (const e of [...mobs()]) if (e.mission === id && (all || !e.warden)) remove(e);
  };

  const place = (type, x, z, tag) => {
    const w = world({ x: x + 0.5, h: 0, z: z + 0.5 });
    return getState().spawnMob?.(w.x, w.z, type, w.y, { source: 'mission', group: id, tag: { mission: id, ...tag } }) ?? null;
  };

  /** Ring the tide bell `key`, struck now. */
  const ring = (key) => {
    const t = now();
    if (t - rungAt[key] < BELL_REST_MS) return true;
    rungAt[key] = t;
    sound('tideBell', BELLS[key].at, { mid: 1, high: 1.26, low: 0.75 }[key], 60);
    ask('ring', key);
    return true;
  };

  /** The Toll, from `at` (world): every bell, crust and creature its ring reaches. */
  const toll = (at) => {
    const t = now();
    if (t - lastToll < TOLL.everyMs) return false;
    lastToll = t;
    fx.toll = { x: at.x, y: at.y, z: at.z, t };
    const s = getState();
    s.playSpatialSound?.('toll', [at.x, at.y, at.z], 1, 40);
    s.triggerCameraShake?.(1.2);
    request('missions.toll', { x: at.x, y: at.y, z: at.z });
    if (!site() || !near(at, 60)) return true;
    const p = local(at.x, at.y, at.z);
    const reach = (b, more = 0) => Math.hypot(b.x - p.x, b.h - p.h, b.z - p.z) <= TOLL.reach + more;
    for (const key of Object.keys(BELLS)) if (key !== 'low' && reach(BELLS[key].at)) ring(key);
    crackWalls(p);
    if (reach({ ...GREAT_BELL.at, h: GREAT_BELL.at.h + 1.5 }, 0.5) && !ask('toll')) {
      rungAt.great = t;
      sound('greatBell', GREAT_BELL.at, 1, 120);
    }
    return true;
  };

  /** What a Toll does to the creatures round it, on the world's leader. */
  onAct('missions.toll', (at) => {
    if (![at?.x, at?.y, at?.z].every(Number.isFinite)) return;
    const t = now(), s = getState();
    for (const e of [...mobs()]) {
      if (!(e.health > 0) || e.passive || e.isAlly || e.type === 'villager') continue;
      if (Math.hypot(e.position.x - at.x, e.position.y - at.y, e.position.z - at.z) > TOLL.reach) continue;
      if (e.crusted && !e.warden) continue; // another mission's keeper, which only its own trick opens
      if (e.crusted) { crackCrust(e, t); s.playSpatialSound?.('crustCrack', [e.position.x, e.position.y, e.position.z], 1, 40); }
      else methods.damageMob?.(e.id, TOLL.damage, 'arcane', 'player');
      e.staggerUntil = Math.max(e.staggerUntil || 0, t + TOLL.staggerMs);
      e.windupUntil = 0;
    }
  });

  /** Break the crusted stone round a local point, by the same edit a pick makes, so the save holds the hole. */
  const crackWalls = (p) => {
    const plan = bellPlan();
    const s = getState();
    const cells = [];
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
      getState().setWorldBlocks(blocks);
      getState().playSpatialSound?.('crustCrack', [cells[0].x, cells[0].y, cells[0].z], 0.8, 30);
    });
  };

  const near = (p, m) => { const s = site(); return !!s && Math.hypot(p.x - s.x, p.z - s.z) < m; };

  /** The tide bell a swing from `at` along `dir` would strike, by name, or null. */
  const bellAhead = (at, dir) => {
    if (!near(at, 60)) return null;
    const p = local(at.x, at.y, at.z);
    const d = toLocal({ ...site(), x: 0, z: 0 }, dir.x, dir.z);
    for (const key of Object.keys(BELLS)) {
      const b = BELLS[key].at;
      const dx = b.x - p.x, dh = b.h - p.h - 0.6, dz = b.z - p.z;
      const far = Math.hypot(dx, dh, dz);
      if (far <= 4.5 && (dx * d.x + dh * dir.y + dz * d.z) / (far || 1) > 0.6) return key;
    }
    return null;
  };

  /** The chest the player can open from where they stand, as the event that opens it, or null. */
  const chestNear = () => {
    const at = me();
    if (!near(at, 60)) return null;
    const p = local(at.x, at.y, at.z), r = record();
    const by = (c) => Math.hypot(c.x - p.x, c.h + 0.6 - p.h, c.z - p.z) < USE_M;
    if (!r.power && by(POWER_CHEST)) return 'power';
    return r.warden && !r.done && by(TREASURE) ? 'treasure' : null;
  };

  /** Where the step `goal` is done, for a player who has not found it (missions/guide.ts). */
  const whereOf = (goal) => {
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
  const faceIn = (p) => {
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
  const rematch = {
    name: 'rematch.bell',
    at: () => (site() ? world({ x: 3.5, h: 0, z: HALL_Z + 4.5 }) : null),
    live: () => mine().some((e) => e.warden),
    start: (tier) => {
      place('moss_brute', -4, HALL_Z - 3, wardenTag(getState().level || 1, now(), tier));
      sound('greatBell', GREAT_BELL.at, 1, 120);
    },
  };

  return {
    id, fx, rematch, ask, changed, site, world, local, record, dug, toll,
    face: () => face ?? target(),
    rungAt: (key) => rungAt[key],
    inside: inHall,
    middle: () => { const s = site(); return s ? world({ x: 0, h: 0, z: -18 }) : null; },
    /** What to do next, as a line key, or null when the mission is over. */
    goal: () => (chestNear() ? 'mission.open' : objective(record(), dug())),

    waterFace(x, y, z) {
      if (!near({ x, z }, 60)) return null;
      const f = faceIn(local(x, y, z));
      return f === null ? null : site().floor + f;
    },

    struckBySpell(p) {
      if (!near(p, 60)) return false;
      const at = local(p.x, p.y, p.z);
      for (const key of Object.keys(BELLS)) {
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

    swing(at, dir, heavy) {
      if (heavy && record().power && toll(at)) return true;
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
        deny('crusted-stone');
        return true;
      }
      return false;
    },

    clang(mob, source) {
      if (mob.mission !== id || (source !== 'player' && source !== undefined)) return;
      const t = now();
      // A friend's Toll cracks the crust when the leader answers it, a moment after their blow: it is no slip.
      if (t - (mob.clangAt || 0) < 350 || t - lastToll < 400) return;
      mob.clangAt = t;
      const p = mob.position;
      getState().playSpatialSound?.('clang', [p.x, p.y, p.z], 1, 24);
      say('mission.bell.said.crust');
    },

    /** G, or Talk: open the chest beside the player. */
    use() {
      const event = chestNear();
      return !!event && ask(event);
    },
    offer: () => (chestNear() ? 'act.chest' : null),

    riseAt(fell) {
      const s = site();
      if (!s || !record().seen || record().done || !near(fell, 60) || fell.y > s.y - 2) return null;
      const w = toWorld(s, 0.5, 5.5);
      return { kind: 'mission', x: w.x, z: w.z, y: s.y - 3 };
    },

    mark() {
      const s = site();
      const r = record();
      if (!s || r.done) return null;
      const goal = this.goal(), p = guide.help(goal, () => { const w = whereOf(goal); return w && world({ h: 0, ...w }); });
      if (!r.seen || !near(me(), 45)) return { x: s.x, z: s.z, key: 'compass.bell', hideWithin: 10 };
      return p && { x: p.x, z: p.z, key: 'compass.next', hideWithin: 2 };
    },

    /** A guardian fell. */
    killed(e) {
      if (e?.mission !== id || !e.warden) return;
      if (e.again) rematches.beaten(id); else ask('warden');
    },

    /** Four times a second, and only what the world's leader decides: who stands in the hall, and when. */
    tick() {
      if (!site()) return;
      // The water moves on with nobody near enough to draw it: a friend may be waiting on it here.
      const t = now();
      if (t - framedAt > 500) flow(Math.min(1, (t - tickedAt) / 1000));
      tickedAt = t;
      if (!leadsWorld()) return;
      const s = getState();
      const r = record();
      const all = players();
      if (!r.heard && ear.ready(s.isDay && s.hearthLit !== false, FIRST_TOLL_MS)) ask('heard');
      if (!all.some((p) => near(p, 105))) {
        // Nothing of the mission walks while nobody is there; the Warden waits, whole again.
        if (mine().length) sweep(true);
        guarded = false;
        return;
      }
      const inside = all.filter((p) => p.alive && near(p, 60)).map((p) => local(p.x, p.y, p.z)).filter((p) => p.h < LAND_H - 6 && p.h > -2 && p.z < -8);
      if (inside.length && !r.seen) ask('seen');
      if (r.tide > 0 && !r.tolled) guarded = false;
      const dry = face === null || face < 0.4;
      if (r.low && !r.tolled && r.tide === 0 && dry && !guarded && inside.some((p) => p.z > HALL_Z - 12)) {
        guarded = true;
        for (const [type, x, z] of GUARD) place(type, x, z, {});
      }
      const warden = mine().find((e) => e.warden);
      if (r.tolled && !r.warden && dry && inside.length && now() > wardenAt && !warden) {
        place('moss_brute', RISE.x - 0.5, RISE.z - 0.5, { ...wardenTag(s.level || 1, now()), staggerUntil: now() + 2600 });
      }
      if (warden) wardenFrame(warden, { now: now(), targets: all });
    },

    /** The water's own frame, `dt` world seconds; and the Warden's wave, which this browser's player must be off the ground
     *  to clear. */
    frame(dt, feet = null) {
      framedAt = now();
      flow(dt);
      if (fx.rise > 0 && !riseHeard && now() > fx.rise) {
        riseHeard = true;
        sound('roar', { ...RISE, h: 2 }, 0.62, 90);
        getState().triggerCameraShake?.(2);
      }
      const w = feet && this.wave();
      if (!w || waveHit === w.t || Math.abs(feet.y - w.y) > 1.2) return;
      const far = Math.hypot(feet.x - w.x, feet.z - w.z);
      if (Math.abs(far - w.r) < 0.45 && feet.y < w.y + 0.55) {
        waveHit = w.t;
        getState().damagePlayer?.(Math.round(WARDEN.waveDamage * strength(w.again).damage), 'Silt Warden', { x: w.x, y: w.y, z: w.z }, 'silt-warden-wave');
      }
    },

    /** The Warden's wave as it runs, { x, y, z, t, r }, or null: read off its own fields, which every browser holds. */
    wave() {
      for (const e of mobs()) {
        if (e.mission !== id || !e.warden || !e.waveAt) continue;
        const r = ((now() - e.waveAt) / 1000) * WARDEN.waveMps;
        if (r >= 0 && r < WARDEN.waveReach) return { x: e.waveX, y: site().floor, z: e.waveZ, t: e.waveAt, r, again: e.again || 0 };
      }
      return null;
    },

    reset() {
      seen = null; seenRaw = null; face = null; shown = null; waveHit = null; guarded = false; dugFor = null; wardenAt = 0; lastToll = -Infinity; ear.reset(); guide.reset(); riseHeard = true;
      Object.assign(fx, { toll: null, shed: -1, rise: -1 });
      for (const k of Object.keys(rungAt)) rungAt[k] = -Infinity;
      sweep(true);
      shown = record();
    },
  };
}
