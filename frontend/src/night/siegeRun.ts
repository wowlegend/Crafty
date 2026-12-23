// siegeRun.js — the siege, run (W3-A task script, unit N5). The rules are night/siegeDirector.js's, pure; this runs them
// on the world clock: at nightfall it plans the night, clears room with the horn, and then once a second launches the
// waves the clock has reached, places their members in their sectors as each comes due (siegeDirector's
// memberGapUnits; at most 3 a second, never past the night's mob
// cap), tags them, moves every marcher's anchor, which the AI worker walks to (workers/ai.worker.ts), and lets the
// marchers at the brazier drain the Hearth's flame (night/hearthFlame.js). At dawn the
// siege ends and its marchers are released. Nothing here is saved: a load mid-night carries no siege (the store's
// loadWorldData nulls it), and the director drops its plan when it sees that.
import type { StoreApi } from 'zustand';
import type { EntityId, Mob } from '../ecs/entity.ts';
import type { GameState, Siege } from '../store/gameState.ts';
import type { Flat } from '../types/place.ts';
import type { Rng } from '../game/simRandom.ts';
import { useGameStore } from '../store/useGameStore';
import { mobsQuery } from '../ecs/world.ts';
import { EVENTS, on, emit } from '../game/eventBus.ts';
import { siegeParams } from '../game/dayNight.ts';
import { retireMob } from '../game/retireMob.ts';
import { litLights, objectiveFor, type Objective } from '../game/lights.ts';
import { SHRINE_RISE_M } from '../game/frontier.ts';
import { worldNow, isWorldFrozenNow } from '../game/worldClock.ts';
import { surfaceBlockAt } from '../world/climate.js';
import { zoneTier } from '../world/zoneTier.ts';
import { planNight, landScoreFrom, unitsIntoNight, waveLaunchesBetween, hornClearance, hornSweep, marchStep, ROUT, routPoint,
  type HornRow, type March, type Member, type NightPlan, type Sector, type Wave } from './siegeDirector.ts';
import { LEND_WAVE, LEND_NOTICE, lendsRoar, lendPatch } from './hearthLend.ts';
import { buildAnchor } from './buildMemory.ts';
import { FLAME_REACH_M, DOUSED_NOTICE, flameStep, flameShown } from './hearthFlame.ts';
import { HEARTH_BRAZIER } from '../world/homeAnchor.js';
import { simStream } from '../game/simRandom.ts';
import { act, leadsWorld, net, onAct } from '../net/role.ts';
import { nearestPlayer } from '../net/players.ts';

/** Members placed a second, across every wave (the spawner's own refill rate). */
export const PLACE_PER_TICK = 3;
/** A member stands this far from the Hearth, metres: inside the ground streamed around a player at home. */
export const RING_M = Object.freeze({ near: 20, far: 30 });
/** Tries at one sector per member per tick before it waits for the next tick (the ground may still be streaming). */
const TRIES = 8;
/** The Hearth's pad is stamped about the world's origin (world/homeAnchor.js): the siege's centre and its compass. */
const HOME = Object.freeze({ x: 0, z: 0 });

/**
 * Where a member of a wave stands: a point in `sector` on the ring about the Hearth, or null after TRIES refusals. A
 * pair's second member stands as far out as its first (`radius`), so the two flanks reach the Hearth together and a
 * player who goes out to meet one leaves the other the fire. Drawn apart, the band's 10 m let them arrive one at a time.
 */
function placeIn(sector: Sector, rng: Rng, tryAt: (x: number, z: number) => Mob | null, radius: number | null = null): Mob | null {
  for (let k = 0; k < TRIES; k++) {
    const angle = sector.bearing + (rng() * 2 - 1) * sector.halfAngle;
    const drawn = RING_M.near + rng() * (RING_M.far - RING_M.near);
    const r = radius ?? drawn;
    const x = HOME.x + r * Math.sin(angle);
    const z = HOME.z - r * Math.cos(angle);
    const mob = tryAt(x, z);
    if (mob) return mob;
  }
  return null;
}

/** What a siege director runs over: the game's own, or a test's. */
export interface SiegeDeps extends Pick<StoreApi<GameState>, 'getState' | 'setState'> {
  mobs: () => Iterable<Mob>;
  spawn: (x: number, z: number, type: string, tag: Pick<Mob, 'siegeRole' | 'siegeWave' | 'elite'>) => Mob | null;
  player: () => Flat;
  now: () => number;
  rng: Rng;
  landScore: (bearing: number) => number;
  emit: typeof emit;
  lend?: (night: number) => void;
  /** The Hearth's drain per marcher-second; night/hearthFlame.ts FLAME_DRAIN when absent. */
  flameDrain?: number;
}

/** A siege director over `deps`. Each thing it does is idempotent where the clock can repeat it. */
export function createSiegeDirector(deps: SiegeDeps) {
  const { getState, setState, mobs, spawn, player, now, rng, emit: send, lend = () => {} } = deps;
  let plan: NightPlan | null = null;
  let lendAsked = false;
  let prevUnits = -1;
  let queue: { wave: Wave; member: Member; due: number }[] = []; // awaiting a place, in plan order; `due` the unit the member arrives on
  const pairRadii = new Map<string, number>(); // `${wave}:${delayUnits}` -> the radius its pair's first member stood at
  let build: Objective | null = null; // the build anchor, read at the horn and at each wave launch (night/buildMemory.js)
  let flame: number | null = null; // the Hearth's flame, exact; the store holds its quarter (night/hearthFlame.js)
  let flameAt: number | null = null; // the world time of the last drain
  const tracks = new Map<EntityId, March | null>();

  const unrout = (e: Mob) => {
    delete e.routed;
    delete e.routUntil;
    delete e.routFrom;
  };
  // A released marcher is one of the day's mobs from then on: untagged, the horn's clearance may retire it to make room
  // for a later night's waves (siegeDirector hornClearance skips the siege's own), and the Hearth's calm turns it away
  // by day (night/hearthCalm.js). Left tagged, night 1's survivors held their cap slots into night 2 for good, and its
  // third wave stood short of its captain (lantern-ward-lend (h) on 72cea830: 12 from night 1 and 8 placed, cap 20).
  const release = () => {
    for (const e of mobs()) {
      if (!tracks.has(e.id)) continue;
      delete e.marchX;
      delete e.marchZ;
      delete e.siegeRole;
      delete e.siegeWave;
      e.natural = true;
      unrout(e);
    }
    tracks.clear();
    pairRadii.clear();
    plan = null;
    queue = [];
    prevUnits = -1;
    build = null;
    flame = null;
    flameAt = null;
  };

  /** Where the player is building now: a candidate objective beside the lit lights, never a light itself (no ward). */
  const readBuild = () => {
    const p = player();
    build = buildAnchor(getState().worldBlocks, { nearX: p.x, nearZ: p.z });
  };

  const alive = () => {
    let n = 0;
    for (const e of mobs()) if (e.health > 0) n++;
    return n;
  };

  const cap = () => {
    const p = player();
    const s = getState();
    return siegeParams(s.nightCount, zoneTier(p.x, p.z)).maxMobs;
  };

  const asRows = (): HornRow[] => [...mobs()].map((e) => ({ id: e.id, x: e.position.x, z: e.position.z, isStatic: e.isStatic,
    isAggro: e.isAggro, siegeRole: e.siegeRole, health: e.health, natural: e.natural, passive: e.passive }));
  /** Retire these mobs through the death dissolve. */
  const retire = (ids: ReadonlySet<EntityId>) => {
    if (!ids.size) return;
    for (const e of [...mobs()]) if (ids.has(e.id)) retireMob(e);
  };
  /** Retire the day's mobs least in play until `need` slots are free (the horn's clearance; through the dissolve). */
  const clearRoom = (need: number) => {
    const p = player();
    retire(new Set(hornClearance(asRows(), { px: p.x, pz: p.z, free: cap() - alive(), need })));
  };

  const writeSiege = (patch: Partial<Siege>) => {
    const { siege } = getState();
    if (siege) setState({ siege: { ...siege, ...patch } });
  };

  const place = (plan: NightPlan, units: number) => {
    const room = Math.min(PLACE_PER_TICK, queue.filter((q) => q.due <= units).length);
    if (room > 0 && cap() - alive() < room) clearRoom(room);
    let budget = Math.min(room, cap() - alive());
    const placed: Siege['members'] = [];
    const waiting: typeof queue = [];
    for (const item of queue) {
      if (budget <= 0 || item.due > units) { waiting.push(item); continue; }
      const { wave, member } = item;
      const own = plan.sectors[member.bearingIndex];
      const tag = { siegeRole: member.role, siegeWave: wave.index, elite: member.elite };
      const tryAt = (x: number, z: number) => spawn(x, z, member.type, tag);
      // Members due on one unit are a pair (siegeDirector.js planNight): the second takes the first's radius, and only
      // if that ring refuses it in every try is it placed anywhere on the band.
      const pairKey = `${wave.index}:${member.delayUnits}`;
      const pairRadius = pairRadii.get(pairKey) ?? null;
      let mob = placeIn(own, rng, tryAt, pairRadius) || (pairRadius !== null ? placeIn(own, rng, tryAt) : null);
      let fallback = own.fallback;
      // The lone-land rule: a widened sea sector that finds no ground sends its member from the land sector instead.
      if (!mob && own.fallback) {
        const land = plan.sectors.find((s) => !s.fallback);
        if (land) mob = placeIn(land, rng, tryAt);
        fallback = true;
      }
      if (!mob) { waiting.push(item); continue; }
      budget -= 1;
      if (member.scale !== 1) {
        mob.maxHealth = Math.round(mob.maxHealth * member.scale);
        mob.health = mob.maxHealth;
      }
      mob.damage = Math.round(mob.damage * member.blow);
      if (!pairRadii.has(pairKey)) pairRadii.set(pairKey, Math.hypot(mob.position.x - HOME.x, mob.position.z - HOME.z));
      tracks.set(mob.id, null);
      // Where it was placed, kept: a marcher is off its ring within seconds, so this is the only record of its sector.
      placed.push({ id: mob.id, wave: wave.index, role: member.role, fallback, x: mob.position.x, z: mob.position.z });
    }
    queue = waiting;
    const s = getState().siege;
    const placing = queue.length > 0 || (s?.wave ?? 0) < plan.waves.length;
    if (!placed.length && s?.placing === placing) return;
    const captain = placed.find((m) => m.role === 'captain');
    writeSiege({
      members: [...(s?.members || []), ...placed],
      captainId: captain ? captain.id : s?.captainId ?? null,
      placing,
    });
    const byWave = new Map<number, number[]>();
    for (const m of placed) byWave.set(m.wave, [...(byWave.get(m.wave) || []), m.id]);
    for (const [w, ids] of byWave) send(EVENTS.siegeWave, plan.night, w + 1, ids);
    // The Hearth's lend (night/hearthLend.js) is asked once a night, on the first placement of its wave.
    if (!lendAsked && byWave.has(LEND_WAVE - 1)) {
      lendAsked = true;
      lend(plan.night);
    }
  };

  const march = () => {
    const s = getState();
    const p = player();
    const lights = litLights(s);
    const objective = objectiveFor(p, build ? [...lights, build] : lights);
    const t = now();
    const seen = new Set();
    for (const e of mobs()) {
      if (!tracks.has(e.id)) continue;
      if (!(e.health > 0)) continue;
      seen.add(e.id);
      if (e.routed) continue;
      const next = marchStep(tracks.get(e.id), { x: e.position.x, z: e.position.z, now: t, objective, player: p });
      tracks.set(e.id, next);
      e.marchX = next.anchorX;
      e.marchZ = next.anchorZ;
    }
    for (const id of tracks.keys()) if (!seen.has(id)) tracks.delete(id);
  };

  /** Each routed marcher keeps running from its light until its rout ends, then marches afresh (a new track, so the
   *  seconds spent running are not read as stuck). Runs on a broken siege too, which marches no more. */
  const routs = () => {
    const t = now();
    for (const e of mobs()) {
      if (!e.routed || !tracks.has(e.id)) continue;
      if (e.routFrom && t < (e.routUntil ?? 0)) {
        const r = routPoint(e.position.x, e.position.z, e.routFrom);
        e.marchX = r.x;
        e.marchZ = r.z;
      } else {
        unrout(e);
        tracks.set(e.id, null);
      }
    }
  };

  /** Drain the Hearth's flame by the marchers at its brazier since the last tick; write the store only on a new quarter.
   *  A write from elsewhere (a relight, a load) is taken as the flame. */
  const drain = () => {
    const s = getState();
    const t = now();
    const shown = s.hearthFlame ?? 1;
    if (flame === null || flameShown(flame) !== shown) flame = shown;
    const dt = flameAt === null ? 0 : Math.max(0, (t - flameAt) / 1000);
    flameAt = t;
    if (s.hearthLit !== true || !(flame > 0)) return;
    let near = 0;
    // The marchers alive this tick: march() has just dropped the track of every one that died.
    for (const e of mobs()) {
      if (!tracks.has(e.id)) continue;
      if (Math.hypot(e.position.x - HEARTH_BRAZIER.x, e.position.z - HEARTH_BRAZIER.z) <= FLAME_REACH_M) near++;
    }
    flame = flameStep(flame, near, dt, deps.flameDrain);
    const next = flameShown(flame);
    if (next === shown) return;
    setState({ hearthFlame: next });
    if (next === 0) { s.addNotification?.(DOUSED_NOTICE, 'warning'); net.tell?.(DOUSED_NOTICE, 'warning'); }
  };

  return {
    nightfall(night: number) {
      release();
      lendAsked = false;
      const s = getState();
      plan = planNight({ night, zoneTier: zoneTier(HOME.x, HOME.z), seed: s.worldSeed, landScore: deps.landScore });
      setState({ siege: { night, bearings: plan.sectors.map((c) => c.bearing), halfAngles: plan.sectors.map((c) => c.halfAngle),
        wave: 0, captainId: null, members: [], placing: true } });
      const p = player();
      retire(new Set(hornSweep(asRows(), { px: p.x, pz: p.z })));
      clearRoom(plan.waves[0].members.length);
      readBuild();
    },
    dawn() {
      release();
      setState({ siege: null });
    },
    tick() {
      const s = getState();
      if (!plan) return;
      if (!s.siege || s.siege.night !== plan.night || s.isDay) {
        release();
        if (s.siege) setState({ siege: null });
        return;
      }
      routs();
      if (s.siege.broken) return; // the captain fell: no more waves, no more march, until dawn
      const units = unitsIntoNight(s.gameTime);
      const launched = waveLaunchesBetween(plan, prevUnits, units);
      prevUnits = Math.max(prevUnits, units);
      for (const i of launched) {
        const wave = plan.waves[i];
        for (const member of wave.members) queue.push({ wave, member, due: wave.atUnit + member.delayUnits });
      }
      if (launched.length) {
        writeSiege({ wave: Math.max(...launched) + 1, placing: true });
        readBuild();
      }
      place(plan, units);
      march();
      drain();
    },
    /**
     * A mob died (the kill bus). The captain's death breaks the siege here, synchronously: a kill usually lands in a
     * hitstop, which holds the 1 Hz timer, and the dawn rush should start on the blow (W3-A N6a). The marchers lose
     * their anchors and go back to their own ways; the clock then rushes to dawn (game/dayNight.js clockStep).
     */
    kill(entity: Pick<Mob, 'id'> | null | undefined) {
      const s = getState();
      if (!plan || !s.siege || s.siege.broken || entity?.id == null || entity.id !== s.siege.captainId) return;
      release();
      queue = [];
      writeSiege({ broken: true, placing: false });
      send(EVENTS.siegeBroken, s.siege.night, entity.id);
      s.startDawnRush?.();
    },
    /**
     * The player rose at the light at (x, z) (EVENTS.risen): every live marcher within ROUT.radiusM of it runs from it
     * for ROUT.ms (siegeDirector's rout). Returns how many were routed.
     */
    rout(x: number, z: number) {
      if (!plan) return 0;
      const t = now();
      let n = 0;
      for (const e of mobs()) {
        if (!tracks.has(e.id) || !(e.health > 0)) continue;
        if (Math.hypot(e.position.x - x, e.position.z - z) > ROUT.radiusM) continue;
        e.routed = true;
        e.routUntil = t + ROUT.ms;
        e.routFrom = { x, z };
        const r = routPoint(e.position.x, e.position.z, e.routFrom);
        e.marchX = r.x;
        e.marchZ = r.z;
        n++;
      }
      return n;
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
      let added = null as Mob | null;
      store.getState().spawnMob?.(x, z, type, null, { source: 'siege', tag, onAdd: (m) => { added = m; } });
      return added;
    },
    // Everyone's night is one night, fought at home: the player it reads is the one nearest the Hearth.
    player: () => nearestPlayer(HOME.x, HOME.z).player ?? store.getState().playerPosition ?? { x: 0, z: 0 },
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
  const offs = [
    on(EVENTS.nightfall, (night) => { if (leadsWorld()) director.nightfall(night); }),
    on(EVENTS.dawn, () => { if (leadsWorld()) director.dawn(); }),
    on(EVENTS.mobKill, (type, position, source, entity) => director.kill(entity)),
    on(EVENTS.risen, (kind, x, z) => { act('night.risen', { x, z }); }),
    // The siege is the leader's, and so is its word on where a light burns: a friend who fell is still seen where they lay.
    onAct('night.risen', (at) => {
      if (!Number.isFinite(at?.x) || !Number.isFinite(at?.z)) return;
      if (litLights(store.getState()).some((l) => Math.hypot(l.x - at.x, l.z - at.z) < SHRINE_RISE_M + 2)) director.rout(at.x, at.z);
    }),
  ];
  // No capture guard (game-code.md adds none): a capture sets the clock by setState, which crosses nothing, so no
  // siege starts under one; a paused or hit-stopped world holds the waves.
  const timer = setInterval(() => {
    if (isWorldFrozenNow() || !leadsWorld()) return;
    director.tick();
  }, 1000);
  return () => {
    clearInterval(timer);
    for (const off of offs) off();
  };
}
