import { describe, it, expect } from 'vitest';
import {
  NIGHTS, FIRST_WAVE_S, CLEAR_BEYOND_M, STUCK, SECTOR_HALF, ARRIVED_M, fierceness, toughness,
  planNight, themeFor, hornPace, nextWave, chooseBearings, landScoreFrom, hornClearance, hornSweep, marchStep,
} from './siegeDirector.js';
import { depthOf } from '../game/dark.ts';
import { HALF_CYCLE_UNITS, GAME_UNITS_PER_SECOND } from '../game/dayNight.js';
import { isBloodNight, FIRST_BLOOD_NIGHT } from '../game/bloodMoon.js';
import { MOB_TYPES } from '../game/mobTypes.js';
import { SEA_LEVEL } from '../world/oceanProfile.js';

// THE NIGHT'S RULES, pure: what each night brings, that its waves follow the fight, the captain last, the blood moon's
// ranks, that a night fits before its dawn, where it comes from, and a marcher's way round a wall.
const LAND = () => 3;
const SEEDS = [1, 7, 42, 12345];
const plan = (night, seed = 1) => planNight({ night, seed, blood: isBloodNight(seed, night), landScore: LAND });
const membersOf = (p) => p.waves.flatMap((w) => w.members);
/** Every night of a long game, in four worlds. */
const nights = (from = 1, to = 40) => SEEDS.flatMap((seed) => Array.from({ length: to - from + 1 }, (_, i) => plan(from + i, seed)));

describe('what a night brings', () => {
  it('is the same night every time, and another world\'s night 6 or 7 or 8 is another', () => {
    for (const night of [1, 4, 9, 23]) expect(plan(night, 42)).toEqual(plan(night, 42));
    const rounds = SEEDS.map((seed) => [5, 6, 7, 8].map((night) => themeFor({ night, seed })).join());
    expect(new Set(rounds).size).toBeGreaterThan(1);
  });

  it('opens on husks, hounds and walls, then the blood moon, then four ideas a round, never one twice running', () => {
    for (const seed of SEEDS) {
      expect([1, 2, 3, 4].map((n) => plan(n, seed).theme)).toEqual(['husks', 'hounds', 'walls', 'blood']);
      for (let night = 5; night < 45; night += 4) {
        const round = [0, 1, 2, 3].map((i) => themeFor({ night: night + i, seed }));
        expect([...round].sort(), `seed ${seed} night ${night}`).toEqual(['archers', 'brutes', 'pack', 'swarm']);
      }
      for (let night = 6; night < 60; night++) expect(themeFor({ night, seed }), `seed ${seed} night ${night}`).not.toBe(themeFor({ night: night - 1, seed }));
    }
  });

  it('names only hostile monsters the game has', () => {
    const types = Object.values(NIGHTS).flatMap((n) => [n.captain, ...[...n.waves, n.grow ?? []].flat().map(([type]) => type)]);
    expect(types.length).toBeGreaterThan(80);
    expect(types.filter((t) => !MOB_TYPES[t] || MOB_TYPES[t].passive)).toEqual([]);
  });

  it('is easy to read on night 1: husks, a first wave of four and never more than seven, two in three of them after the player, no elite but the captain', () => {
    const p = plan(1);
    const waves = p.waves.map((w) => w.members.filter((m) => m.role !== 'captain'));
    expect(waves.map((w) => w.length)).toEqual([4, 6, 6, 7]);
    expect([...new Set(membersOf(p).map((m) => m.type))].sort()).toEqual(['emberhusk', 'zombie']);
    expect(waves.flat().filter((m) => m.hunts)).toHaveLength(16);
    expect(waves.flat().filter((m) => m.elite)).toEqual([]);
  });

  it('comes from two sides at once, most of it after the players, and is all there within a few seconds', () => {
    for (const p of nights()) {
      const where = `night ${p.night} (${p.theme})`;
      for (const w of p.waves) {
        expect(new Set(w.members.filter((m) => m.afterS === 0).map((m) => m.side)).size, `${where} wave ${w.index + 1}: one side at first`).toBe(2);
        expect(Math.max(...w.members.map((m) => m.afterS)), `${where} wave ${w.index + 1} straggles`).toBeLessThanOrEqual(10);
      }
      const hunting = membersOf(p).filter((m) => m.hunts).length / p.total;
      expect(hunting, where).toBeGreaterThan(0.6);
      expect(hunting, `${where}: nobody goes for the fire`).toBeLessThan(0.95);
    }
  });

  it('ends on its captain: one a night, in the last wave, after everyone else', () => {
    for (const p of nights()) {
      const captains = membersOf(p).filter((m) => m.role === 'captain');
      expect(captains).toHaveLength(1);
      const last = p.waves.at(-1).members;
      expect(last.at(-1)).toBe(captains[0]);
      expect(captains[0]).toMatchObject({ hunts: true, elite: p.blood ? 'bloodlord' : 'captain' });
      expect(captains[0].afterS).toBeGreaterThan(Math.max(...last.slice(0, -1).map((m) => m.afterS)));
    }
  });

  it('grows by who comes: ember elites and a second captain from night 5, more groups, a tougher and quicker night', () => {
    const embers = (p) => membersOf(p).filter((m) => m.elite === 'ember').length;
    const lords = (p) => p.waves.slice(0, -1).flatMap((w) => w.members).filter((m) => m.role === 'lord');
    for (const seed of SEEDS) {
      expect([1, 2, 3].map((n) => [embers(plan(n, seed)), lords(plan(n, seed)).length])).toEqual([[0, 0], [0, 0], [0, 0]]);
      const later = Array.from({ length: 36 }, (_, i) => plan(5 + i, seed)).filter((p) => !p.blood);
      for (const p of later) {
        expect(lords(p).map((m) => m.elite), `night ${p.night}`).toEqual(['captain']);
        expect(embers(p), `night ${p.night}`).toBe(Math.min(4, p.night - 4));
      }
      for (const theme of ['archers', 'swarm', 'brutes', 'pack']) {
        const of = later.filter((p) => p.theme === theme);
        expect(of.at(-1).total, theme).toBeGreaterThanOrEqual(of[0].total);
        expect(of.at(-1).breath).toBeLessThanOrEqual(of[0].breath);
        expect(of.at(-1).wait).toBeLessThanOrEqual(of[0].wait);
        // Past the first nights it stands still, whoever is there: more is the player's to pick (game/dark.ts).
        expect(new Set(of.filter((p) => p.night >= 9).map((p) => `${p.total} ${p.breath} ${p.wait}`)).size, theme).toBe(1);
      }
    }
    expect(toughness(9)).toBeGreaterThan(toughness(1));
    expect(toughness(400)).toBe(toughness(8));
    expect(fierceness(5)).toBeGreaterThan(fierceness(1));
    expect(fierceness(400)).toBeLessThan(3);
  });

  it('a step of the dark brings what it says', () => {
    const at = (step, night = 12) => planNight({ night, seed: 5, landScore: () => 3, lord: 'spider', deep: depthOf({ step }) });
    const of = (p, role) => membersOf(p).filter((m) => m.role === role);
    const [none, heads, captain, guards] = [at(0), at(5), at(8), at(10)];
    expect(at(4).breath).toBeLessThan(none.breath);
    for (const w of heads.waves.slice(0, -1)) expect(w.members[0].elite, 'one in ember leads it').toBe('ember');
    expect(heads.total).toBe(none.total + none.waves.length - 1);
    expect(of(captain, 'lord').length).toBe(of(none, 'lord').length + 1);
    expect(guards.waves.at(-1).members.map((m) => m.role)).toEqual(['lord', 'lord', 'captain']);
    expect(at(18).total).toBeGreaterThan(at(17).total);
    // The early nights have no captain of their own, and get one.
    expect(of(at(8, 2), 'lord')).toHaveLength(1);
  });

  it('meets the players it finds: a stronger one has more to cut through, and is still the stronger for it', () => {
    expect(toughness(1, 1)).toBe(2);
    for (const night of [1, 3, 8]) {
      const [one, two] = [toughness(night, 4), toughness(night, 8)];
      expect(two).toBeGreaterThan(one);
      expect(two / 8, 'fewer blows for twice the blade').toBeLessThan(one / 4);
      expect(fierceness(night, 4) / 4, 'and a smaller part of a bigger bar').toBeLessThan(fierceness(night, 2) / 2);
    }
    expect(toughness(8, 1), 'late nights ask something of whoever stayed weak').toBeGreaterThan(2 * toughness(1, 1));
  });
});

describe('the blood moon', () => {
  it('is always night 4: every monster of its own rank, three lords, the last of them its captain, and fewer bodies', () => {
    for (const seed of SEEDS) {
      expect(isBloodNight(seed, FIRST_BLOOD_NIGHT)).toBe(true);
      const p = plan(4, seed);
      const all = membersOf(p);
      const lords = all.filter((m) => m.elite === 'bloodlord');
      const rest = all.filter((m) => m.elite === 'blood');
      expect(p).toMatchObject({ blood: true, theme: 'blood' });
      expect([lords.length, lords.length + rest.length]).toEqual([3, all.length]);
      expect(lords.map((m) => m.role)).toEqual(['lord', 'lord', 'captain']);
      expect(rest.length).toBeGreaterThanOrEqual(10);
      expect(rest.length).toBeLessThanOrEqual(15);
      expect(p.total).toBeLessThan(plan(3, seed).total);
    }
  });

  it('stays the smaller night whenever it comes back', () => {
    for (const seed of SEEDS) {
      const all = Array.from({ length: 36 }, (_, i) => plan(5 + i, seed));
      const mean = (list) => list.reduce((s, p) => s + p.total, 0) / list.length;
      const moons = all.filter((p) => p.blood);
      expect(moons.length).toBeGreaterThan(3);
      expect(mean(moons)).toBeLessThan(mean(all.filter((p) => !p.blood)) * 0.8);
    }
  });
});

describe('the pace', () => {
  /** Play `p` second by second: `standing(launched, secondsSinceLaunch)` is how many of the last wave still stand.
   *  Returns when each wave launched. */
  const play = (p, standing, seconds = 240) => {
    let pace = hornPace(0);
    const at = [];
    for (let t = 0; t <= seconds; t++) {
      const next = nextWave(p, pace, { now: t * 1000, standing: pace.launched ? standing(pace.launched, t - at.at(-1)) : 0 });
      if (next.launched > pace.launched) at.push(t);
      pace = next;
    }
    return at;
  };
  const sizeOf = (p, launched) => p.waves[launched - 1].members.length;

  it('opens 2 s after the horn, then brings each wave a breath after the one before is thinned to a third', () => {
    const p = plan(1);
    const at = play(p, (launched, s) => (s < 10 ? sizeOf(p, launched) : 1));
    expect(at[0]).toBe(FIRST_WAVE_S);
    expect(at).toHaveLength(p.waves.length);
    for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1]).toBe(10 + p.breath);
  });

  it('waits while more than a third stand, and no longer than the longest wait, so hiding never stops a night', () => {
    for (const p of nights()) {
      const at = play(p, (launched) => sizeOf(p, launched));
      expect(at, `night ${p.night}`).toHaveLength(p.waves.length);
      for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1]).toBe(Math.ceil(p.wait));
      const captainAt = at.at(-1) + p.waves.at(-1).members.at(-1).afterS;
      expect(captainAt, `night ${p.night}: its captain comes too near the dawn`).toBeLessThan(HALF_CYCLE_UNITS / GAME_UNITS_PER_SECOND - 60);
    }
  });

  it('starts the breath again when it is not thinned after all, and holds while the world is held', () => {
    const p = plan(2);
    let pace = { launched: 1, at: 0, thinnedAt: null };
    pace = nextWave(p, pace, { now: 5000, standing: 1 });
    pace = nextWave(p, pace, { now: 6000, standing: sizeOf(p, 1) });
    pace = nextWave(p, pace, { now: 7000, standing: 1 });
    expect(pace).toMatchObject({ launched: 1, thinnedAt: 7000 });
    for (let i = 0; i < 100; i++) pace = nextWave(p, pace, { now: 7000, standing: 0 });
    expect(pace.launched).toBe(1);
    expect(nextWave(p, pace, { now: 7000 + p.breath * 1000, standing: 0 }).launched).toBe(2);
  });
});

describe('the sides it comes from', () => {
  const octants = (sectors) => sectors.map((s) => ((Math.round(s.bearing / (Math.PI / 4)) % 8) + 8) % 8);
  const landAt = (scores) => (b) => scores[octants([{ bearing: b }])[0]] ?? 0;

  it('are opposite each other with land all round, and turn from night to night', () => {
    const seen = new Set();
    for (let night = 1; night <= 12; night++) {
      const [a, b] = octants(chooseBearings({ night, seed: 5, landScore: LAND }));
      expect(Math.abs(a - b)).toBe(4);
      seen.add(a);
    }
    expect(seen.size).toBeGreaterThan(2);
  });

  it('are both on land whenever two land bearings stand 90 degrees apart, the better land first', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const at = (landScore) => octants(chooseBearings({ night: 5, seed, landScore }));
      expect(at(landAt({ 4: 3, 5: 3, 6: 3 })).sort(), 'the middle of a short arc').toEqual([4, 6]);
      expect(at(landAt({ 4: 1, 5: 3, 6: 1 })).sort(), 'the best single bearing took a sea one').toEqual([4, 6]);
      expect(at(landAt({ 0: 3, 2: 2, 5: 1 })), 'less land won').toEqual([0, 2]);
    }
  });

  it('are the one land side, wide, when there is no other', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const sectors = chooseBearings({ night: 3, seed, landScore: landAt({ 4: 3, 5: 2 }) });
      expect(sectors).toHaveLength(1);
      expect([4, 5]).toContain(octants(sectors)[0]);
      expect(sectors[0].halfAngle).toBe(SECTOR_HALF.widened);
    }
    expect(membersOf(planNight({ night: 3, landScore: landAt({ 4: 3 }) })).every((m) => m.side === 0)).toBe(true);
  });

  it('score a bearing by three probes 32 to 48 m out, above the sea', () => {
    const probes = [];
    const surface = (x, z) => { probes.push([Math.round(x), Math.round(z)]); return { surfaceY: z > -40 ? SEA_LEVEL + 5 : SEA_LEVEL }; };
    const score = landScoreFrom(surface, 0, 0);
    expect(score(0), 'north: 32 m stands on land, 40 and 48 m in the sea').toBe(1);
    expect(probes).toEqual([[0, -32], [0, -40], [0, -48]]);
    expect(score(Math.PI), 'south is all land').toBe(3);
  });
});

describe('the horn', () => {
  it('sends off every natural hostile beyond 30 m that is not hunting the player', () => {
    const mobs = [
      { id: 1, x: 40, z: 0, health: 30, natural: true }, { id: 2, x: 0, z: -90, health: 30, natural: true },
      { id: 3, x: 25, z: 0, health: 30, natural: true }, { id: 4, x: 50, z: 0, health: 30, natural: true, isAggro: true },
      { id: 5, x: 60, z: 0, health: 30, natural: true, passive: true }, { id: 6, x: 70, z: 0, health: 30 },
      { id: 8, x: 45, z: 0, health: 0, natural: true },
    ];
    expect(hornSweep(mobs, { px: 0, pz: 0 })).toEqual([1, 2]);
    expect(hornSweep(mobs, { px: 40, pz: 0 }), 'measured from the player, not the Hearth').toEqual([2]);
  });

  it('makes room from the farthest of the day\'s own the player is not fighting, beyond 30 m, and only as much as is needed', () => {
    const mobs = [
      { id: 1, x: 80, z: 0, health: 50 }, { id: 2, x: 0, z: 60, health: 50 }, { id: 3, x: 31, z: 0, health: 50 },
      { id: 4, x: 25, z: 0, health: 50 }, { id: 6, x: 0, z: -85, health: 50, isAggro: true }, { id: 8, x: -88, z: 0, health: 0 },
    ].map((m) => ({ ...m, natural: true }));
    mobs.push({ id: 7, x: -70, z: 0, health: 50 }); // somebody's guard
    expect(CLEAR_BEYOND_M).toBe(30);
    expect(hornClearance(mobs, { px: 0, pz: 0, free: 1, need: 3 })).toEqual([1, 2]);
    expect(hornClearance(mobs, { px: 0, pz: 0, free: 0, need: 9 }), 'it took one it must not').toEqual([1, 2, 3]);
    expect(hornClearance(mobs, { px: 0, pz: 0, free: 7, need: 7 })).toEqual([]);
  });
});

describe('a marcher\'s way', () => {
  const goal = { x: 0, z: 0 };
  /** Step a marcher along `path`, [seconds, x, z] each; returns its last track and the modes it went through. */
  const walk = (path, g = goal) => {
    let t = null;
    const modes = [];
    for (const [s, x, z] of path) { t = marchStep(t, { x, z, now: s * 1000, goal: g }); modes.push(t.mode); }
    return { t, modes };
  };
  const W = STUCK.windowMs / 1000;
  const S = STUCK.sideMs / 1000;

  it('heads for its goal while it moves, and sidesteps 8 m, square to its way, when it does not', () => {
    const { t, modes } = walk([[0, 0, 40], [W, 0, 30], [2 * W, 0, 29]]);
    expect(modes).toEqual(['march', 'march', 'side']);
    expect(Math.abs(t.anchorX)).toBeCloseTo(STUCK.sideM, 6);
    expect(t.anchorZ).toBeCloseTo(29, 6);
    const back = marchStep(t, { x: 3, z: 29, now: (2 * W + S) * 1000, goal });
    expect([back.mode, back.anchorX, back.anchorZ]).toEqual(['march', 0, 0]);
  });

  it('is lost at a wall two sidesteps, one to each side, did not get it past, though it walked back to it each time', () => {
    const { modes } = walk([
      [0, 0, 15], [W, 0, 15], [W + S, 8, 15], [2 * W + S, 0.5, 15], [3 * W + S, 0.5, 15],
      [3 * W + 2 * S, -8, 15], [4 * W + 2 * S, -0.5, 15], [5 * W + 2 * S, -0.5, 15],
    ]);
    expect(modes).toEqual(['march', 'side', 'march', 'march', 'side', 'march', 'march', 'lost']);
    const one = walk([[0, 0, 15], [W, 0, 15]]).t.anchorX;
    const two = walk([[0, 0, 15], [W, 0, 15], [W + S, 0, 15], [2 * W + S, 0, 15]]).t.anchorX;
    expect(Math.sign(two)).toBe(-Math.sign(one));
  });

  it('forgets its sidesteps once it gains on its goal, or its goal moves and it gains on that', () => {
    expect(walk([[0, 0, 40], [W, 0, 40], [W + S, 4, 40], [2 * W + S, 4, 30]]).t).toMatchObject({ mode: 'march', tries: 0 });
    let { t } = walk([[0, 0, 10], [W, 0, 10]]);
    expect(t.tries).toBe(1);
    const far = { x: 0, z: 60 };
    t = marchStep(t, { x: 0, z: 10, now: (W + S) * 1000, goal: far });
    t = marchStep(t, { x: 0, z: 30, now: (2 * W + S) * 1000, goal: far });
    expect([t.mode, t.tries]).toEqual(['march', 0]);
  });

  it('holds where it has arrived, however long, and is judged afresh when its goal moves off', () => {
    const still = Array.from({ length: 61 }, (_, s) => [s, ARRIVED_M - 0.1, 0]);
    const { t, modes } = walk(still);
    expect(new Set(modes)).toEqual(new Set(['march']));
    const next = marchStep(t, { x: ARRIVED_M - 0.1, z: 0, now: 61000, goal: { x: 30, z: 0 } });
    expect([next.mode, next.anchorX]).toEqual(['march', 30]);
    expect(walk([[0, ARRIVED_M + 0.1, 0], [W, ARRIVED_M + 0.1, 0]]).t.mode, 'just short of it is stuck').toBe('side');
  });
});
