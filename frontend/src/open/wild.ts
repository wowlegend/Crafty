// wild.ts: the monsters of a world that leads itself. A page hands them to a worker's mind and its own systems fifteen times a second
// (src/systems/AIWorkerSystem.tsx, SpawnerSystem.tsx, CombatSystem.tsx); here the same mind (game/mobBrain.ts), the same door
// (systems/spawnMob.ts) and the same night (night/siegeRun.ts) run on the server, for everybody alike: nobody's page can walk a
// monster, make one or say that it struck. A blow on a player is still judged at that player's page, so a dodge is always their own.
import { canPlayerDamage } from '../combat/targeting.ts';
import { attributionSource } from '../combat/damageSource.ts';
import { blowLands, feetOf, feetUnderEye } from '../combat/blowPath.ts';
import type { Mob } from '../ecs/entity.ts';
import { ecs, mobsQuery } from '../ecs/world.ts';
import { makeChaseWays } from '../game/chaseWays.ts';
import { siegeParams } from '../game/dayNight.ts';
import { DEATH_DISSOLVE_MS } from '../game/deathFx.ts';
import { spellSlowFactor } from '../game/freeze.ts';
import { floorsFor, heightGridAt, snapMob } from '../game/localPath.ts';
import { dryFor, staysAshore } from '../systems/shore.ts';
import { think } from '../game/mobBrain.ts';
import { sharedLights } from '../game/lights.ts';
import type { HazardKind } from '../game/mobHazards.ts';
import { emitMobKill } from '../game/mobKillBus.ts';
import { provokeCreature } from '../game/mobTypes.ts';
import { childAt } from '../game/heroes.ts';
import { DECOY, hunted, inHerLight, LOW, type Prey } from '../game/mobPrey.ts';
import { isSliding, stepSlides } from '../game/mobSlide.ts';
import { applyMobUpdate, buildMobPayload, type MobAttack } from '../game/mobStateSync.ts';
import { holdStagger, strikesToApply } from '../game/perfectDodge.ts';
import { drainKnockback } from '../game/shove.ts';
import { simSeed, simStream } from '../game/simRandom.ts';
import { spared } from '../game/spare.ts';
import { startle } from '../game/wildLife.ts';
import { worldNow } from '../game/worldClock.ts';
import { GameMethods } from '../GameMethods.ts';
import { players } from '../net/players.ts';
import { net } from '../net/role.ts';
import { makeGroupPlacer } from '../night/groupPlacement.ts';
import { turnAwayFromCalm } from '../night/hearthCalm.ts';
import { toldBlow } from '../night/might.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { sweepExpiredCorpses } from '../systems/corpseSweep.ts';
import { makeSpawnMob } from '../systems/spawnMob.ts';
import { breaksHere, breakShield, halvesOf, mendAll, stormAnswers } from '../systems/traitRules.ts';
import { runSpawnPlacement, spawnCandidates } from '../systems/spawnPlacement.ts';
import { chunkOf } from '../world/chunkLayout.ts';
import { zoneTier } from '../world/zoneTier.ts';
import type { Triple } from '../types/place.ts';
import { openAir } from './aloft.ts';
import type { Land } from './land.ts';

const MIND_S = 1 / 15;
/** The most alive at once in one world, whoever is where. */
const MOST = 180;
/** A monster nobody is within this of is gone, metres. */
const FAR_M = 110;
/** None is set down nearer to anyone than this. */
const SEEN_M = 28;
/** The land round one player holds this share of what it holds round somebody alone, for each other player near them. */
const NEAR_M = 8, FEET_M = 0.5, HAND_M = 1, EYE_M = 1.6;

export function runWild(land: Land) {
  const store = useGameStore, S = store.getState;
  const ways = makeChaseWays();
  const paces = new Map<number, { x: number; z: number; vx: number; vz: number }>();
  const place = simStream('spawn-place');
  let focus = { x: 0, z: 0 }, turn = 0, owed = 0;

  const living = (x: number, z: number, r: number) => { let n = 0; for (const e of mobsQuery.entities) if (e.health > 0 && Math.hypot(e.position.x - x, e.position.z - z) < r) n += 1; return n; };
  const door = makeSpawnMob({
    getState: S,
    add: (e) => ecs.add(e),
    // The cap is each neighbourhood's, and the whole world's over it.
    liveCount: () => (mobsQuery.entities.length >= MOST ? Infinity : living(focus.x, focus.z, FAR_M)),
    player: () => focus,
    rng: simStream('spawn-roll'),
    lights: sharedLights,
  });
  store.setState({
    getMobFloor: land.floor, getMobGroundLevel: land.top, getGroundRev: land.rev, isSpawnChunkLoaded: true,
    spawnMob: door.spawnMob,
    ambientGroups: makeGroupPlacer({ getState: S, spawn: door.spawnMob, mobs: () => mobsQuery.entities, rng: simStream('groups'), lights: sharedLights }),
  });

  /* ---------- what is done to them ---------- */

  GameMethods.killMob = (e: Mob, source = 'player') => {
    emitMobKill(e.type, [e.position.x, e.position.y, e.position.z], attributionSource(source), e);
    e.dyingUntil = performance.now() + DEATH_DISSOLVE_MS;
    halvesOf(e);
  };
  // What a blow takes was worked out where it was struck, wear and ice and all; here it is taken, and what comes of it for everybody is done, as
  // it is on the page of a friend who leads (systems/CombatSystem.tsx). That it reels is for the page that struck it to say (net/mobSync.ts).
  GameMethods.damageMob = (id, damage = 0, type = 'physical', source = 'friend', seeps = false, told = {}) => {
    const e = mobsQuery.entities.find((m) => m.id === id);
    if (!e || !canPlayerDamage(e) || e.crusted || !(e.health > 0) || e.dyingUntil) return null;
    const now = worldNow(), light = toldBlow(players().find((p) => p.id === e.hitBy) ?? {});
    startle(e, now / 1000, now, S().isDay === false); // their page has counted what it is worth to find one asleep
    if (source === 'friend') { if (breaksHere(e, damage, type, light, told)) breakShield(e, now); stormAnswers(e, source, (h) => cast('slam', h.x, h.y ?? NaN, h.z, e.id, null, { r: h.r, warnMs: h.warnMs, damage: h.damage } as MobAttack)); }
    damage = spared(e, damage, source, now, () => !!told.wanted, seeps);
    if (!(damage > 0)) return e;
    e.health -= damage;
    if (!seeps) e.lastHit = performance.now(); // told to every page, which makes it flinch
    provokeCreature(e);
    if (e.health <= 0) { net.killed?.(e, source); GameMethods.killMob!(e, source); }
    return e;
  };

  const stepAir = openAir();

  /* ---------- what they do ---------- */

  const markOf = (e: Mob, prey: readonly Prey[]) => (e.prey === DECOY && e.lureAt) || (prey.find((q) => q.id === (e.prey ?? 0)) ?? prey[0]);
  const walledOff = (e: Mob, prey: readonly Prey[]) => {
    const p = markOf(e, prey);
    return Math.hypot(p.x - e.position.x, p.z - e.position.z) <= NEAR_M && !blowLands(land.floor, e.position, feetOf(e), p, feetUnderEye(p.y));
  };
  function withPace(p: Prey, dt: number): Prey {
    const was = paces.get(p.id), now = was ?? { x: p.x, z: p.z, vx: 0, vz: 0 };
    const leapt = !was || Math.hypot(p.x - was.x, p.z - was.z) > 40 * dt + 1;
    now.vx = leapt ? 0 : now.vx + ((p.x - now.x) / dt - now.vx) * 0.5;
    now.vz = leapt ? 0 : now.vz + ((p.z - now.z) / dt - now.vz) * 0.5;
    now.x = p.x; now.z = p.z;
    paces.set(p.id, now);
    return { ...p, vx: now.vx, vz: now.vz };
  }

  let marks = 0;
  /** A mark on the ground: every page judges it against its own player, as a friend's would. */
  const cast = (kind: HazardKind, x: number, y: number, z: number, owner: number, from: Triple | null, { r = NaN, warnMs = NaN, ttlMs = NaN, damage = NaN }: MobAttack) => {
    if (!Number.isFinite(y)) return;
    const [fx, fy, fz] = from ?? [x, y, z], of = (v: number, d: number) => (Number.isFinite(v) ? v : d);
    net.hazard?.({ id: marks += 1, kind, x, y, z, owner, r: of(r, 2.5), damage: of(damage, 0), warnMs: of(warnMs, 900), fx, fy, fz, ttlMs: of(ttlMs, 0), tickMs: 500, height: 4, burn: of(damage, 0) * 0.3, age: 0, ticks: 0, spared: 0, seen: false, slot: -1, trail: 0, px: fx, py: fy, pz: fz });
  };
  function strike(a: MobAttack, prey: readonly Prey[]) {
    const [x, y, z] = a.position, feet = y - FEET_M, to = prey.find((p) => p.id === a.prey);
    if (a.type === 'melee') { if (to) net.strike?.(to.id, a); return; }
    if (!a.at) return;
    const [tx, tz] = a.at, eye = to?.y ?? feet + EYE_M;
    if (a.type === 'projectile') net.arrow?.(a.position, [tx, eye, tz], { damage: a.damage, owner: a.id });
    else if (a.type === 'slam') cast('slam', tx, feet, tz, a.id, null, a);
    else if (a.type === 'line') cast('line', tx, feet, tz, a.id, [x, feet, z], a);
    else if (a.type === 'lob') cast('lob', tx, eye - EYE_M, tz, a.id, [x, y + HAND_M, z], a);
  }

  function mind(dt: number) {
    const now = worldNow(), s = S();
    const awake = players().filter((p) => p.alive && !p.away);
    const all = mobsQuery.entities.filter((e) => e.health > 0 && !e.isStatic && !e.remote);
    if (!all.length || !awake.length) return;
    const prey = hunted(awake.map((p) => withPace({ id: p.id, x: p.x, y: p.y, z: p.z, low: (p.health ?? 1) < LOW, spared: childAt(p.hero) }, dt)));
    ways.update(prey, now, land.floor, land.rev());
    const lights = s.isDay === false ? awake.filter((p) => childAt(p.hero)) : [];
    const mobs = all.map((e) => {
      const { x, y, z } = e.position, slow = e.gripped ? 0 : spellSlowFactor(e, now) * inHerLight(e.position, lights), ashore = staysAshore(e, e.isAggro ? markOf(e, prey) : null);
      if (e.passive || !(e.isAggro || Number.isFinite(e.marchX))) return buildMobPayload(e, { slow, now });
      return buildMobPayload(e, {
        slow, now, heightGrid: heightGridAt(x, z, y - FEET_M, dryFor(e, floorsFor(e, land.floor))),
        way: e.isAggro && !ashore ? ways.step(e.prey ?? 0, x, z, y - FEET_M) : null, walled: walledOff(e, prey),
      });
    });
    const { updates, attacks } = think({ type: 'TICK', playerPos: [prey[0].x, prey[0].y, prey[0].z], players: prey, now, delta: dt, mobs, night: s.isDay === false, turns: !s.isDay && s.nightCount >= 3 ? 3 : 2, wanderSeed: `sim:${simSeed()}` });
    const byId = new Map(all.map((e) => [e.id, e]));
    for (const a of strikesToApply(attacks, (id) => byId.get(id as number), now)) strike(a, prey);
    for (const u of updates) {
      const e = byId.get(u.id);
      if (!e || !(e.health > 0)) continue;
      const { x, y, z } = e.position;
      applyMobUpdate(e, u);
      if (isSliding(e) || e.gripped) { e.position.x = x; e.position.z = z; }
      holdStagger(e, now);
      if (e.gripped) e.position.y = y;
      else snapMob(e, dryFor(e, floorsFor(e, land.floor)), land.top, now);
    }
  }

  /** Once a second: the land round one player, each in turn, is filled as it would be round somebody alone. */
  function refill() {
    const s = S(), all = players().filter((p) => !p.away), here = all.filter((p) => p.alive);
    turnAwayFromCalm(mobsQuery.entities, s);
    for (const e of [...mobsQuery.entities]) if (!e.dyingUntil && e.health > 0 && !all.some((p) => Math.hypot(p.x - e.position.x, p.z - e.position.z) < FAR_M)) ecs.remove(e);
    if (!here.length || s.siege?.placing) return;
    const p = here[turn = (turn + 1) % here.length];
    focus = { x: p.x, z: p.z };
    const cap = siegeParams(s.isDay ? 0 : s.nightCount, zoneTier(p.x, p.z)).maxMobs, room = cap - living(p.x, p.z, FAR_M);
    if (room <= 0 || mobsQuery.entities.length >= MOST) return;
    const cx = chunkOf(p.x), cz = chunkOf(p.z), round: string[] = [];
    for (let x = -6; x <= 6; x++) for (let z = -6; z <= 6; z++) round.push(`${cx + x}_${cz + z}`);
    const want = Math.min(room, 3);
    let used = 0;
    runSpawnPlacement({
      candidateChunks: spawnCandidates(round, p.x, p.z), spawnCount: want, maxAttempts: 12, playerX: p.x, playerZ: p.z, rng: place,
      trySpawn(x, z) {
        if (used >= want || here.some((q) => Math.hypot(q.x - x, q.z - z) < SEEN_M)) return null;
        const n = S().ambientGroups?.place(x, z, { source: 'ambient', tickLeft: 3 - used, capFree: room - used }) ?? null;
        if (n != null) used += n;
        return n;
      },
    });
  }

  let filled = 0, mended = 0;
  return {
    step(dt: number, now: number) {
      sweepExpiredCorpses(mobsQuery.entities, now, (e) => ecs.remove(e));
      drainKnockback(mobsQuery.entities, land.floor);
      stepSlides(mobsQuery.entities, dt, land.floor);
      stepAir(dt);
      if (now - mended >= 200) { mended = now; mendAll(worldNow()); }
      owed = Math.min(owed + dt, 0.2);
      if (owed >= MIND_S) { mind(owed); owed = 0; }
      if (now - filled >= 1000) { filled = now; refill(); }
    },
    alive: () => mobsQuery.entities.filter((e) => e.health > 0).length,
  };
}
