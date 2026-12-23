// siegeDirector.js — the siege's rules, pure (W3-A task script, unit N4; the encounters-siege plan's Move C). N5's
// director (night/siegeRun.js) runs them on the world clock and places what they plan through the store's spawnMob;
// nothing here touches the store, the world or a clock. Everything is derived from the night's number, the zone tier and the
// world, so nothing about a siege is saved: a reload mid-night ends it (no mob is saved), and the same night in the same
// world plans the same siege.
import type { EntityId } from '../ecs/entity.ts';
import { ELITE_RANKS, type EliteRank } from '../game/eliteRank.ts';
import type { Rng } from '../game/simRandom.ts';
import type { Flat } from '../types/place.ts';
import { HALF_CYCLE_UNITS, CYCLE_UNITS } from '../game/dayNight.ts';
import { MOB_TYPES } from '../game/mobTypes.ts';
import { SEA_LEVEL } from '../world/oceanProfile.js';
import { WARD_RADIUS_M } from '../game/lights.ts';

/** Where a wave comes from: a bearing on the compass, radians, and how far to each side of it a member may stand. */
export interface Sector { bearing: number; halfAngle: number; /** No land of its own: searched wide. */ fallback: boolean }
export interface Member {
  type: string;
  role: 'wave' | 'captain';
  elite: EliteRank | null;
  /** Its health, and its blow's damage, times its type's: a crowned one is stronger, not only crowned. */
  scale: number;
  blow: number;
  bearingIndex: number;
  /** Units after its wave's own. */
  delayUnits: number;
}
export interface Wave { index: number; atUnit: number; members: Member[] }
export interface NightPlan { night: number; sectors: Sector[]; waves: Wave[]; total: number }
/** What the horn reads of a mob. */
export interface HornRow extends Flat {
  id: EntityId; health: number; isStatic?: boolean; isAggro?: boolean; natural?: boolean; passive?: boolean;
  /** Of the siege, or of a shrine's hold: never sent off. */
  siegeRole?: string;
}
/** How a marcher's way has gone so far, and the point it walks to now. */
export interface March {
  mode: 'march' | 'side' | 'hunt';
  anchorX: number; anchorZ: number;
  fromX: number; fromZ: number; since: number;
  tries: number; side: number; until: number; sideX: number; sideZ: number;
  objX: number; objZ: number; best: number;
}

/** Where each wave launches, in units into the night's 600 (0, 72 and 152 s at 2.5 units a second). */
export const WAVE_UNITS = Object.freeze([0, 180, 380]);
const BASE = [2, 2, 3];
const GROWTH = [0.5, 0.75, 1.0];
/** Night 1's waves. At 2, 2 and 3 a steady player near the Hearth met each marcher alone: 30 s engaged and the flame
 *  never dimmed (J1 on a66ce1fe); at 3, 3 and 4, even with the pairs 12 s apart, a player who held the fire killed each
 *  wave in about 20 s: 47 and 50 s engaged and the flame never dipped, though health fell to 42 % (J1 on 2544f7dc, two
 *  takes). Two pairs a wave keep a second pair coming while the first is fought, so one can reach the brazier. Wave 3
 *  stays at 4 (three and its captain): night 1's cap at tier 0 fits 12 members from a full day's population with nothing
 *  killed, not 13. The later nights keep their sizes (night 2 at 3, 3 and 5, its captain at x2.4): at 4, 4 and 6 its
 *  first two waves and a day's 16 filled the cap of 24 and wave 3 never stood up for a player who killed nothing. */
const NIGHT_ONE_WAVES = Object.freeze([4, 4, 4]);
/** Within a wave the members come in pairs this far apart (12 s), and wave 3's captain one gap after its last pair. A
 *  wave placed at once was met and killed in about 15 s, and the night's other minute was spent waiting at the fire
 *  (J1 on 4f07da78: 45 s engaged of the brief's 60); a pair still lets one marcher reach the brazier while the player
 *  fights the other, and the captain, whose fall ends the night, comes after the wave rather than at its head. */
export const MEMBER_GAP_UNITS = 30;
/** Night 1's pairs come further apart (28 s): at 12 s a steady defender met the second pair while the first still
 *  stood, and a hostile within 8 m of them added up to 53 and 54 s of the brief's 60 (J1 on 39e380b5, two takes); at
 *  16 s, 47 to 61 s over ten takes, a wave's fighting done in 10 to 20 s of the trace (J1 on f9053db1); at 20 s, 67 and
 *  58 s (J1 on 40ac478f), each pair still fought alone. The engaged time is the union of the pairs' fights, so the gap
 *  that keeps them apart adds to it without a second foe at once; about half of the added time has shown up as
 *  engaged. Night 1's waves are its smallest, so the wider gap still lands each wave and its captain well before the
 *  next. With the day's hostiles sent off at the horn (hornSweep), the waves alone held 54 to 58 s engaged at 73 to 76 %
 *  health (J1 on f5139eb5 and 10586411, the takes whose day left only 2 hostiles), so the pairs come 28 s apart: four gaps
 *  a night, about half of each added 4 s showing up as engaged. The captain comes at unit 520 of the night's 600, 32 s
 *  before the dawn its fall brings on early. */
export const NIGHT_ONE_GAP_UNITS = 70;
/** The units between a wave's pairs on night `night`. */
export const memberGapUnits = (night: number) => (night <= 1 ? NIGHT_ONE_GAP_UNITS : MEMBER_GAP_UNITS);
/** No wave holds more than this many. */
export const WAVE_CAP = 10;
/** The hub's four static NPCs, which the spawner's alive count includes. @internal the cap claim's test reads it. */
export const HUB_SLOTS = 4;
/** The captain's health, x its type's: night 1's is gentle. */
export const CAPTAIN_SCALE = Object.freeze({ firstNight: 1.6, later: 2.4 });
/** Night 1's wave marchers, by wave, stand at this much of a husk's health. At a husk's own, a defender by the fire cut
 *  each down in about 4 s and the night's twelve held a hostile within 8 m of them for 47 to 54 s of the brief's 60 (J1
 *  on 39e380b5 and dc53c830). At 1.25 in every wave a level-1 defender fell to 26 % in wave 1 and kept over 80 % of a
 *  levelled bar after it (J1 on c264a90f), so wave 1 stays a husk's own. At 1.4 the levelled bot's 10 s trace never
 *  read below 80 % in waves 2 and 3, and it stood idle at the fire for about 40 of each wave's 72 s (J1 on 8c63a209,
 *  two takes: 56 and 45 s engaged, lowest health 49 and 43 %, in wave 1). At 1.8 waves 2 and 3 still took the bot no
 *  lower than 80 and 86 % of its bar, fought 18 to 24 s each, and the night held 59 and 68 s engaged (J1 on 0c4e8763,
 *  two takes), so they carry 2.4: a later wave presses about as hard as the first, against a bar that has levelled.
 *  With the pairs 28 s apart each marcher is fought alone, and wave 1 at a husk's own held only 13 to 19 s engaged at
 *  79 to 91 % health over sixteen takes (J1 on b4192504 to 605b53e3), a third of a later wave's 21 to 31 s, so the
 *  night ran 55 to 71 s: wave 1 carries 1.6, about 4 s more by the later waves' rate of about 7 s a unit of scale.
 *  Later nights bring more marchers and ember elites instead. */
export const NIGHT_ONE_MARCHER_SCALE = Object.freeze([1.6, 2.4, 2.4]);
/** The horn clears room only among mobs farther than this from the player, farthest first, so what it retires is the
 *  day's population least in play; at 30 m a mob can still be seen leave, which is why it goes through the death
 *  dissolve rather than vanishing. */
export const CLEAR_BEYOND_M = 30;
/** A marcher that moves less than `moveM` in `windowMs` of world time sidesteps `sideM` for `sideMs`; after `tries`
 *  sidesteps it hunts the player instead. */
export const STUCK = Object.freeze({ moveM: 1.5, windowMs: 6000, sideM: 8, sideMs: 4000, tries: 2 });
/** A marcher this near its objective has arrived: it holds there and is never called stuck, since the marchers at the
 *  brazier are the ones H1's flame drains for (within 3 m of it). */
export const ARRIVED_M = 3;
/** A rise at a light routs the siege about it (W3-A N8): every marcher within `radiusM` of the light runs from it for
 *  `ms` of world time, toward a point `runM` out along the light's bearing to it, and turns on nobody meanwhile, so a
 *  player does not rise among the marchers that killed them. The radius is the lantern's ward. */
export const ROUT = Object.freeze({ radiusM: WARD_RADIUS_M, ms: 8000, runM: 24 });

/** Where a marcher at (x, z) routed from the light at `from` runs to: ROUT.runM out from the light, along the light's
 *  bearing to the marcher (due +x for one standing on the light itself). */
export function routPoint(x: number, z: number, from: Flat): Flat {
  const dx = x - from.x;
  const dz = z - from.z;
  const d = Math.hypot(dx, dz);
  const ux = d > 1e-6 ? dx / d : 1;
  const uz = d > 1e-6 ? dz / d : 0;
  return { x: from.x + ux * ROUT.runM, z: from.z + uz * ROUT.runM };
}

/** Units into the night at `gameTime`, 0 to 599, or -1 by day. Constant while the clock is held. */
export function unitsIntoNight(gameTime: number) {
  const t = ((gameTime % CYCLE_UNITS) + CYCLE_UNITS) % CYCLE_UNITS;
  return t >= HALF_CYCLE_UNITS ? t - HALF_CYCLE_UNITS : -1;
}

/** The three waves' sizes on night `night`: NIGHT_ONE_WAVES on night 1, then base + floor(night x growth), at most WAVE_CAP. */
export function waveSizes(night: number): number[] {
  if (night <= 1) return [...NIGHT_ONE_WAVES];
  return BASE.map((b, k) => Math.min(WAVE_CAP, b + Math.floor(night * GROWTH[k])));
}

/** How many ember elites night `night` carries, in waves 2 and 3: none on night 1, at most 3. */
export const eliteCount = (night: number) => (night <= 1 ? 0 : Math.min(3, Math.floor((night - 1) / 2)));
/** Two bearings every night, each wave split between them (planNight's flank). From one bearing a steady player met
 *  every wave 10 to 17 m out and killed it before any marcher reached the brazier, so the flame never dipped (J1 on
 *  59c3f89e, marchers traced); from two at once, one flank reaches the fire while the player fights the other. */
export const bearingCount = () => 2;

/** A seeded generator in [0, 1) (Park-Miller), from the world's seed and the night, so a reload replays it. */
export function rngFor(seed: number, night: number): Rng {
  let s = (((seed | 0) ^ Math.imul(night | 0, 0x9e3779b1)) >>> 0) % 2147483647 || 1;
  return () => (s = (s * 48271) % 2147483647) / 2147483647;
}

/**
 * The land under a bearing from (cx, cz): how many of three probes, at 32, 40 and 48 m out, stand above the sea.
 * `surfaceAt(x, z)` is the generator's surface (world/climate.js surfaceBlockAt, seeded per world), so the score, and the
 * bearing with it, is the same after a reload. Bearings follow the compass: 0 north (-Z), clockwise.
 */
export function landScoreFrom(surfaceAt: (x: number, z: number) => { surfaceY: number }, cx = 0, cz = 0) {
  return (bearing: number) => [32, 40, 48].filter((r) => surfaceAt(cx + r * Math.sin(bearing), cz - r * Math.cos(bearing)).surfaceY > SEA_LEVEL).length;
}

const angleApart = (a: number, b: number) => Math.abs(((a - b + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);

/** A siege sector's half-angle about its bearing: PI/6 where the bearing's probes found land, PI/3 where they found none,
 *  so the placement searches wide from the start and logs the wave as a fallback (encounters-siege plan, Unit 6 step 5:
 *  "widens once to PI/3, logs fallback"). */
export const SECTOR_HALF = Object.freeze({ land: Math.PI / 6, widened: Math.PI / 3 });

/** Higher wins at the first place two values differ; equal is not better. */
const outranks = (a: readonly number[], b: readonly number[]) => {
  const i = a.findIndex((x, k) => x !== b[k]);
  return i >= 0 && a[i] > b[i];
};

/**
 * `count` siege bearings among the eight compass points, pairwise at least 90 degrees apart so two flanks never come from
 * one side, the best land first. A set is judged whole, never one bearing at a time: a land arc of three octants holds its
 * pair at its two ends, 45 degrees from its middle, so a pick that took the middle first would take the second bearing
 * from the sea. The set with the most land bearings wins, then the one with the most bearings whose widened sector
 * reaches a land bearing (so a sea bearing taken when no land pair exists sits beside land, not across the water from
 * it), then the pair furthest apart whose bearings both hold land two probes out, then the most land in all; among equals
 * the seeded tie decides. Returns the sectors, richest first:
 * { bearing, halfAngle, fallback }, where `fallback` marks a bearing with no land of its own, widened to
 * SECTOR_HALF.widened, which the spawn log records.
 */
export function chooseBearings({ night, seed = 0, count = bearingCount(), landScore }: { night: number; seed?: number; count?: number; landScore: (bearing: number) => number }): Sector[] {
  const rng = rngFor(seed, night);
  const ranked = Array.from({ length: 8 }, (_, k) => ({ b: (k * Math.PI) / 4, score: landScore((k * Math.PI) / 4), tie: rng() }))
    .sort((p, q) => q.score - p.score || p.tie - q.tie);
  type Bearing = (typeof ranked)[number];
  const reaches = (c: Bearing) => c.score > 0 || ranked.some((o) => o.score > 0 && angleApart(o.b, c.b) <= SECTOR_HALF.widened + 1e-9);
  // Octants apart, 2 to 4, for a pair whose bearings both hold land two probes out: among sets with as many land
  // bearings, the wider such pair. At 90 degrees a defender at the brazier met both flanks in turn, so no marcher reached
  // the fire (J1 seed 1 on 00f7da38); from opposite sides one does. A bearing with land at 32 m only is a poor place to
  // stand a marcher, so it earns its pair no width and the land sum below decides.
  const apart = (set: Bearing[]) => (set.length < 2 || set.some((c) => c.score < 2) ? 0 : Math.round(angleApart(set[0].b, set[1].b) / (Math.PI / 4)));
  const value = (set: Bearing[]) => [set.filter((c) => c.score > 0).length, set.filter(reaches).length, apart(set), set.reduce((s, c) => s + c.score, 0)];
  let best: Bearing[] = [];
  let bestValue: number[] | null = null;
  const visit = (from: number, set: Bearing[]) => {
    if (set.length === count) {
      const v = value(set);
      if (!bestValue || outranks(v, bestValue)) [best, bestValue] = [set, v];
      return;
    }
    for (let i = from; i < ranked.length; i++) {
      if (set.every((c) => angleApart(c.b, ranked[i].b) >= Math.PI / 2 - 1e-9)) visit(i + 1, [...set, ranked[i]]);
    }
  };
  visit(0, []);
  return best.map((c) => (c.score > 0
    ? { bearing: c.b, halfAngle: SECTOR_HALF.land, fallback: false }
    : { bearing: c.b, halfAngle: SECTOR_HALF.widened, fallback: true }));
}

// The night's hostiles a wave draws from, by MOB_TYPES weight: night 1's husks only, and from night 2 every hostile
// but the moss brute, which comes as a captain. N1's encounter table replaces this pick.
const FIRST_NIGHT = ['zombie', 'emberhusk'];
const LATER_NIGHTS = Object.keys(MOB_TYPES).filter((t) => !MOB_TYPES[t].passive && t !== 'moss_brute');
function pickType(rng: Rng, night: number) {
  const roster = night <= 1 ? FIRST_NIGHT : LATER_NIGHTS;
  const total = roster.reduce((s, t) => s + (MOB_TYPES[t].weight ?? 1), 0);
  let r = rng() * total;
  for (const t of roster) if ((r -= MOB_TYPES[t].weight ?? 1) < 0) return t;
  return roster[roster.length - 1];
}

/**
 * The siege of night `night`: its sectors (chooseBearings) and its three waves, each { index, atUnit, members }, a
 * member { type, role: 'wave' | 'captain', elite: null | 'ember' | 'captain', scale, bearingIndex, delayUnits } with
 * `bearingIndex` into the sectors and `delayUnits` its arrival after the wave's unit (MEMBER_GAP_UNITS). Wave 3 carries
 * one captain, due last and FIRST in its list so the drain places it first once due: an ember husk at zone tier 1 or less, a moss brute from tier 2.
 * The night's ember elites are split between waves 2 and 3, wave 2 taking the odd one, each on the first wave members
 * (after wave 3's captain), so the last wave carries one beside its captain. `total` is every member of the night.
 */
export function planNight({ night, zoneTier = 0, seed = 0, landScore = () => 0 }: { night: number; zoneTier?: number; seed?: number; landScore?: (bearing: number) => number }): NightPlan {
  const rng = rngFor(seed, night);
  const sectors = chooseBearings({ night, seed, landScore });
  const e = eliteCount(night);
  const elitesFor = [0, Math.ceil(e / 2), Math.floor(e / 2)];
  const waves = waveSizes(night).map((size, index) => {
    const members: Member[] = [];
    if (index === 2) {
      const scale = night <= 1 ? CAPTAIN_SCALE.firstNight : CAPTAIN_SCALE.later;
      members.push({ type: zoneTier >= 2 ? 'moss_brute' : 'emberhusk', role: 'captain', elite: 'captain', scale, blow: night <= 1 ? 1 : ELITE_RANKS.captain.damage, bearingIndex: 0, delayUnits: 0 });
    }
    let elites = elitesFor[index];
    while (members.length < size) {
      const elite = elites > 0 ? 'ember' : null;
      if (elite) elites -= 1;
      members.push({ type: pickType(rng, night), role: 'wave', elite, scale: night <= 1 ? NIGHT_ONE_MARCHER_SCALE[index] : elite ? ELITE_RANKS[elite].hp : 1, blow: elite ? ELITE_RANKS[elite].damage : 1, bearingIndex: 0, delayUnits: 0 });
    }
    // The flank: members alternate between the sectors, each wave starting on the next one, so a wave of three sends
    // two from one side and one from the other and the side that gets two turns over wave by wave.
    members.forEach((m, k) => { m.bearingIndex = (index + k) % sectors.length; });
    // The arrival: units after the wave's own, in pairs, the captain last.
    const others = members.filter((m) => m.role !== 'captain');
    const gap = memberGapUnits(night);
    others.forEach((m, j) => { m.delayUnits = Math.floor(j / 2) * gap; });
    const lastPair = others.length ? Math.floor((others.length - 1) / 2) : -1;
    for (const m of members) if (m.role === 'captain') m.delayUnits = (lastPair + 1) * gap;
    return { index, atUnit: WAVE_UNITS[index], members };
  });
  return { night, sectors, waves, total: waves.reduce((s, w) => s + w.members.length, 0) };
}

/** The waves of `plan` that launch as the night moves from `prevUnits` to `nowUnits`: each once, a jump launching
 *  every wave it passes, and a resumed night (prev = now) none. */
export function waveLaunchesBetween(plan: { waves: readonly Pick<Wave, 'index' | 'atUnit'>[] }, prevUnits: number, nowUnits: number) {
  return plan.waves.filter((w) => prevUnits < w.atUnit && w.atUnit <= nowUnits).map((w) => w.index);
}

/**
 * Room for the night's waves: the ids of the mobs to retire (through the death dissolve, no kill) so that `free` slots
 * become `need`. Only a mob the player is not fighting and will not miss: not static, not aggro, not of the siege,
 * alive, and farther than CLEAR_BEYOND_M from the player, farthest first. Fewer when fewer qualify.
 */
export function hornClearance(mobs: readonly HornRow[], { px, pz, free, need }: { px: number; pz: number; free: number; need: number }) {
  const dist = (m: HornRow) => Math.hypot(m.x - px, m.z - pz);
  return mobs
    .filter((m) => !m.isStatic && !m.isAggro && !m.siegeRole && m.health > 0 && dist(m) > CLEAR_BEYOND_M)
    .sort((a, b) => dist(b) - dist(a))
    .slice(0, Math.max(0, need - free))
    .map((m) => m.id);
}

/**
 * The day's own hostiles the horn sends off at nightfall, whatever room the night needs: every natural hostile (the
 * ambient refill's and the boot ring's, and a night's released survivors) farther than CLEAR_BEYOND_M that is not
 * already hunting the player. The day leaves 2 to 10 of them standing past the Hearth's calm (J1, twelve played runs
 * from 08b130bf to 888d9808), and at nightfall they walk in with the waves: with 2, night 1 kept a defender above 73 %;
 * with 10 and 7 the bot died once and three times (J1 on 888d9808). The night's pressure is the director's to set,
 * so the draw is taken out of it. A passive animal stays: it adds nothing to the night.
 */
export function hornSweep(mobs: readonly HornRow[], { px, pz }: { px: number; pz: number }) {
  return mobs
    .filter((m) => m.natural && !m.passive && !m.isStatic && !m.isAggro && !m.siegeRole && m.health > 0
      && Math.hypot(m.x - px, m.z - pz) > CLEAR_BEYOND_M)
    .map((m) => m.id);
}

/**
 * One director tick of a marcher's way to its objective, in world time: `track` (null for a new marcher) and where the
 * mob stands now. A marcher that moved less than STUCK.moveM in STUCK.windowMs sidesteps STUCK.sideM to one side of
 * the line to its objective (the sides alternate) for STUCK.sideMs, then marches again; one stuck after STUCK.tries
 * sidesteps hunts the player for good. Only a gain on its nearest approach to the objective clears the count: walking
 * back to the same wall after a sidestep moves the mob but gains nothing, and counting that as progress kept a wedged
 * marcher sidestepping all night (J1 seed 2 on fd6963a9). Arriving clears it too: within ARRIVED_M of its objective a
 * marcher holds on it, its window restarting. Returns the next track, its anchor mode and point.
 */
export function marchStep(track: March | null | undefined, { x, z, now, objective, player }: { x: number; z: number; now: number; objective: Flat; player: Flat }): March {
  const d = Math.hypot(x - objective.x, z - objective.z);
  const fresh = { mode: 'march' as const, fromX: x, fromZ: z, since: now, tries: 0, side: 1, until: 0, sideX: 0, sideZ: 0 };
  // A new objective (a doused light hands the march on) starts a new approach.
  const t = track && Math.hypot(track.objX - objective.x, track.objZ - objective.z) <= ARRIVED_M
    ? track : { ...(track || fresh), objX: objective.x, objZ: objective.z, best: d };
  const at = (mode: March['mode'], ax: number, az: number, patch?: Partial<March>): March => ({ ...t, ...patch, mode, anchorX: ax, anchorZ: az });
  if (t.mode === 'hunt') return at('hunt', player.x, player.z);
  if (t.mode === 'side') {
    if (now < t.until) return at('side', t.sideX, t.sideZ);
    return at('march', objective.x, objective.z, { fromX: x, fromZ: z, since: now });
  }
  if (d <= ARRIVED_M) {
    return at('march', objective.x, objective.z, { fromX: x, fromZ: z, since: now, tries: 0, best: d });
  }
  if (now - t.since < STUCK.windowMs) return at('march', objective.x, objective.z);
  if (Math.hypot(x - t.fromX, z - t.fromZ) >= STUCK.moveM) {
    const gained = t.best - d >= STUCK.moveM;
    return at('march', objective.x, objective.z,
      { fromX: x, fromZ: z, since: now, tries: gained ? 0 : t.tries, best: Math.min(t.best, d) });
  }
  if (t.tries >= STUCK.tries) return at('hunt', player.x, player.z);
  const dx = objective.x - x;
  const dz = objective.z - z;
  const len = Math.hypot(dx, dz) || 1;
  const side = -t.side;
  const sideX = x + (-dz / len) * STUCK.sideM * side;
  const sideZ = z + (dx / len) * STUCK.sideM * side;
  return at('side', sideX, sideZ, { tries: t.tries + 1, side, until: now + STUCK.sideMs, sideX, sideZ });
}
