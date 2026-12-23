// siegeRun.js: the siege, run. The rules are night/siegeDirector.js's, pure; this runs them on the world clock, so a
// pause or a hit-stop holds the night. At nightfall it plans the night and clears room with the horn; then once a second
// it launches the wave that is due, places its members as they come, moves every marcher's anchor (the AI worker walks to
// it) and lets those at the brazier drain the Hearth's flame. At dawn the siege ends and its marchers are let go. Nothing
// is saved: a load mid-night carries no siege, and the director drops its plan when it sees that.
import { useGameStore } from '../store/useGameStore';
import { mobsQuery } from '../ecs/world';
import { EVENTS, on, emit } from '../game/eventBus.js';
import { siegeParams } from '../game/dayNight.js';
import { isBloodNight } from '../game/bloodMoon.js';
import { retireMob } from '../game/retireMob.js';
import { litLights, objectiveFor } from '../game/lights.js';
import { worldNow, isWorldFrozenNow } from '../game/worldClock.js';
import { surfaceBlockAt } from '../world/climate.js';
import { zoneTier } from '../world/zoneTier.js';
import {
  planNight, landScoreFrom, hornPace, nextWave, hornClearance, hornSweep, standOff, STAND_DEPTH_M, marchStep, ROUT, routPoint,
} from './siegeDirector.js';
import { scaledStats } from './encounters.js';
import { LEND_WAVE, LEND_NOTICE, lendsRoar, lendPatch } from './hearthLend.js';
import { buildAnchor } from './buildMemory.js';
import { FLAME_REACH_M, DOUSED_NOTICE, flameStep, flameShown } from './hearthFlame.js';
import { HEARTH_BRAZIER } from '../world/homeAnchor.js';
import { simStream } from '../game/simRandom.js';
import { leadsWorld, net } from '../net/role.js';
import { players as everyone } from '../net/players.js';
import { registerTestHook } from '../devtest/testBridge.js';

/** Members placed a second, across every wave (the spawner's own refill rate). */
export const PLACE_PER_TICK = 3;
/** Nothing is placed nearer a player than this, metres. */
export const CLEAR_OF_PLAYER_M = 12;
/** A player this far from the Hearth has the hunters come round them, not round the Hearth; past `away` the whole wave
 *  does, the fire's own too: a mob more than 100 m from every player is dropped by the spawner. Metres. */
const ROAM = Object.freeze({ out: 14, away: 60 });
/** Tries at one side per member per tick before it looks elsewhere (the ground may still be streaming). */
const TRIES = 8;
/** A group's members stand within this of each other's bearing, radians: about 3 m across at the ring. */
const GROUP_SPREAD = 0.14;
/** The captain missing this many looks running, with no kill, was lost (left far behind, dropped into a pit): it comes again. */
const LOST_TICKS = 4;
/** The Hearth's pad is stamped about the world's origin (world/homeAnchor.js): the siege's centre and its compass. */
const HOME = Object.freeze({ x: 0, z: 0 });

const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const nearestOf = (x, z, list) => {
  let best = list[0];
  for (const p of list) if (Math.hypot(p.x - x, p.z - z) < Math.hypot(best.x - x, best.z - z)) best = p;
  return best;
};

/**
 * A siege director over `deps` (the game's own by default; tests pass theirs): { getState, setState, mobs, spawn(x, z,
 * type, tag) -> entity | null, players() -> [{ x, z }] (the living, one at least), now(), rng(), landScore, emit,
 * lend(night), flameDrain? }. Returns { nightfall(night), dawn(), tick(), kill(entity), rout(x, z) }, each idempotent
 * where the clock can repeat it.
 */
export function createSiegeDirector(deps) {
  const { getState, setState, mobs, spawn, players, now, rng, landScore, emit: send, lend = () => {} } = deps;
  let plan = null;
  let pace = null;
  let queue = []; // { wave, member, group, at } waiting for a place, `at` the world time it comes
  let turn = 0; // whose turn it is, among friends, to have a group come for them
  let lent = false;
  let lostFor = 0;
  let build = null; // the build anchor, read at the horn and at each launch (night/buildMemory.js)
  let flame = null; // the Hearth's flame, exact; the store holds its quarter (night/hearthFlame.js)
  let flameAt = null; // the world time of the last drain
  const tracks = new Map(); // the night's marchers alive: id -> marchStep track, null for a fresh one

  const unrout = (e) => {
    delete e.routed;
    delete e.routUntil;
    delete e.routFrom;
  };
  // A marcher let go is one of the day's mobs: untagged, a later night's horn may retire it for room, and the Hearth's
  // calm turns it away by day (night/hearthCalm.js).
  const release = () => {
    for (const e of mobs()) {
      if (!tracks.has(e.id)) continue;
      for (const k of ['marchX', 'marchZ', 'siegeRole', 'siegeWave', 'hunts']) delete e[k];
      e.natural = true;
      unrout(e);
    }
    tracks.clear();
    queue = [];
    plan = pace = build = flame = flameAt = null;
    lostFor = 0;
  };

  /** The player the night reads as "the player": the one nearest the Hearth. */
  const atHome = () => nearestOf(HOME.x, HOME.z, players());
  const alive = () => {
    let n = 0;
    for (const e of mobs()) if (e.health > 0) n++;
    return n;
  };
  const cap = () => {
    const p = atHome();
    return siegeParams(getState().nightCount, zoneTier(p.x, p.z)).maxMobs;
  };
  const rows = () => [...mobs()].map((e) => ({ id: e.id, x: e.position.x, z: e.position.z, isStatic: e.isStatic,
    isAggro: e.isAggro, siegeRole: e.siegeRole, health: e.health, natural: e.natural, passive: e.passive }));
  /** Retire these mobs through the death dissolve. */
  const retire = (list) => {
    if (!list.length) return;
    const ids = new Set(list);
    for (const e of [...mobs()]) if (ids.has(e.id)) retireMob(e);
  };
  /** Retire the day's mobs least in play until `need` slots are free. */
  const clearRoom = (need) => {
    const p = atHome();
    retire(hornClearance(rows(), { px: p.x, pz: p.z, free: cap() - alive(), need }));
  };
  const writeSiege = (patch) => setState({ siege: { ...getState().siege, ...patch } });

  /** Stand `member` somewhere in the `halfAngle` about `bearing` from `centre`; its entity, or null. */
  const standIn = (centre, bearing, halfAngle, member, tag, clear) => {
    for (let k = 0; k < TRIES; k++) {
      const angle = bearing + (rng() * 2 - 1) * halfAngle;
      const r = standOff(member.type) + rng() * STAND_DEPTH_M;
      const at = { x: centre.x + r * Math.sin(angle), z: centre.z - r * Math.cos(angle) };
      if (clear.some((p) => far(p, at) < CLEAR_OF_PLAYER_M)) continue;
      const mob = spawn(at.x, at.z, member.type, tag);
      if (mob) return { mob, angle };
    }
    return null;
  };

  /** Place one member of the queue: beside its own group, else on its side, else on the other, else anywhere round. */
  const stand = ({ wave, member, group }) => {
    const list = players();
    const prey = list[group.turn % list.length];
    const roaming = far(prey, HOME) > ROAM.away;
    const hunts = member.hunts || roaming;
    const centre = hunts && far(prey, HOME) > ROAM.out ? prey : HOME;
    const tag = { siegeRole: member.role, siegeWave: wave.index, elite: member.elite, ...(hunts ? { hunts: true } : null) };
    const sectors = plan.sectors;
    const own = sectors[member.side];
    const other = sectors[(member.side + 1) % sectors.length];
    const got = (group.angle !== null && standIn(centre, group.angle, GROUP_SPREAD, member, tag, list))
      || standIn(centre, own.bearing, own.halfAngle, member, tag, list)
      || standIn(centre, other.bearing, other.halfAngle, member, tag, list)
      || standIn(centre, 0, Math.PI, member, tag, list);
    if (!got) return null;
    group.angle ??= got.angle;
    const { mob } = got;
    const stats = scaledStats(member.type, zoneTier(mob.position.x, mob.position.z), member.elite);
    mob.health = mob.maxHealth = Math.round(stats.health * plan.tough);
    mob.damage = stats.damage;
    tracks.set(mob.id, null);
    return mob;
  };

  const place = (t) => {
    // The captain takes the first free place: a world full of what nobody fought must not keep the night's end out of it.
    const due = queue.filter((q) => q.at <= t).sort((a, b) => Number(b.member.role === 'captain') - Number(a.member.role === 'captain'));
    const room = Math.min(PLACE_PER_TICK, due.length);
    if (!room) return;
    if (cap() - alive() < room) clearRoom(room);
    let budget = Math.min(room, cap() - alive());
    const members = [];
    const byWave = new Map();
    let captainId = null;
    for (const item of due) {
      if (budget <= 0) break;
      const mob = stand(item);
      if (!mob) continue;
      budget -= 1;
      queue.splice(queue.indexOf(item), 1);
      const { index } = item.wave;
      const { role } = item.member;
      if (role === 'captain') captainId = mob.id;
      // Where it was placed, kept: a marcher is off its ring within seconds.
      members.push({ id: mob.id, wave: index, role, hunts: !!mob.hunts, x: mob.position.x, z: mob.position.z });
      byWave.set(index, [...(byWave.get(index) ?? []), mob.id]);
    }
    if (!members.length) return;
    const s = getState().siege;
    writeSiege({ members: [...s.members, ...members], captainId: captainId ?? s.captainId, alive: tracks.size });
    for (const [w, ids] of byWave) send(EVENTS.siegeWave, plan.night, w + 1, ids);
    if (!lent && byWave.has(LEND_WAVE - 1)) {
      lent = true;
      lend(plan.night);
    }
  };

  /** Launch the wave that is due: its members join the queue. */
  const launch = (t) => {
    let standing = 0;
    for (const e of mobs()) if (tracks.has(e.id) && e.health > 0 && e.siegeWave === pace.launched - 1) standing++;
    for (const q of queue) if (q.wave.index === pace.launched - 1) standing++;
    const next = nextWave(plan, pace, { now: t, standing });
    const came = next.launched > pace.launched;
    pace = next;
    if (!came) return;
    const wave = plan.waves[pace.launched - 1];
    const groups = new Map();
    for (const member of wave.members) {
      if (!groups.has(member.group)) groups.set(member.group, { angle: null, turn: turn++ });
      queue.push({ wave, member, group: groups.get(member.group), at: t + member.afterS * 1000 });
    }
    writeSiege({ wave: pace.launched });
    readBuild();
  };

  /** Where the player is building now: a goal for the fire's marchers beside the lit lights, never a light itself. */
  const readBuild = () => {
    const p = atHome();
    build = buildAnchor(getState().worldBlocks, { nearX: p.x, nearZ: p.z });
  };

  const anchor = (e, x, z) => { e.marchX = x; e.marchZ = z; };

  /** Point every marcher at its goal: a hunter at the nearest player, the rest at the fire. One already in a fight is
   *  its own (workers/ai.worker.js); its anchor stands ready for when it loses its foe. */
  const march = (t) => {
    const lights = litLights(getState());
    const fire = objectiveFor(atHome(), build ? [...lights, build] : lights);
    const list = players();
    const seen = new Set();
    for (const e of mobs()) {
      if (!tracks.has(e.id) || !(e.health > 0)) continue;
      seen.add(e.id);
      if (e.routed) continue;
      if (fire.kind === 'player') e.hunts = true; // no fire left to go for
      const { x, z } = e.position;
      const p = e.hunts ? nearestOf(x, z, list) : null;
      // Whole metres: a friend's browser is told of every change.
      const goal = p ? { x: Math.round(p.x), z: Math.round(p.z) } : fire;
      if (e.isAggro) {
        tracks.set(e.id, null);
        if (!p || e.marchX == null) anchor(e, goal.x, goal.z);
        continue;
      }
      const step = marchStep(tracks.get(e.id), { x, z, now: t, goal });
      anchor(e, step.anchorX, step.anchorZ);
      if (step.mode === 'lost') e.hunts = true; // it cannot reach the fire: it turns on the players, or starts over
      tracks.set(e.id, step.mode === 'lost' ? null : step);
    }
    for (const id of tracks.keys()) if (!seen.has(id)) tracks.delete(id);
  };

  /** The night cannot end without its captain: one gone with no kill comes again with the next placement. */
  const keepCaptain = (t) => {
    const { captainId } = getState().siege;
    lostFor = captainId !== null && !tracks.has(captainId) ? lostFor + 1 : 0;
    if (lostFor < LOST_TICKS) return;
    lostFor = 0;
    const wave = plan.waves[plan.waves.length - 1];
    queue.push({ wave, member: wave.members[wave.members.length - 1], group: { angle: null, turn: turn++ }, at: t });
    writeSiege({ captainId: null });
  };

  /** Each routed marcher keeps running from its light until its rout ends, then marches afresh. */
  const routs = (t) => {
    for (const e of mobs()) {
      if (!e.routed || !tracks.has(e.id)) continue;
      if (t < e.routUntil) {
        const r = routPoint(e.position.x, e.position.z, e.routFrom);
        anchor(e, r.x, r.z);
      } else {
        unrout(e);
        tracks.set(e.id, null);
      }
    }
  };

  /** Drain the Hearth's flame by the fire's marchers at its brazier since the last tick; write the store only on a new
   *  quarter. A write from elsewhere (a relight, a load) is taken as the flame. */
  const drain = (t) => {
    const s = getState();
    const shown = s.hearthFlame ?? 1;
    if (flame === null || flameShown(flame) !== shown) flame = shown;
    const dt = flameAt === null ? 0 : Math.max(0, (t - flameAt) / 1000);
    flameAt = t;
    if (s.hearthLit !== true || !(flame > 0)) return;
    let near = 0;
    for (const e of mobs()) if (tracks.has(e.id) && !e.hunts && far(e.position, HEARTH_BRAZIER) <= FLAME_REACH_M) near++;
    flame = flameStep(flame, near, dt, deps.flameDrain);
    const next = flameShown(flame);
    if (next === shown) return;
    setState({ hearthFlame: next });
    if (next === 0) { s.addNotification?.(DOUSED_NOTICE, 'warning'); net.tell?.(DOUSED_NOTICE, 'warning'); }
  };

  return {
    nightfall(night) {
      release();
      lent = false;
      const seed = getState().worldSeed ?? 0;
      plan = planNight({ night, seed, blood: isBloodNight(seed, night), landScore });
      pace = hornPace(now());
      setState({ siege: {
        night, theme: plan.theme, blood: plan.blood,
        bearings: plan.sectors.map((c) => c.bearing), halfAngles: plan.sectors.map((c) => c.halfAngle),
        wave: 0, waves: plan.waves.length, alive: 0, members: [], captainId: null,
        // The night's monsters are this director's alone: the ambient refill waits for dawn (systems/SpawnerSystem.jsx).
        placing: true,
      } });
      const p = atHome();
      retire(hornSweep(rows(), { px: p.x, pz: p.z }));
      clearRoom(plan.waves[0].members.length);
      readBuild();
    },
    dawn() {
      release();
      setState({ siege: null });
    },
    tick() {
      if (!plan) return;
      const s = getState();
      if (!s.siege || s.siege.night !== plan.night || s.isDay) {
        release();
        if (s.siege) setState({ siege: null });
        return;
      }
      const t = now();
      routs(t);
      if (s.siege.broken) return;
      launch(t);
      place(t);
      march(t);
      keepCaptain(t);
      drain(t);
      if (getState().siege.alive !== tracks.size) writeSiege({ alive: tracks.size });
    },
    /**
     * A mob died (the kill bus). The captain's death breaks the siege here, synchronously: a kill usually lands in a
     * hitstop, which holds the timer, and the dawn rush should start on the blow. The marchers lose their anchors and go
     * back to their own ways; the clock then rushes to dawn (game/dayNight.js clockStep).
     */
    kill(entity) {
      const s = getState();
      if (!plan || !s.siege || s.siege.broken || entity?.id == null || !tracks.delete(entity.id)) return;
      writeSiege({ alive: tracks.size });
      if (entity.id !== s.siege.captainId) return;
      const { night } = plan;
      release();
      writeSiege({ broken: true });
      send(EVENTS.siegeBroken, night, entity.id);
      s.startDawnRush?.();
    },
    /** A player rose at the light at (x, z): every live marcher within ROUT.radiusM of it runs from it for ROUT.ms.
     *  Returns how many were routed. */
    rout(x, z) {
      if (!plan) return 0;
      const from = { x, z };
      let n = 0;
      for (const e of mobs()) {
        if (!tracks.has(e.id) || !(e.health > 0) || far(e.position, from) > ROUT.radiusM) continue;
        Object.assign(e, { routed: true, routUntil: now() + ROUT.ms, routFrom: from });
        const r = routPoint(e.position.x, e.position.z, from);
        anchor(e, r.x, r.z);
        n++;
      }
      return n;
    },
    /** The next wave comes on the next tick, for a test that cannot fight its way there. */
    hurry() {
      if (pace) pace = { ...pace, at: -Infinity };
    },
    /** @internal the plan in force, for tests. */
    get plan() { return plan; },
  };
}

/** Run the siege in the game: called once by installNight. Returns the stop. */
export function startSiegeDirector() {
  const store = useGameStore;
  const director = createSiegeDirector({
    getState: store.getState,
    setState: store.setState,
    mobs: () => mobsQuery.entities,
    spawn: (x, z, type, tag) => {
      let added = null;
      store.getState().spawnMob?.(x, z, type, null, { source: 'siege', tag, onAdd: (m) => { added = m; } });
      return added;
    },
    players: () => {
      const living = everyone().filter((p) => p.alive);
      return living.length ? living : [store.getState().playerPosition ?? HOME];
    },
    now: worldNow,
    rng: simStream('siege'),
    landScore: landScoreFrom(surfaceBlockAt, HOME.x, HOME.z),
    emit,
    lend: (night) => {
      const s = store.getState();
      if (!lendsRoar({ ...s, night })) return;
      const { ember } = lendPatch();
      store.setState({ ember });
      s.addNotification?.(LEND_NOTICE, 'success');
    },
  });
  registerTestHook('hurryWave', () => director.hurry());
  const offs = [
    on(EVENTS.nightfall, (night) => { if (leadsWorld()) director.nightfall(night); }),
    on(EVENTS.dawn, () => { if (leadsWorld()) director.dawn(); }),
    on(EVENTS.mobKill, (type, position, source, entity) => director.kill(entity)),
    on(EVENTS.risen, (kind, x, z) => director.rout(x, z)),
  ];
  const timer = setInterval(() => {
    if (isWorldFrozenNow() || !leadsWorld()) return;
    director.tick();
  }, 1000);
  return () => {
    clearInterval(timer);
    for (const off of offs) off();
  };
}
