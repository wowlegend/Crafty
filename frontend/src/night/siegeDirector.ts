// siegeDirector.ts: what a night brings, and when. Pure; night/siegeRun.ts runs it on the world clock and places it.
//
// A night is one idea: a row of NIGHTS. Its waves follow the fight, not the clock (nextWave), and every roll comes from
// the world's seed and the night's number, so a reload and a friend's browser get the same night. Nothing is saved.
import type { EntityId } from '../ecs/entity.ts';
import type { EliteRank } from '../game/eliteRank.ts';
import type { Rng } from '../game/simRandom.ts';
import type { Flat } from '../types/place.ts';
import { MOB_TYPES } from '../game/mobTypes.ts';
import { SEA_LEVEL } from '../world/oceanProfile.js';
import { WARD_RADIUS_M } from '../game/lights.ts';
import { depthOf, type Depth } from '../game/dark.ts';

/** Where a side comes from: a bearing on the compass, radians, and how far to each side of it a member may stand. */
export interface Sector { bearing: number; halfAngle: number }
export interface Member {
  type: string;
  role: 'wave' | 'lord' | 'captain';
  /** After a player from the start, or for the Hearth's fire until it is struck. */
  hunts: boolean;
  elite: EliteRank | null;
  /** Whom it comes with, and which sector from. */
  group: number;
  side: number;
  /** Seconds after its wave's launch. */
  afterS: number;
  /** One of those that a deeper step brings beside a group: there to be swept aside. */
  many?: true;
}
export interface Wave { index: number; members: Member[] }
/** `breath` and `wait` in seconds. */
export interface NightPlan {
  night: number; theme: string; blood: boolean; sectors: Sector[]; waves: Wave[];
  breath: number; wait: number; total: number;
}
/** How many waves have launched, when the last did and when it was thinned out, ms of world time. */
export interface Pace { launched: number; at: number; thinnedAt: number | null }
/** What the horn reads of a mob. */
export interface HornRow extends Flat {
  id: EntityId; health: number; isAggro?: boolean; passive?: boolean;
  /** One of the day's own (systems/spawnMob.ts). Whoever was put somewhere, a mission's or a room's guards, a shrine's hold, the
   *  siege itself, is never sent off: a guard taken from its post is stood up again, or counts as beaten. */
  natural?: boolean;
}
/** How a marcher's way has gone so far. */
export interface Track {
  mode: 'march' | 'side' | 'lost';
  fromX: number; fromZ: number; since: number;
  tries: number; side: number; until: number; sideX: number; sideZ: number;
  goalX: number; goalZ: number; best: number;
}
/** The same, with the point it walks to now. */
export interface March extends Track { anchorX: number; anchorZ: number }

/** Goals a group can have. Without one it hunts the nearest player. */
type Goal = 'fire' | 'lord';
type Group = readonly [type: string, count: number, goal?: Goal];
interface Night { captain: string; breath: number; wait: number; waves: readonly (readonly Group[])[]; grow?: readonly Group[] }
const FIRE = 'fire'; // walks to the Hearth's brazier and puts the flame out, until it is struck
const LORD = 'lord'; // hunts, and is captain-grade: a hard fight in the middle of the night

/**
 * The nights. A wave is its groups in the order they come, two at a time and from alternate sides:
 * [type, how many, goal]. The `captain` follows the last wave, and its death ends the night. `breath`: seconds between a
 * wave thinned out and the next. `wait`: the longest from one wave to the next, however many still stand. `grow`: the
 * groups later rounds of the same idea add.
 */
export const NIGHTS: Readonly<Record<string, Night>> = Object.freeze({
  // Night 1. Slow, plain foes: what a wave is, and that some go for the fire.
  husks: {
    captain: 'emberhusk', breath: 3, wait: 34,
    waves: [
      [['zombie', 3], ['zombie', 1, FIRE]],
      [['zombie', 3], ['emberhusk', 1], ['zombie', 2, FIRE]],
      [['emberhusk', 1], ['zombie', 3], ['zombie', 2, FIRE]],
      [['zombie', 3], ['emberhusk', 2], ['zombie', 2, FIRE]],
    ],
  },
  // Night 2. Fast ones: pairs that dash through while the spiders leap from the other side.
  hounds: {
    captain: 'duskhound', breath: 2.5, wait: 28,
    waves: [
      [['duskhound', 2], ['zombie', 2], ['zombie', 1, FIRE]],
      [['spider', 2], ['duskhound', 2], ['zombie', 3, FIRE]],
      [['duskhound', 2], ['duskhound', 2], ['zombie', 2], ['zombie', 1, FIRE]],
      [['spider', 3], ['zombie', 3], ['zombie', 1, FIRE]],
      [['duskhound', 3], ['spider', 2], ['zombie', 2], ['zombie', 1, FIRE]],
    ],
  },
  // Night 3. Big and small: a brute to give ground to, and a swarm that does not let you.
  walls: {
    captain: 'moss_brute', breath: 2.5, wait: 28,
    waves: [
      [['zombie', 3], ['skitterling', 4]],
      [['moss_brute', 1], ['zombie', 3], ['skitterling', 3], ['emberhusk', 1, FIRE]],
      [['emberhusk', 2], ['skitterling', 5], ['zombie', 2, FIRE]],
      [['moss_brute', 1, FIRE], ['zombie', 3], ['skitterling', 4]],
      [['zombie', 3], ['emberhusk', 2], ['moss_brute', 1], ['zombie', 2, FIRE]],
    ],
  },
  // The blood moon: fewer, each far tougher and worth far more (game/eliteRank.js), under three lords.
  blood: {
    captain: 'moss_brute', breath: 3, wait: 30,
    waves: [
      [['zombie', 2], ['emberhusk', 1]],
      [['emberhusk', 1, LORD], ['duskhound', 2]],
      [['spider', 2], ['zombie', 2, FIRE]],
      [['duskhound', 1, LORD], ['skeleton', 1], ['zombie', 2]],
      [['zombie', 1], ['emberhusk', 1], ['emberhusk', 1, FIRE]],
    ],
    grow: [['duskhound', 2], ['skeleton', 1], ['moss_brute', 1], ['emberhusk', 2]],
  },
  // From night 5 these four come round, in an order the seed deals.
  archers: {
    captain: 'skeleton', breath: 2.5, wait: 28,
    waves: [
      [['zombie', 4], ['skeleton', 2]],
      [['emberhusk', 2], ['skeleton', 2], ['zombie', 2], ['zombie', 2, FIRE]],
      [['moss_brute', 1, LORD], ['skeleton', 2], ['zombie', 3]],
      [['zombie', 4], ['skeleton', 3], ['emberhusk', 2, FIRE]],
      [['emberhusk', 2, FIRE], ['skeleton', 3], ['zombie', 4]],
    ],
    grow: [['duskhound', 2], ['skeleton', 2], ['moss_brute', 1], ['emberhusk', 2]],
  },
  swarm: {
    captain: 'spider', breath: 2, wait: 26,
    waves: [
      [['skitterling', 5], ['skitterling', 4]],
      [['spider', 2], ['skitterling', 5], ['zombie', 2, FIRE]],
      [['spider', 1, LORD], ['skitterling', 6], ['spider', 1]],
      [['spider', 2], ['skitterling', 5], ['emberhusk', 2, FIRE]],
      [['skitterling', 5], ['skitterling', 5], ['moss_brute', 1]],
    ],
    grow: [['spider', 2], ['moss_brute', 1], ['duskhound', 1]],
  },
  brutes: {
    captain: 'moss_brute', breath: 2.5, wait: 30,
    waves: [
      [['moss_brute', 1, FIRE], ['zombie', 4]],
      [['emberhusk', 3], ['skeleton', 1], ['zombie', 3, FIRE]],
      [['moss_brute', 1, LORD], ['zombie', 4], ['skeleton', 1]],
      [['moss_brute', 2, FIRE], ['emberhusk', 3], ['skeleton', 1]],
      [['moss_brute', 2], ['zombie', 4], ['emberhusk', 1, FIRE]],
    ],
    grow: [['skeleton', 2], ['duskhound', 2], ['moss_brute', 1], ['emberhusk', 2]],
  },
  pack: {
    captain: 'duskhound', breath: 2.5, wait: 28,
    waves: [
      [['duskhound', 3], ['duskhound', 2]],
      [['spider', 2], ['duskhound', 3], ['zombie', 3, FIRE]],
      [['duskhound', 1, LORD], ['duskhound', 3], ['skeleton', 2]],
      [['spider', 3], ['duskhound', 3], ['emberhusk', 2, FIRE]],
      [['duskhound', 3], ['spider', 3], ['zombie', 2, FIRE]],
    ],
    grow: [['skeleton', 2], ['spider', 2], ['moss_brute', 1], ['duskhound', 2]],
  },
});
const OPENING: Readonly<Record<number, string>> = Object.freeze({ 1: 'husks', 2: 'hounds', 3: 'walls' });
const ROUND = Object.freeze(['archers', 'swarm', 'brutes', 'pack']);
/** The first night of the round. */
const ROUND_FROM = 5;

/** Seconds from the horn to the first wave. */
export const FIRST_WAVE_S = 2;
/** A wave's groups come two at a time, one from each side, this many seconds between one two and the next: a player has
 *  something at their back at once. The captain comes this long after the last wave's last group. */
const GROUP_GAP_S = 3;
const CAPTAIN_GAP_S = 4;
/** A wave is thinned out once half of it, or less, still stands: the next is on its way before the last is done, and only
 *  a few of whoever is there attack at a time (game/mobBrain.ts), so more of them is a ring to break and not a wall. */
const THINNED = 1 / 2;
/** The night's monsters stand this many times their type's health, and hurt this many times its damage: `first` on night 1
 *  and `aNight` more each night after, `most` at the end, whoever is there, and at least what meets the players' own strength as far as
 *  anything meets it (night/might.ts MET), to the power `meets`. The first week teaches; from there on a night is what it is, and only a step
 *  of the dark, which the player picks, makes it more (game/dark.ts). An elite's rank multiplies on top. */
const TOUGH = Object.freeze({ first: 2, aNight: 0.45, most: 4.4, meets: 0.75 });
const FIERCE = Object.freeze({ first: 1.35, aNight: 0.09, most: 1.9, meets: 0.3 });
const grown = (by: typeof TOUGH | typeof FIERCE, night: number, might: number) => Math.max(Math.min(by.most, by.first + by.aNight * Math.max(0, night - 1)), by.first * might ** by.meets);
/** What a member's health and damage are multiplied by on night `night`, before players this many times a beginner. */
export const toughness = (night: number, hit = 1) => grown(TOUGH, night, hit);
export const fierceness = (night: number, hold = 1) => grown(FIERCE, night, hold);
/**
 * How a night eases for whoever is hard put to it, times all that: each wave answers what the last one cost them. What is left of
 * their health, down to `end`, is shared out over the waves still to come; a wave that took more than its share is followed by
 * a gentler one, down to `least`, and one that hardly touched them by one nearer to its whole weight. Never past that on a night nobody chose: whoever is too strong
 * for it has earned it, and picks a deeper one. On a step of the dark it eases less, `aStep` each, and from the fifth on not at all; and there one that hardly touched
 * them is followed by a heavier one, `deep` a step past its weight at the most: a hero with the best blade there is stood at four fifths of their health all night on the ninth.
 */
export const PRESS = Object.freeze({ least: 0.45, aStep: 0.11, most: 1, deep: 0.1, end: 0.35, eases: 0.6, grows: 1.13, deepGrows: 1.35, late: 0.88, kept: 0.6 });
export interface Toll {
  /** The health of whoever has least, 0 to 1: when the last wave came, at its worst since, and now. */
  had: number; low: number; left: number;
  /** Waves still to come, this one too. */
  waves: number;
  /** It comes though the last still stands. */
  late: boolean;
}
export function nextPress(press: number, { had, low, left, waves, late }: Toll, step = 0) {
  const share = (left - PRESS.end) / Math.max(1, waves), cost = Math.max(0.01, had - low);
  const by = Math.min(step > 0 ? PRESS.deepGrows : PRESS.grows, Math.max(PRESS.eases, share / cost));
  return Math.min(PRESS.most + PRESS.deep * step, Math.max(Math.min(PRESS.most, PRESS.least + PRESS.aStep * step), press * by * (late ? PRESS.late : 1)));
}
/** What later nights do to the pace, a night: seconds off the breath and off the longest wait, and the least of each. */
const QUICKEN = Object.freeze({ breath: 0.2, wait: 1, leastBreath: 2.5, leastWait: 20 });
/** From this night on none is more than the one before: what more there is, a step of the dark brings. */
const SETTLED = 9;
/** A new group joins every so many nights: an ordinary night's, and a blood moon's, which stays few. */
const GROW_EVERY = Object.freeze({ round: 2, blood: 4 });
/** Ember elites from night 5: one, and one more a night, no more than these. */
const MOST_EMBERS = 4;
/** A lord's guards come this long after it, seconds: it is seen alone first. */
const GUARDS_S = 6;

/** The horn clears room only among mobs farther than this from the player, metres. */
export const CLEAR_BEYOND_M = 30;
/** A marcher that moves less than `moveM` in `windowMs` of world time sidesteps `sideM` for `sideMs`; after `tries`
 *  sidesteps it gives its goal up. */
export const STUCK = Object.freeze({ moveM: 1.5, windowMs: 6000, sideM: 8, sideMs: 4000, tries: 2 });
/** A marcher this near its goal has arrived, metres: it holds, and the Hearth's flame drains (night/hearthFlame.js). */
export const ARRIVED_M = 3;
/** A rise at a light routs the siege about it: every marcher within `radiusM` runs for `ms`, toward a point `runM` out,
 *  so a player does not rise among the marchers that killed them. */
export const ROUT = Object.freeze({ radiusM: WARD_RADIUS_M, ms: 8000, runM: 24 });

/** Where a marcher at (x, z) routed from the light at `from` runs to: straight out from it, ROUT.runM away. */
export function routPoint(x: number, z: number, from: Flat): Flat {
  const dx = x - from.x;
  const dz = z - from.z;
  const d = Math.hypot(dx, dz);
  const ux = d > 1e-6 ? dx / d : 1;
  const uz = d > 1e-6 ? dz / d : 0;
  return { x: from.x + ux * ROUT.runM, z: from.z + uz * ROUT.runM };
}

/** A seeded generator in [0, 1) (Park-Miller), from the world's seed and the night. */
function rngFor(seed: number, night: number): Rng {
  let s = (((seed | 0) ^ Math.imul(night | 0, 0x9e3779b1)) >>> 0) % 2147483647 || 1;
  return () => (s = (s * 48271) % 2147483647) / 2147483647;
}

/** Round `k`'s four themes in the order the seed deals them. */
function deal(seed: number, k: number) {
  const rng = rngFor(seed, 7919 + k);
  const out = [...ROUND];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** The theme of night `night`: the first three are always the same, a blood moon is its own, and the rest come round. */
export function themeFor({ night, seed = 0, blood = false }: { night: number; seed?: number; blood?: boolean }) {
  if (blood) return 'blood';
  if (OPENING[night]) return OPENING[night];
  const n = Math.max(0, night - ROUND_FROM);
  const k = Math.floor(n / ROUND.length);
  const order = deal(seed, k);
  // Never the same idea on both sides of a round's end.
  if (k > 0 && order[0] === deal(seed, k - 1)[ROUND.length - 1]) [order[0], order[1]] = [order[1], order[0]];
  return order[n % ROUND.length];
}

/** How far out a type stands, metres, the fast ones further, so a wave's two sides arrive together. Within the ground
 *  streamed around a player at the lowest settings. */
export const standOff = (type: string) => Math.min(26, Math.max(19, 8 + 5.5 * MOB_TYPES[type].speed));
/** And up to this much further, metres. */
export const STAND_DEPTH_M = 3;

/**
 * The land under a bearing from (cx, cz): how many of three probes, at 32, 40 and 48 m out, stand above the sea.
 * `surfaceAt(x, z)` is the generator's own surface, so the score is the same after a reload. Bearings follow the compass:
 * 0 north (-Z), clockwise.
 */
export function landScoreFrom(surfaceAt: (x: number, z: number) => { surfaceY: number }, cx = 0, cz = 0) {
  return (bearing: number) => [32, 40, 48].filter((r) => surfaceAt(cx + r * Math.sin(bearing), cz - r * Math.cos(bearing)).surfaceY > SEA_LEVEL).length;
}

/** How far either side of its bearing a sector reaches: where there is land on it, and where the search must be wide. */
export const SECTOR_HALF = Object.freeze({ land: Math.PI / 6, widened: Math.PI / 3 });

/**
 * The two sides a night comes from, as sectors { bearing, halfAngle }, the better land first: two of the eight compass
 * points at least 90 degrees apart, both on land before one, opposite each other before beside each other, the seed
 * settling a tie. With land on one side only, that side alone, wide.
 */
export function chooseBearings({ night, seed = 0, landScore }: { night: number; seed?: number; landScore: (bearing: number) => number }): Sector[] {
  const rng = rngFor(seed, night);
  const points = Array.from({ length: 8 }, (_, k) => ({ k, bearing: (k * Math.PI) / 4, land: landScore((k * Math.PI) / 4) }));
  let best = { score: -1, pair: [points[0], points[4]] };
  for (const a of points) {
    for (const b of points) {
      const apart = Math.min(b.k - a.k, 8 - (b.k - a.k));
      if (b.k <= a.k || apart < 2) continue;
      const wide = a.land >= 2 && b.land >= 2 ? apart : 0; // a thin strip of land earns its pair no width
      const score = 1000 * (Number(a.land > 0) + Number(b.land > 0)) + 100 * wide + 10 * (a.land + b.land) + rng();
      if (score > best.score) best = { score, pair: b.land > a.land || (b.land === a.land && score % 1 < 0.5) ? [b, a] : [a, b] };
    }
  }
  const landed = best.pair.filter((p) => p.land > 0);
  if (landed.length === 2) return landed.map((p) => ({ bearing: p.bearing, halfAngle: SECTOR_HALF.land }));
  return (landed.length ? landed : best.pair).map((p) => ({ bearing: p.bearing, halfAngle: SECTOR_HALF.widened }));
}

/**
 * Night `night` in the world of `seed`: { night, theme, blood, sectors, breath, wait, waves, total }, breath and wait in seconds.
 * A wave is { index, members }, a member { type, role: 'wave' | 'lord' | 'captain', hunts, elite, group, side, afterS }: `side` picks its sector, `group` whom it comes with, `afterS` how long after its wave's launch. The captain
 * is the last member of the last wave. With a `lord` (night/lords), its kind, it takes the captain's place and is a wave of its own: it comes
 * a breath after the last one is thinned out. `deep` is what the step of the dark that was picked adds to it (game/dark.ts).
 */
export function planNight({ night, seed = 0, blood = false, landScore = () => 0, lord = null, deep = depthOf(null) }: { night: number; seed?: number; blood?: boolean; landScore?: (bearing: number) => number; lord?: string | null; deep?: Pick<Depth, 'heads' | 'captains' | 'guards' | 'breath' | 'more'> }): NightPlan {
  const theme = themeFor({ night, seed, blood });
  const { captain, breath, wait, waves: rows, grow = [] } = NIGHTS[theme];
  const sectors = chooseBearings({ night, seed, landScore });
  const past = Math.max(0, Math.min(night, SETTLED) - ROUND_FROM + 1); // 1 on the round's first night
  const groups = rows.map((w) => [...w]);
  // What joins goes to the middle of the night first and never to its first wave: it still opens on its own idea.
  const joins = Math.min(grow.length, Math.floor(past / (blood ? GROW_EVERY.blood : GROW_EVERY.round)) + deep.more);
  const n = groups.length - 1;
  for (let i = 0; i < joins; i++) groups[n - ((i + 1) % n)].push(grow[i]);
  for (let i = 0; i < deep.captains; i++) groups[Math.max(1, n - 1 - i)].push([captain, 1, LORD]);

  const rank = (lord: boolean): EliteRank | null => (blood ? (lord ? 'bloodlord' : 'blood') : lord ? 'captain' : null);
  const arrives = (group: number) => Math.floor(group / 2) * GROUP_GAP_S;
  const waves: Wave[] = groups.map((list, index) => ({
    index,
    members: list.flatMap(([type, count, goal], group) => Array.from({ length: count }, () => ({
      type, role: goal === LORD ? 'lord' as const : 'wave' as const, hunts: goal !== FIRE, elite: rank(goal === LORD),
      group, side: (index + group) % sectors.length, afterS: arrives(group),
    }))),
  }));
  const last = waves[n];
  const tail = groups[n].length;
  const ends: Member = {
    type: lord ?? captain, role: 'captain', hunts: true, elite: lord && !blood ? 'ember' : rank(true), // a lord wears the crest and no banner
    group: tail, side: (last.index + tail) % sectors.length, afterS: lord ? 0 : arrives(tail - 1) + CAPTAIN_GAP_S,
  };
  if (!lord) last.members.push(ends);

  // The ember elites, one to a wave from the last back and round again.
  let embers = blood || night < ROUND_FROM ? 0 : Math.min(MOST_EMBERS, past);
  for (let i = waves.length - 1; embers > 0; i = (i + waves.length - 1) % waves.length, embers--) {
    const m = waves[i].members.find((x) => x.role === 'wave' && !x.elite);
    if (m) m.elite = 'ember';
  }
  if (deep.heads) for (const w of waves) w.members.unshift({ type: captain, role: 'wave', hunts: true, elite: blood ? 'blood' : 'ember', group: 90, side: w.index % sectors.length, afterS: 0 });
  const guards = Array.from({ length: deep.guards }, (_, i): Member => ({ type: captain, role: 'lord', hunts: true, elite: blood ? 'blood' : 'captain', group: 91 + i, side: i % sectors.length, afterS: GUARDS_S }));
  if (lord) waves.push({ index: waves.length, members: [...guards, ends] });
  else last.members.splice(-1, 0, ...guards);
  const later = Math.max(0, Math.min(night, SETTLED) - ROUND_FROM);
  return {
    night, theme, blood, sectors, waves,
    breath: deep.breath * Math.max(Math.min(breath, QUICKEN.leastBreath), breath - later * QUICKEN.breath),
    wait: Math.sqrt(deep.breath) * Math.max(Math.min(wait, QUICKEN.leastWait), wait - later * QUICKEN.wait),
    total: waves.reduce((s, w) => s + w.members.length, 0),
  };
}

/** `plan` for few, or for more than it was made for: this `share` of each group comes, one at least, and the captain, who is one. Who comes beside a group is one of the `many`, when they are asked for as that. */
export function thinned(plan: NightPlan, share: number, many = false): NightPlan {
  if (share === 1) return plan;
  const waves = plan.waves.map((w) => ({ ...w, members: w.members.filter((m, i) => w.members.findIndex((o) => o.group === m.group) === i).flatMap((first) => {
    const of = w.members.filter((o) => o.group === first.group), n = first.role === 'wave' ? Math.ceil(of.length * share) : of.length;
    return Array.from({ length: n }, (_, i) => of[i] ?? { ...of[of.length - 1], elite: null, ...(many ? { many } : null) });
  }) }));
  return { ...plan, waves, total: waves.reduce((s, w) => s + w.members.length, 0) };
}

/** The night's pace at the horn, `now` in ms of world time. */
export const hornPace = (now: number): Pace => ({ launched: 0, at: now, thinnedAt: null });

/**
 * The pace after a look at the fight: { launched, at, thinnedAt }, `launched` one more when the next wave comes now. The
 * first comes FIRST_WAVE_S after the horn. Every later one comes a breath after the wave before it is thinned out, or
 * `plan.wait` seconds after it if that is sooner. `standing` counts the last wave's members alive and still to arrive.
 */
export function nextWave(plan: Pick<NightPlan, 'waves' | 'wait' | 'breath'>, pace: Pace, { now, standing }: { now: number; standing: number }): Pace {
  if (pace.launched >= plan.waves.length) return pace;
  const since = (now - pace.at) / 1000;
  let thinnedAt: number | null = null;
  let due = since >= FIRST_WAVE_S;
  if (pace.launched > 0) {
    if (standing <= Math.round(plan.waves[pace.launched - 1].members.length * THINNED)) thinnedAt = pace.thinnedAt ?? now;
    due = since >= plan.wait || (thinnedAt !== null && (now - thinnedAt) / 1000 >= plan.breath);
  }
  return due ? { launched: pace.launched + 1, at: now, thinnedAt: null } : { ...pace, thinnedAt };
}

/**
 * Room for the night's waves: the ids of the mobs to retire (through the death dissolve, no kill) so that `free` slots
 * become `need`. Only the day's own that the player is not fighting and will not miss: farther than CLEAR_BEYOND_M, the farthest first.
 */
export function hornClearance(mobs: readonly HornRow[], { px, pz, free, need }: { px: number; pz: number; free: number; need: number }) {
  const dist = (m: HornRow) => Math.hypot(m.x - px, m.z - pz);
  return mobs
    .filter((m) => m.natural && !m.isAggro && m.health > 0 && dist(m) > CLEAR_BEYOND_M)
    .sort((a, b) => dist(b) - dist(a))
    .slice(0, Math.max(0, need - free))
    .map((m) => m.id);
}

/** The day's own hostiles the horn sends off, whatever room the night needs: far ones not hunting the player. The night's
 *  pressure is this file's to set, so what the day happened to leave standing does not add to it. */
export function hornSweep(mobs: readonly HornRow[], { px, pz }: { px: number; pz: number }) {
  return mobs
    .filter((m) => m.natural && !m.passive && !m.isAggro && m.health > 0 && Math.hypot(m.x - px, m.z - pz) > CLEAR_BEYOND_M)
    .map((m) => m.id);
}

/**
 * One director tick of a marcher's way to `goal` (the Hearth's fire, a player), in world time: `track` (null for a new
 * marcher) and where it stands. Returns the next track, with its `mode` and its anchor: 'march' at the goal; 'side', a few
 * metres to one side, when it has stood still too long (the sides alternate); 'lost' when sidestepping did not help.
 * Only a gain on its nearest approach clears the count: walking back to the same wall is not progress.
 */
export function marchStep(track: Track | null | undefined, { x, z, now, goal }: { x: number; z: number; now: number; goal: Flat }): March {
  const d = Math.hypot(x - goal.x, z - goal.z);
  const fresh = { fromX: x, fromZ: z, since: now };
  let t: Track = track ?? { ...fresh, mode: 'march', tries: 0, side: 1, until: 0, sideX: 0, sideZ: 0, goalX: goal.x, goalZ: goal.z, best: d };
  // A goal that moved starts a new approach.
  if (Math.hypot(t.goalX - goal.x, t.goalZ - goal.z) > ARRIVED_M) t = { ...t, goalX: goal.x, goalZ: goal.z, best: d };
  const march = (patch?: Partial<Track>): March => ({ ...t, ...patch, mode: 'march', anchorX: goal.x, anchorZ: goal.z });
  if (t.mode === 'side') return now < t.until ? { ...t, anchorX: t.sideX, anchorZ: t.sideZ } : march(fresh);
  if (d <= ARRIVED_M) return march({ ...fresh, tries: 0, best: d });
  if (now - t.since < STUCK.windowMs) return march();
  if (Math.hypot(x - t.fromX, z - t.fromZ) >= STUCK.moveM) {
    return march({ ...fresh, tries: t.best - d >= STUCK.moveM ? 0 : t.tries, best: Math.min(t.best, d) });
  }
  if (t.tries >= STUCK.tries) return { ...march(), mode: 'lost' };
  const side = -t.side;
  const sideX = x - ((goal.z - z) / d) * STUCK.sideM * side;
  const sideZ = z + ((goal.x - x) / d) * STUCK.sideM * side;
  return { ...t, mode: 'side', tries: t.tries + 1, side, until: now + STUCK.sideMs, sideX, sideZ, anchorX: sideX, anchorZ: sideZ };
}
