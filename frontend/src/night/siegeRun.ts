// siegeRun.ts: the siege, run. The rules are night/siegeDirector.ts's, pure; this runs them on the world clock, so a
// pause or a hit-stop holds the night. At nightfall it plans the night and clears room with the horn; then once a second
// it launches the wave that is due, places its members as they come, moves every marcher's anchor (the AI worker walks to
// it) and lets those at the brazier drain the Hearth's flame. At dawn the siege ends and its marchers are let go. A night
// a reload cut off comes back with the save (game/cutSiege.ts) and goes on, with no horn: whoever had not fallen comes again.
import type { StoreApi } from 'zustand';
import type { EntityId, Mob } from '../ecs/entity.ts';
import type { GameState, Siege } from '../store/gameState.ts';
import type { Rng } from '../game/simRandom.ts';
import type { Flat, Point } from '../types/place.ts';
import { lightFor } from '../game/fireOut.ts';
import { childAt } from '../game/heroes.ts';
import { useGameStore } from '../store/useGameStore';
import { mobsQuery } from '../ecs/world.ts';
import { dress, rollTrait } from '../game/traits.ts';
import { EVENTS, on, emit } from '../game/eventBus.ts';
import { siegeParams } from '../game/dayNight.ts';
import { isBloodNight } from '../game/bloodMoon.ts';
import { retireMob } from '../game/retireMob.ts';
import { litLights, nearestLit, objectiveFor, type Objective } from '../game/lights.ts';
import { SHRINE_RISE_M } from '../game/frontier.ts';
import { worldNow, isWorldFrozenNow } from '../game/worldClock.ts';
import { surfaceBlockAt } from '../world/climate.js';
import { zoneTier } from '../world/zoneTier.ts';
import {
  type HornRow, type March, type Member, type NightPlan, type Pace, type Wave, FIRST_WAVE_S,
  planNight, thinned, landScoreFrom, hornPace, nextWave, hornClearance, hornSweep, standOff, STAND_DEPTH_M, marchStep, ROUT, routPoint, toughness, fierceness, nextPress, PRESS,
} from './siegeDirector.ts';
import { type Asks, type Might, FIRE_LOST, NEAR_M, NOVICE, homeNight, folk, metAs, strangersMight, strangersNight, vigilNight } from './might.ts';
import { depthOf, type Depth } from '../game/dark.ts';
import { asByDay, scaledStats } from './encounters.ts';
import { LEND_WAVE, LEND_NOTICE, lendsRoar, lendPatch } from './hearthLend.ts';
import { buildAnchor } from './buildMemory.ts';
import { OUT_MOST } from '../game/homeRoster.ts';
import { AWAY_SHARE, FAR_NOTICE, FAR_NOTICE_ALL, FLAME_REACH_M, flameStep, flameShown, heldOff, wallsAt } from './hearthFlame.ts';
import { HEARTH_BRAZIER } from '../world/homeAnchor.js';
import { wayToFire } from '../world/villageWays.js';
import { simStream } from '../game/simRandom.ts';
import { riftCalmHere } from '../missions/rift/here.ts';
import { act, isNumber, leadsWorld, net, onAct } from '../net/role.ts';
import { players as everyone } from '../net/players.ts';

/** Members placed a second, across every wave (the spawner's own refill rate). */
export const PLACE_PER_TICK = 4;
/** How long one of the `many` stands, of what the group it came beside does: a strong hero sweeps through them. */
const MANY_STAND = 0.7;
/** And they wait while so many stand already: a phone draws and moves every one of them. */
const MANY_AT_ONCE = 24;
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
/** A lantern, a shrine or a build near the player draws the fire's own to it, and holds each of them this long once it stands there, ms: it buys the
 *  Hearth time. Then they go on to the fire. Held for good, one lantern made the fire safe all night. */
export const LURED_MS = 20000;
/** Who is this near what drew them stands at it, metres: a ring of them round one lantern. */
const LURE_M = 7;
/** Somebody this high over the land is up on the Ember Rift's island, metres. */
const ALOFT_M = 12;
/** The Hearth's pad is stamped about the world's origin (world/homeAnchor.js): the siege's centre and its compass. */
const HOME = Object.freeze({ x: 0, z: 0 });

const far = (a: Flat, b: Flat) => Math.hypot(a.x - b.x, a.z - b.z);
const nearestOf = (x: number, z: number, list: readonly Flat[]) => {
  let best = list[0];
  for (const p of list) if (Math.hypot(p.x - x, p.z - z) < Math.hypot(best.x - x, best.z - z)) best = p;
  return best;
};

/** Who ends the night in place of its captain (night/lords/run.ts). */
export interface NightLord {
  /** The kind of the one that comes on night `night`, or null: the captain it always was. */
  who: (night: number) => string | null;
  /** Where it comes up, near who it comes for; null where there is no room, and it comes from the dark as the rest do. */
  where?: (prey: Flat) => Flat | null;
  /** What it carries into the world, and how strong it then stands there. */
  tag: () => Partial<Mob>;
  stand: (mob: Mob, night: number, might: Might) => void;
  /** The night is far gone: it comes now, whoever of the waves has not. */
  hurries: () => boolean;
  /** It is here, whole or in parts. */
  stands: () => boolean;
  /** One of its bodies fell; whether that was the last of it. */
  fell: (mob: Pick<Mob, 'id'>) => boolean;
  /** What it may ask of the siege: to count a body as its own, and to end the night lost. */
  bind: (door: { adopt(mob: Mob): void; /** `dark`: it put the fire out. */ lose(dark?: boolean): void }) => void;
}
/** How long the night waits for a shrine's light once a lord has put the fire out, ms: out to one and back on foot. */
const DARK_MS = 210_000;
/** While a lord fights, the rest of the night draws back and stands round it, this far from the middle of the fight, metres. */
const LOOKS_ON_M = 21;

/** What a siege director runs over: the game's own, or a test's. */
export interface SiegeDeps extends Pick<StoreApi<GameState>, 'getState' | 'setState'> {
  mobs: () => Iterable<Mob>;
  spawn: (x: number, z: number, type: string, tag: Pick<Mob, 'siegeRole' | 'siegeWave' | 'elite' | 'hunts'> & Partial<Mob>) => Mob | null;
  /** The living, one at least. */
  players: () => readonly (Flat & { /** Which hero they are: nobody hunts a child (game/heroes.ts). */ hero?: number })[];
  /** Whether nothing that walks can come to them: out at sea, up in the Ember Rift. */
  away?: (player: Flat) => boolean;
  now: () => number;
  rng: Rng;
  /** What decides who is out of the common: nobody, unless it is given. */
  dice?: Rng;
  landScore: (bearing: number) => number;
  emit: typeof emit;
  lend?: (night: number) => void;
  /** How strong whoever is here is; a beginner when absent. */
  might?: () => Might;
  /** What `night` asks of whoever is here, when it is not the whole of it. */
  meets?: (night: number) => Asks;
  /** The step of the dark that was picked for tonight (game/dark.ts); none when absent. */
  step?: () => number;
  /** The health of whoever has least of it, 0 to 1. */
  worst?: () => number;
  /** The Hearth's drain per marcher-second; night/hearthFlame.ts FLAME_DRAIN when absent. */
  flameDrain?: number;
  /** The player's beasts that stand by the Hearth. */
  guards?: () => number;
  lord?: NightLord;
  /** Whether a light for a fire that a lord put out can be had: then the night waits for it a while. */
  lightNear?: () => boolean;
}
/** Some of a wave that come together: whose turn it is to have them come, and the bearing the first of them stood on. */
interface Company { angle: number | null; turn: number }
interface Queued { wave: Wave; member: Member; group: Company; at: number }
/** A member of the plan by number, the same after a reload: the plan is the seed's and the night's. */
const numberOf = ({ wave, member }: Pick<Queued, 'wave' | 'member'>) => wave.index * 100 + wave.members.indexOf(member);

/** A siege director over `deps`. Each thing it does is idempotent where the clock can repeat it. */
export function createSiegeDirector(deps: SiegeDeps) {
  const { getState, setState, mobs, spawn, players, now, rng, dice = () => 1, guards = () => 0, landScore, emit: send, lend = () => {}, away: outOfReach = () => false, might = () => NOVICE, step = () => 0, meets = (night) => ({ night, share: 1, drains: 1 }), worst = () => 1, lord } = deps;
  let plan: NightPlan | null = null;
  let asks: Asks = { night: 1, share: 1, drains: 1 }; // as `meets` said at the horn
  let pace: Pace | null = null;
  let queue: Queued[] = []; // waiting for a place, `at` the world time it comes
  let turn = 0; // whose turn it is, among friends, to have a group come for them
  let lent = false;
  let lostFor = 0;
  let deep: Depth = depthOf(null); // what the step of the dark that was picked by day makes of it
  let press = 1; // how much of its weight it leans on them with, carried from night to night (siegeDirector.ts nextPress)
  let had = 1, low = 1; // the health of whoever has least: when the last wave came, and at its worst since
  let build: Objective | null = null; // the build anchor, read at the horn and at each launch (night/buildMemory.js)
  let flame: number | null = null; // the Hearth's flame, exact; the store holds its quarter (night/hearthFlame.js)
  let flameAt: number | null = null; // the world time of the last drain
  let darkUntil: number | null = null; // a lord put the fire out, and the night waits this long for a light (game/fireOut.ts darkHour)
  /** Those who went for the fire while nobody was near enough to see them: they stand there, and are met by whoever comes home. */
  let atFire: Queued[] = [];
  let waited = false; // whether nobody could be come for till now
  let walls = 0; // blocks the players set round it, at the last launch
  const tracks = new Map<EntityId, March | null>(); // the night's marchers alive, null for a fresh one
  const numbers = new Map<EntityId, number>(); // which of the plan's members each of them is
  const lured = new Map<EntityId, number>(); // since when each has stood at a light that is not the Hearth

  const unrout = (e: Mob) => {
    delete e.routed;
    delete e.routUntil;
    delete e.routFrom;
  };
  // A marcher let go is one of the day's mobs: untagged, a later night's horn may retire it for room, and the Hearth's
  // calm turns it away by day (night/hearthCalm.js).
  const release = () => {
    for (const e of mobs()) {
      if (!tracks.has(e.id)) continue;
      for (const k of ['marchX', 'marchZ', 'siegeRole', 'siegeWave', 'hunts'] as const) delete e[k];
      e.natural = e.letGo = true;
      unrout(e);
    }
    tracks.clear();
    numbers.clear();
    lured.clear();
    queue = [];
    atFire = [];
    plan = pace = build = flame = flameAt = darkUntil = null;
    lostFor = 0;
  };

  /** Whoever the night can come for; everyone, when it can come for nobody. */
  const prey = () => { const all = players(), here = all.filter((p) => !outOfReach(p)); return here.length ? here : all; };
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
  const rows = (): HornRow[] => [...mobs()].map((e) => ({ id: e.id, x: e.position.x, z: e.position.z,
    isAggro: e.isAggro, health: e.health, natural: e.natural, passive: e.passive }));
  /** Retire these mobs through the death dissolve. */
  const retire = (list: readonly EntityId[]) => {
    if (!list.length) return;
    const ids = new Set(list);
    for (const e of [...mobs()]) if (ids.has(e.id)) retireMob(e);
  };
  /** Retire the day's mobs least in play until `need` slots are free. */
  const clearRoom = (need: number) => {
    const p = atHome();
    retire(hornClearance(rows(), { px: p.x, pz: p.z, free: cap() - alive(), need }));
  };
  const writeSiege = (patch: Partial<Siege>) => {
    const { siege } = getState();
    if (siege) setState({ siege: { ...siege, ...patch } });
  };

  /** Stand `member` somewhere in the `halfAngle` about `bearing` from `centre`; its entity, or null. */
  const standIn = (centre: Flat, bearing: number, halfAngle: number, member: Member, tag: Parameters<SiegeDeps['spawn']>[3], clear: readonly Flat[]) => {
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
  const stand = ({ sectors }: NightPlan, { wave, member, group }: Queued) => {
    const list = players(), goes = prey();
    const mark = goes[group.turn % goes.length];
    const roaming = far(mark, HOME) > ROAM.away;
    const hunts = member.hunts || roaming;
    const centre = hunts && far(mark, HOME) > ROAM.out && !outOfReach(mark) ? mark : HOME;
    const tag = { siegeRole: member.role, siegeWave: wave.index, elite: member.elite, ...(hunts ? { hunts: true } : null), ...(member.role === 'captain' && lord?.who(asks.night) ? lord.tag() : null) };
    const own = sectors[member.side], up = member.role === 'captain' && lord?.who(asks.night) ? lord.where?.(mark) : null, risen = up ? spawn(up.x, up.z, member.type, tag) : null;
    const other = sectors[(member.side + 1) % sectors.length];
    const got = (up && risen ? { mob: risen, angle: Math.atan2(up.x - centre.x, centre.z - up.z) } : null)
      || (group.angle !== null && standIn(centre, group.angle, GROUP_SPREAD, member, tag, list))
      || standIn(centre, own.bearing, own.halfAngle, member, tag, list)
      || standIn(centre, other.bearing, other.halfAngle, member, tag, list)
      || standIn(centre, 0, Math.PI, member, tag, list);
    if (!got) return null;
    group.angle ??= got.angle;
    const { mob } = got;
    const stats = scaledStats(member.type, zoneTier(mob.position.x, mob.position.z), member.elite);
    const { hit, hold } = might();
    mob.health = mob.maxHealth = Math.round(stats.health * toughness(asks.night, hit) * press ** 0.6 * deep.tough * (member.many ? MANY_STAND : 1));
    mob.damage = Math.round(stats.damage * fierceness(asks.night, hold) * press * deep.fierce);
    // From the second night on a few have an answer of their own (game/traits.ts); who leads is as it always was.
    if (member.role === 'wave') dress(mob, rollTrait(member.type, asks.night - 1, dice(), dice(), deep.gifts), null);
    if (member.role === 'captain' && mob.missionLord) lord?.stand(mob, asks.night, { hit, hold });
    tracks.set(mob.id, null);
    return mob;
  };

  const place = (plan: NightPlan, t: number) => {
    // With everyone far from home the fire's own marchers go there unseen, and when somebody is back they are what stands at it.
    const away = everyoneAway();
    if (away) {
      const gone = queue.filter((q) => q.at <= t && !q.member.hunts && q.member.role === 'wave');
      if (gone.length) { atFire.push(...gone); queue = queue.filter((q) => !gone.includes(q)); }
    } else if (atFire.length) { for (const q of atFire) queue.push({ ...q, at: t, group: { angle: null, turn: turn++ } }); atFire = []; }
    if (away && players().every(outOfReach)) { waited = true; return; } // the rest wait for them, not on the sea's bed
    if (waited) { waited = false; let n = 0; for (const q of queue) if (q.at <= t) q.at = t + 1000 * n++; } // and meet them one by one, not all on the beach
    // The captain comes first, and into a full world as well: what nobody fought must not keep the night's end out of it.
    const crowded = alive() >= MANY_AT_ONCE;
    const due = queue.filter((q) => q.at <= t && !(crowded && q.member.many)).sort((a, b) => Number(b.member.role === 'captain') - Number(a.member.role === 'captain'));
    const room = Math.min(PLACE_PER_TICK, due.length);
    if (!room) return;
    if (cap() - alive() < room) clearRoom(room);
    let budget = Math.max(due[0].member.role === 'captain' ? 1 : 0, Math.min(room, cap() - alive()));
    const members: Siege['members'] = [];
    const byWave = new Map<number, number[]>();
    let captainId: number | null = null;
    for (const item of due) {
      if (budget <= 0) break;
      const mob = stand(plan, item);
      if (!mob) continue;
      budget -= 1;
      queue.splice(queue.indexOf(item), 1);
      numbers.set(mob.id, numberOf(item));
      const { index } = item.wave;
      const { role } = item.member;
      if (role === 'captain') captainId = mob.id;
      // Where it was placed, kept: a marcher is off its ring within seconds.
      members.push({ id: mob.id, wave: index, role, hunts: !!mob.hunts, x: mob.position.x, z: mob.position.z });
      byWave.set(index, [...(byWave.get(index) ?? []), mob.id]);
    }
    if (!members.length) return;
    const s = getState().siege;
    writeSiege({ members: [...(s?.members ?? []), ...members], captainId: captainId ?? s?.captainId ?? null, alive: tracks.size });
    for (const [w, ids] of byWave) send(EVENTS.siegeWave, plan.night, w + 1, ids);
    if (!lent && byWave.has(LEND_WAVE - 1)) {
      lent = true;
      lend(plan.night);
    }
  };

  /** A wave's members join the queue, all but those who fell before a reload. */
  const call = (wave: Wave, t: number) => {
    const felled = getState().siege?.felled ?? [];
    const groups = new Map<number, Company>();
    for (const member of wave.members) {
      const group = groups.get(member.group) ?? { angle: null, turn: turn++ };
      groups.set(member.group, group);
      if (!felled.includes(numberOf({ wave, member }))) queue.push({ wave, member, group, at: t + member.afterS * 1000 });
    }
  };

  /** Launch the wave that is due. */
  const launch = (plan: NightPlan, was: Pace, t: number) => {
    let standing = 0;
    for (const e of mobs()) if (tracks.has(e.id) && e.health > 0 && e.siegeWave === was.launched - 1) standing++;
    for (const q of queue) if (q.wave.index === was.launched - 1) standing++;
    pace = nextWave(plan, was, { now: t, standing });
    // Late in the night its lord waits for nobody, or the dawn would come first.
    if (was.launched < plan.waves.length && lord?.who(plan.night) && lord.hurries()) pace = { launched: plan.waves.length, at: t, thinnedAt: null };
    if (pace.launched === was.launched) return;
    const left = worst();
    if (was.launched > 0) press = nextPress(press, { had, low, left, waves: plan.waves.length - was.launched, late: was.thinnedAt === null }, step());
    had = low = left;
    call(plan.waves[pace.launched - 1], t);
    // Who was passed over for its lord comes no more, after a reload neither.
    const passed = plan.waves.slice(was.launched, pace.launched - 1).flatMap((wave) => wave.members.map((member) => numberOf({ wave, member })));
    writeSiege({ wave: pace.launched, ...(passed.length ? { felled: [...getState().siege?.felled ?? [], ...passed] } : null) });
    readBuild();
  };

  const everyoneAway = () => players().every((p) => far(p, HOME) > ROAM.away);

  /** Where the player is building now: a goal for the fire's marchers beside the lit lights, never a light itself. */
  const readBuild = () => {
    const p = atHome();
    build = buildAnchor(getState().worldBlocks, { nearX: p.x, nearZ: p.z });
    walls = wallsAt(getState().worldBlocks, HOME);
  };

  const anchor = (e: Mob, x: number, z: number) => { e.marchX = x; e.marchZ = z; };

  /** Out of the lord's way: to its own place on a ring about the fight, where it stands and turns on nobody. */
  const looksOn = (e: Mob, a: Flat, b: Flat) => {
    const x = (a.x + b.x) / 2, z = (a.z + b.z) / 2, turn = Math.atan2(e.position.x - x, e.position.z - z);
    // It goes out along its own bearing, and stops once it is there.
    const near = Math.hypot(e.position.x - x, e.position.z - z) < LOOKS_ON_M - 3;
    e.routed = true; e.isAggro = false;
    if (near || e.marchX == null) anchor(e, Math.round(x + Math.sin(turn) * LOOKS_ON_M), Math.round(z + Math.cos(turn) * LOOKS_ON_M));
    else anchor(e, e.position.x, e.position.z);
    tracks.set(e.id, null);
  };

  /** Point every marcher at its goal: a hunter at the nearest player, the rest at the fire, past whatever light draws them off for a while. One already in a fight is
   *  its own (workers/ai.worker.js); its anchor stands ready for when it loses its foe. */
  const march = (t: number) => {
    const lights = litLights(getState());
    const near = objectiveFor(atHome(), build ? [...lights, build] : lights), hearth = lights.find((l) => l.kind === 'hearth');
    // While the fire burns what hunts looks past a child, and goes for it where there is nobody else.
    const list = prey(), hunted = list.filter((p) => !hearth || !childAt(p.hero));
    const seen = new Set<EntityId>(), lordly = lord?.stands() ? [...mobs()].find((e) => e.missionLord && e.health > 0) : null;
    const ring = lordly ? nearestOf(lordly.position.x, lordly.position.z, list) : null;
    for (const e of mobs()) {
      if (!tracks.has(e.id) || !(e.health > 0)) continue;
      seen.add(e.id);
      if (lordly && ring && !e.missionLord && e.siegeWave !== lordly.siegeWave) { // its own guards fight beside it
        looksOn(e, lordly.position, ring); continue; }
      if (e.routed) continue;
      if (near.kind !== 'hearth' && near.kind !== 'player' && !lured.has(e.id) && !e.hunts && far(e.position, near) <= LURE_M) lured.set(e.id, t);
      // Whoever has stood at it long enough goes on to the fire, or with no fire left, after the players.
      const fire: Objective = t - (lured.get(e.id) ?? Infinity) >= LURED_MS ? hearth ?? { kind: 'player', x: e.position.x, z: e.position.z } : near;
      if (fire.kind === 'player') e.hunts = true; // no fire left to go for
      const { x, z } = e.position;
      const p = e.hunts && hunted.length ? nearestOf(x, z, hunted) : null;
      // Whole metres: a friend's browser is told of every change.
      const goal = p ? { x: Math.round(p.x), z: Math.round(p.z) } : fire;
      if (e.isAggro) {
        tracks.set(e.id, null);
        if (!p || e.marchX == null) anchor(e, goal.x, goal.z);
        continue;
      }
      const step = marchStep(tracks.get(e.id), { x, z, now: t, goal });
      // To the Hearth's fire it goes between the houses (world/villageWays.js); round a snag, or at a player, straight.
      const way = !p && step.mode === 'march' && fire.kind === 'hearth' ? wayToFire(x, z) : null;
      anchor(e, way ? way.x : step.anchorX, way ? way.z : step.anchorZ);
      if (step.mode === 'lost') e.hunts = true; // it cannot reach the fire: it turns on the players, or starts over
      tracks.set(e.id, step.mode === 'lost' ? null : step);
    }
    for (const id of tracks.keys()) if (!seen.has(id)) tracks.delete(id);
  };

  /** The night cannot end without its captain: one gone with no kill comes again with the next placement. */
  const keepCaptain = (plan: NightPlan, t: number) => {
    const captainId = getState().siege?.captainId ?? null;
    if (lord?.stands()) { lostFor = 0; return; }
    lostFor = captainId !== null && !tracks.has(captainId) ? lostFor + 1 : 0;
    if (lostFor < LOST_TICKS) return;
    lostFor = 0;
    const wave = plan.waves[plan.waves.length - 1];
    queue.push({ wave, member: wave.members[wave.members.length - 1], group: { angle: null, turn: turn++ }, at: t });
    writeSiege({ captainId: null });
  };

  /** Each routed marcher keeps running from its light until its rout ends, then marches afresh. A lord turns its back by itself as well, on
   *  its way to the fire (night/lords/fight.ts thirsts), and that is not a rout to end here. */
  const routs = (t: number) => {
    for (const e of mobs()) {
      if (!e.routed || !tracks.has(e.id) || (e.missionLord && !e.routFrom)) continue;
      if (e.routFrom && t < (e.routUntil ?? 0)) {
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
  const drain = (t: number) => {
    const s = getState();
    const shown = s.hearthFlame ?? 1;
    if (flame === null || flameShown(flame) !== shown) flame = shown;
    const dt = flameAt === null ? 0 : Math.max(0, (t - flameAt) / 1000);
    flameAt = t;
    if (s.hearthLit !== true || !(flame > 0)) return;
    let near = 0;
    const alone = prey().every((p) => childAt(p.hero));
    for (const e of mobs()) if (tracks.has(e.id) && (alone || !e.hunts) && far(e.position, HEARTH_BRAZIER) <= FLAME_REACH_M) near++;
    const away = everyoneAway();
    if (away) near += Math.max(0, atFire.length - heldOff({ walls, guards: guards() })) * AWAY_SHARE;
    flame = flameStep(flame, near * asks.drains * deep.drains, dt, deps.flameDrain);
    const next = flameShown(flame);
    if (next === shown) return;
    setState({ hearthFlame: next });
    if (away && next > 0) { const vars = { n: Math.round(next * 4) }; s.addNotification?.(FAR_NOTICE, 'danger', { vars }); net.tell?.(FAR_NOTICE_ALL, 'danger'); }
  };

  /** Night `night` from its horn, or from the wave where a reload cut it off. */
  const begin = (night: number, { wave, felled }: Pick<Siege, 'wave' | 'felled'>) => {
    retire([...tracks.keys()]);
    release();
    const seed = getState().worldSeed ?? 0;
    asks = meets(night);
    deep = depthOf({ step: step() });
    // It keeps its own number, by which the clock and a save know it.
    plan = { ...thinned(thinned(planNight({ night: asks.night, seed, blood: asks.night === night && isBloodNight(seed, night), landScore, lord: lord?.who(night) ?? null, deep }), asks.share), deep.crowd, true), night };
    const come = plan.waves.slice(0, wave);
    lent = come.length >= LEND_WAVE;
    pace = { ...hornPace(now()), launched: come.length };
    press = Math.min(PRESS.most + PRESS.deep * step(), 1 + (press - 1) * PRESS.kept);
    low = 1;
    setState({ siege: {
      night, theme: plan.theme, blood: plan.blood,
      bearings: plan.sectors.map((c) => c.bearing), halfAngles: plan.sectors.map((c) => c.halfAngle),
      wave: come.length, waves: plan.waves.length, felled, alive: 0, members: [], captainId: null,
      // The night's monsters are this director's alone: the ambient refill waits for dawn (systems/SpawnerSystem.jsx).
      placing: true,
    } });
    const p = atHome();
    retire(hornSweep(rows(), { px: p.x, pz: p.z }));
    for (const w of come) call(w, now() + FIRST_WAVE_S * 1000);
    clearRoom(queue.length || plan.waves[0].members.length);
    readBuild();
  };

  lord?.bind({
    adopt(mob) { tracks.set(mob.id, null); },
    lose(dark = false) {
      if (!plan || !getState().siege) return;
      release();
      if (dark && deps.lightNear?.()) { writeSiege({ broken: true, dark }); return; }
      writeSiege({ broken: true });
      getState().startDawnRush?.();
    },
  });

  /** One of the plan is out of it for good: it is not called again after a reload, unless the night's lord still `stands` in another body. Whether it was still marching. */
  const over = (id: EntityId, stands = false): boolean => {
    const { siege } = getState(), number = numbers.get(id);
    if (siege && number !== undefined) { numbers.delete(id); if (!stands) writeSiege({ felled: [...siege.felled, number] }); }
    if (!tracks.delete(id)) return false;
    writeSiege({ alive: tracks.size });
    return true;
  };

  return {
    nightfall(night: number) { begin(night, { wave: 0, felled: [] }); },
    dawn() {
      release();
      setState({ siege: null });
    },
    tick() {
      const { siege, isDay, nightCount } = getState();
      if (siege?.cut) {
        if (isDay || siege.night !== nightCount) setState({ siege: null });
        else begin(siege.night, siege);
      }
      if (siege?.dark) {
        darkUntil ??= now() + DARK_MS; // after a reload the whole of it again: the light that was in somebody's hand is not there any more
        if (isDay || getState().hearthFlame > 0 || now() > darkUntil) { darkUntil = null; writeSiege({ dark: undefined }); getState().startDawnRush?.(); }
      }
      if (!plan || !pace) return;
      const s = getState();
      if (!s.siege || s.siege.night !== plan.night || s.isDay) {
        release();
        if (s.siege) setState({ siege: null });
        return;
      }
      const t = now();
      low = Math.min(low, worst());
      routs(t);
      if (s.siege.broken) return;
      launch(plan, pace, t);
      place(plan, t);
      march(t);
      keepCaptain(plan, t);
      drain(t);
      if (getState().siege?.alive !== tracks.size) writeSiege({ alive: tracks.size });
    },
    /**
     * A mob died (the kill bus). The captain's death breaks the siege here, synchronously: a kill usually lands in a
     * hitstop, which holds the timer, and the dawn rush should start on the blow. The marchers lose their anchors and go
     * back to their own ways; the clock then rushes to dawn (game/dayNight.js clockStep).
     */
    kill(entity: Pick<Mob, 'id'> | null | undefined) {
      const s = getState();
      if (!plan || !s.siege || s.siege.broken || entity?.id == null) return;
      const ends = lord?.who(plan.night) ? !!(entity as Mob).missionLord : entity.id === s.siege.captainId;
      const stands = ends && !!lord?.who(plan.night) && tracks.has(entity.id) && !lord.fell(entity);
      if (!over(entity.id, stands) || !ends || stands) return;
      const { night } = plan;
      release();
      writeSiege({ broken: true });
      send(EVENTS.siegeBroken, night, entity.id);
      s.startDawnRush?.();
    },
    /** A mob went into somebody's squad: it does not come at them again after a reload. */
    bound(id: EntityId) { if (plan && !getState().siege?.broken) over(id); },
    /** A player rose at the light at (x, z): every live marcher within ROUT.radiusM of it runs from it for ROUT.ms.
     *  Returns how many were routed. */
    rout(x: number, z: number) {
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
    /** @internal the plan in force, for tests. */
    get plan() { return plan; },
  };
}

/** Run the siege in the game: called once by installNight with the `lord` that ends it, and by a world of `strangers`. Returns the stop. */
export function startSiegeDirector({ strangers = false, lord }: { strangers?: boolean; lord?: NightLord } = {}) {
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
    players: () => {
      const living = everyone().filter((p) => p.alive);
      // Strangers who are far out on their own errands neither call the night to them nor keep its captain from who stands by the fire.
      if (strangers && everyone().some((p) => far(p, HOME) < NEAR_M)) { const home = living.filter((p) => far(p, HOME) < NEAR_M); return home.length ? home : [HOME]; }
      return living.length ? living : [store.getState().playerPosition ?? HOME];
    },
    away: (p) => { const land = surfaceBlockAt(p.x, p.z); return land.isWater || riftCalmHere(p.x, p.z) && ((p as Partial<Point>).y ?? 0) > land.surfaceY + ALOFT_M; },
    might: () => (strangers ? strangersMight(folk(everyone()), HOME) : metAs(store.getState(), everyone())),
    step: () => (strangers ? 0 : store.getState().dark.step),
    // A program that stands by the fire and waits is nobody to send more monsters for.
    meets: (night) => (strangers ? strangersNight(folk(everyone()).filter((p) => p.alive), HOME, night) : store.getState().vigil ? vigilNight(night, store.getState().fellTo[FIRE_LOST], folk(everyone()).length) : homeNight(night, store.getState().fellTo[FIRE_LOST], store.getState().dark.step)),
    // Among strangers the middle one's by the Hearth: neither who fell far away nor a page that calls itself dying makes the night easy for all.
    worst: () => { const all = (strangers ? folk(everyone()) : everyone()).filter((p) => !strangers || far(p, HOME) < NEAR_M).map((p) => (p.alive ? p.health ?? 1 : 0)).sort((a, b) => a - b); return strangers ? all[all.length >> 1] ?? 1 : Math.min(...all); },
    now: worldNow,
    rng: simStream('siege'),
    dice: simStream('siege-traits'),
    guards: () => Math.min(OUT_MOST, store.getState().home.length),
    landScore: landScoreFrom(surfaceBlockAt, HOME.x, HOME.z),
    emit,
    lord,
    ...(!strangers && { lightNear: () => !!lightFor(store.getState().litShrines, HOME) }),
    lend: (night) => emit(EVENTS.hearthLends, night),
  });
  let burned = true; // at the horn: a night begun without a fire has none to lose
  /** A night that had come for the fire is over: it held, or the next one asks a little less. */
  const tell = () => {
    const { siege, hearthLit, hearthFlame, fellTo: { [FIRE_LOST]: lost = 0, ...rest } } = store.getState();
    if (strangers || !siege || !burned || !hearthLit) return;
    store.setState({ fellTo: hearthFlame > 0 ? rest : { ...rest, [FIRE_LOST]: Math.min(9, lost + 1) } });
  };
  const offs = [
    on(EVENTS.nightfall, (night) => { burned = store.getState().hearthFlame > 0; if (leadsWorld()) director.nightfall(night); }),
    on(EVENTS.dawn, () => { if (leadsWorld()) { tell(); director.dawn(); } }),
    // Each player's fire is their own, so each browser lends to its own.
    on(EVENTS.hearthLends, (night) => {
      const s = store.getState();
      if (!lendsRoar({ ...s, night })) return;
      store.setState(lendPatch());
      s.addNotification?.(LEND_NOTICE, 'success');
    }),
    on(EVENTS.mobKill, (type, position, source, entity) => director.kill(entity)),
    on(EVENTS.mobBound, (id) => director.bound(id)),
    on(EVENTS.lightHome, () => { if (leadsWorld()) director.rout(HEARTH_BRAZIER.x, HEARTH_BRAZIER.z); }),
    on(EVENTS.risen, (kind, x, z) => { act('night.risen', { x, z }); }),
    // The siege is the leader's, and so is its word on where a light burns, and on who can have risen there: a friend is seen where they lay, or
    // at the light already, and either way it is the light nearest to them.
    onAct('night.risen', (at, by) => {
      const { x, z } = at ?? {};
      if (!isNumber(x) || !isNumber(z)) return;
      const l = nearestLit(by.x, by.z, litLights(store.getState()));
      if (l && Math.hypot(l.x - x, l.z - z) < SHRINE_RISE_M + 2) director.rout(x, z);
    }),
  ];
  // Dusk may have come before this chunk did. A load keeps no nightfall, so one that is there is this visit's, and told to nobody. A siege
  // that came with a save waits for the first tick.
  const { isDay, siege, nightCount, lastNightfall } = store.getState();
  if (!isDay && !siege && lastNightfall?.night === nightCount && leadsWorld()) director.nightfall(nightCount);
  const timer = setInterval(() => {
    // A night that a save cut off waits at the title for its player.
    if (store.getState().atTitle || isWorldFrozenNow()) return;
    asByDay(mobsQuery.entities);
    if (leadsWorld()) director.tick();
  }, 1000);
  return () => {
    clearInterval(timer);
    for (const off of offs) off();
  };
}
