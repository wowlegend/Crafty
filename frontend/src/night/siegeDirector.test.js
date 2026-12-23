import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  WAVE_UNITS, WAVE_CAP, HUB_SLOTS, CAPTAIN_SCALE, CLEAR_BEYOND_M, STUCK, SECTOR_HALF, ARRIVED_M,
  unitsIntoNight, waveSizes, eliteCount, planNight, chooseBearings, landScoreFrom, waveLaunchesBetween, hornClearance, hornSweep,
  marchStep, rngFor, MEMBER_GAP_UNITS, NIGHT_ONE_GAP_UNITS, memberGapUnits, NIGHT_ONE_MARCHER_SCALE,
} from './siegeDirector.ts';
import { siegeParams, HALF_CYCLE_UNITS, GAME_UNITS_PER_SECOND, DAY_LENGTH_SECONDS } from '../game/dayNight.ts';
import { MOB_TYPES } from '../game/mobTypes.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { solveMeleeDamage } from '../utils/combat.js';
import { getWeaponBaseDamage } from '../game/equipment.ts';
import { BEAST_FORMS, resolveFormMelee, formMeleeCooldownMult } from '../game/beasts.ts';
import { SWING_COOLDOWN_MS } from '../game/meleeString.ts';

// These cases pin a roll through Math.random; the game draws from its seeded streams (src/game/simRandom.js),
// so route those streams back to Math.random here.
vi.mock('../game/simRandom.ts', () => ({ simStream: () => () => Math.random(), simSeed: () => 0, pinSimRolls: () => {} }));

// THE SIEGE DIRECTOR'S RULES (W3-A task script, unit N4; DECISIONS 2026-11-01 (W3-A PR C) item 520). Pure: the waves on
// the night's clock, their sizes, the bearings, the captain, the horn's room among the day's mobs, the launch rule and a
// marcher's way round a wall; then the two claims the task script makes of them, a whole night placed inside the cap from
// the population a day leaves, and the night-1 captain killable by a level-2 beast inside the held roar.
const LAND = () => 3;
afterEach(() => vi.restoreAllMocks());

describe('the night\'s clock', () => {
  it('launches the waves at 0, 180 and 380 units into the night, and reads -1 by day and the same while held', () => {
    expect(WAVE_UNITS).toEqual([0, 180, 380]);
    expect(planNight({ night: 1, landScore: LAND }).waves.map((w) => w.atUnit)).toEqual([0, 180, 380]);
    expect(unitsIntoNight(HALF_CYCLE_UNITS + 250)).toBe(250);
    expect(unitsIntoNight(HALF_CYCLE_UNITS + 250), 'the same gameTime read twice moved').toBe(250);
    expect(unitsIntoNight(3 * HALF_CYCLE_UNITS + 10), 'a later night is not read from its own start').toBe(10);
    expect([0, 100, HALF_CYCLE_UNITS - 1, 2 * HALF_CYCLE_UNITS].map(unitsIntoNight), 'a day unit reads as night').toEqual([-1, -1, -1, -1]);
  });

  it('launches each wave once: a jump launches every wave it passes, a resumed night none, a boundary once', () => {
    const plan = planNight({ night: 4, landScore: LAND });
    expect(waveLaunchesBetween(plan, -1, 0), 'the horn did not launch wave 1').toEqual([0]);
    expect(waveLaunchesBetween(plan, 10, 400)).toEqual([1, 2]);
    expect(waveLaunchesBetween(plan, 250, 250), 'a resumed night launched a wave').toEqual([]);
    expect(waveLaunchesBetween(plan, 179, 180)).toEqual([1]);
    expect(waveLaunchesBetween(plan, 180, 181), 'wave 2 launched twice').toEqual([]);
  });
});

describe('the waves', () => {
  it('ramp with the night and stop at 10', () => {
    const table = Array.from({ length: 12 }, (_, i) => waveSizes(i + 1));
    expect(table).toEqual([
      [4, 4, 4], [3, 3, 5], [3, 4, 6], [4, 5, 7], [4, 5, 8], [5, 6, 9],
      [5, 7, 10], [6, 8, 10], [6, 8, 10], [7, 9, 10], [7, 10, 10], [8, 10, 10],
    ]);
    expect(table.flat().every((s) => s <= WAVE_CAP)).toBe(true);
    expect(waveSizes(40), 'the cap does not hold far out').toEqual([10, 10, 10]);
  });

  it('are gentle on night 1: two bearings, 4, 4 and 4, no ember elite, the captain at x1.6', () => {
    const plan = planNight({ night: 1, landScore: LAND });
    expect(plan.sectors).toHaveLength(2);
    expect(plan.waves.map((w) => w.members.length)).toEqual([4, 4, 4]);
    expect(plan.waves.flatMap((w) => w.members).filter((m) => m.elite === 'ember'), 'night 1 carries an ember elite').toEqual([]);
    expect(plan.waves[2].members[0]).toMatchObject({ role: 'captain', type: 'emberhusk', scale: CAPTAIN_SCALE.firstNight });
    expect(CAPTAIN_SCALE.firstNight).toBe(1.6);
    expect(plan.total).toBe(12);
    const scales = plan.waves.map((w) => [...new Set(w.members.filter((m) => m.role === 'wave').map((m) => m.scale))]);
    expect(scales, 'night 1\'s marchers by wave').toEqual(NIGHT_ONE_MARCHER_SCALE.map((s) => [s]));
    expect(NIGHT_ONE_MARCHER_SCALE).toEqual([1.6, 2.4, 2.4]);
    expect(planNight({ night: 2, landScore: LAND }).waves.flatMap((w) => w.members).filter((m) => m.role === 'wave').every((m) => m.scale === 1)).toBe(true);
  });

  it('carry exactly one captain, first in wave 3: an ember husk to tier 1, a moss brute from tier 2, x2.4 after night 1', () => {
    let checked = 0;
    for (let night = 1; night <= 12; night++) {
      for (let zoneTier = 0; zoneTier <= 4; zoneTier++) {
        const plan = planNight({ night, zoneTier, landScore: LAND });
        const captains = plan.waves.flatMap((w) => w.members.map((m, i) => ({ ...m, wave: w.index, at: i }))).filter((m) => m.role === 'captain');
        expect(captains, `night ${night} tier ${zoneTier}: not one captain`).toHaveLength(1);
        expect([captains[0].wave, captains[0].at], `night ${night}: the captain is not first in wave 3`).toEqual([2, 0]);
        expect(captains[0].type).toBe(zoneTier >= 2 ? 'moss_brute' : 'emberhusk');
        expect(captains[0].scale).toBe(night === 1 ? 1.6 : 2.4);
        checked += 1;
      }
    }
    expect(checked).toBe(60);
  });

  // "Ember elites: min(3, floor((n - 1) / 2)), placed in waves 2 and 3" (encounters-siege plan, wave sizes): split between
  // them, wave 2 taking the odd one, each on its first wave members, so wave 3 carries an elite beside its captain.
  it('split the night\'s ember elites between waves 2 and 3, on the first wave members of each', () => {
    const plan = planNight({ night: 9, landScore: LAND });
    expect(eliteCount(9)).toBe(3);
    const embers = plan.waves.flatMap((w) => w.members.map((m, i) => (m.elite === 'ember' ? [w.index, i] : null))).filter(Boolean);
    expect(embers, 'night 9: the elites are not two on wave 2 and one on wave 3 after its captain').toEqual([[1, 0], [1, 1], [2, 1]]);
    for (let night = 1; night <= 12; night++) {
      const e = eliteCount(night);
      const perWave = planNight({ night, landScore: LAND }).waves.map((w) => {
        const wave = w.members.filter((m) => m.role === 'wave');
        const n = wave.filter((m) => m.elite === 'ember').length;
        expect(wave.slice(0, n).every((m) => m.elite === 'ember'), `night ${night} wave ${w.index + 1}: an elite is not first`).toBe(true);
        return n;
      });
      expect(perWave, `night ${night}: ${e} elites not split between waves 2 and 3`).toEqual([0, Math.ceil(e / 2), Math.floor(e / 2)]);
    }
    expect(eliteCount(1)).toBe(0);
    expect(eliteCount(40)).toBe(3);
  });

  it('draw night 1 from the husks only, and never a moss brute but the captain', () => {
    for (let night = 1; night <= 12; night++) {
      const types = planNight({ night, landScore: LAND }).waves.flatMap((w) => w.members.filter((m) => m.role === 'wave').map((m) => m.type));
      if (night === 1) expect(new Set(types), 'night 1 drew more than the husks').toEqual(new Set(types.filter((t) => ['zombie', 'emberhusk'].includes(t))));
      expect(types.includes('moss_brute'), `night ${night} drew a moss brute in a wave`).toBe(false);
      expect(types.every((t) => MOB_TYPES[t] && !MOB_TYPES[t].passive), `night ${night} drew a passive`).toBe(true);
    }
  });
});

describe('the flanks', () => {
  // Mutation F1: give every member of a wave one bearingIndex (the wave's); F2: start every wave on sector 0.
  it('split every wave across both bearings, the side that sends more turning over wave by wave, the captain from the richest', () => {
    for (let night = 1; night <= 12; night++) {
      const plan = planNight({ night, seed: 5, landScore: LAND });
      for (const w of plan.waves) {
        const sides = [0, 1].map((b) => w.members.filter((m) => m.bearingIndex === b).length);
        expect(sides.every((n) => n >= 1), `night ${night} wave ${w.index + 1} came from one side (${sides})`).toBe(true);
        expect(Math.abs(sides[0] - sides[1]), `night ${night} wave ${w.index + 1} is lopsided (${sides})`).toBeLessThanOrEqual(1);
        expect(w.members[0].bearingIndex, `night ${night} wave ${w.index + 1} starts on the wrong side`).toBe(w.index % 2);
      }
      expect(plan.waves[2].members.find((m) => m.role === 'captain').bearingIndex).toBe(0);
    }
    expect(planNight({ night: 1, landScore: LAND }).waves.map((w) => w.members.map((m) => m.bearingIndex)))
      .toEqual([[0, 1, 0, 1], [1, 0, 1, 0], [0, 1, 0, 1]]);
  });
});

describe('the arrival', () => {
  // Mutation G1: every member's delayUnits 0 (the wave placed at once); G2: the captain due with the first pair.
  it('brings each wave in pairs a gap apart, the captain one gap after the last pair, all before the next wave and dawn', () => {
    for (let night = 1; night <= 12; night++) {
      const plan = planNight({ night, seed: 5, landScore: LAND });
      for (const w of plan.waves) {
        const others = w.members.filter((m) => m.role !== 'captain').map((m) => m.delayUnits);
        expect(others, `night ${night} wave ${w.index + 1}: not in pairs`).toEqual(others.map((_, j) => Math.floor(j / 2) * memberGapUnits(night)));
        const last = Math.max(...w.members.map((m) => m.delayUnits));
        const next = WAVE_UNITS[w.index + 1] ?? HALF_CYCLE_UNITS;
        expect(w.atUnit + last, `night ${night} wave ${w.index + 1} still arriving at the next wave or dawn`).toBeLessThan(next);
      }
      const third = plan.waves[2].members;
      const captain = third.find((m) => m.role === 'captain');
      expect(captain.delayUnits, `night ${night}: the captain is not the wave's last`)
        .toBe(Math.max(...third.filter((m) => m !== captain).map((m) => m.delayUnits)) + memberGapUnits(night));
    }
    expect([memberGapUnits(1), memberGapUnits(2)]).toEqual([NIGHT_ONE_GAP_UNITS, MEMBER_GAP_UNITS]);
    expect(planNight({ night: 1, landScore: LAND }).waves.map((w) => w.members.map((m) => m.delayUnits)))
      .toEqual([[0, 0, 70, 70], [0, 0, 70, 70], [140, 0, 0, 70]]);
  });
});

describe('the bearings', () => {
  const angles = (args) => chooseBearings(args).map((sector) => sector.bearing);
  it('are two every night, never within 90 degrees, and the same for the same world and night', () => {
    const ok = (bs) => bs.length < 2 || Math.abs(((bs[0] - bs[1] + 3 * Math.PI) % (2 * Math.PI)) - Math.PI) >= Math.PI / 2 - 1e-9;
    let pairs = 0;
    for (let night = 1; night <= 12; night++) {
      for (const seed of [1, 12345, 99]) {
        const bs = angles({ night, seed, landScore: LAND });
        expect(bs.length).toBe(2);
        expect(ok(bs), `night ${night} seed ${seed}: two bearings within 90 degrees (${bs})`).toBe(true);
        expect(angles({ night, seed, landScore: LAND }), 'a reload chose another bearing').toEqual(bs);
        if (bs.length === 2) pairs += 1;
      }
    }
    expect(pairs).toBe(36);
    const spread = new Set([1, 2, 3, 4, 5, 6, 7, 8].map((night) => angles({ night, seed: 7, landScore: LAND })[0]));
    expect(spread.size, 'equal land always picks the same bearing: the tie-break is not seeded').toBeGreaterThan(2);
  });

  it('never come out of the sea while a land bearing exists, and prefer the most land', () => {
    const seaEast = (b) => (Math.sin(b) > 0.1 ? 0 : 3); // every bearing with an eastward part is sea
    for (let night = 1; night <= 12; night++) {
      for (const b of angles({ night, seed: 3, landScore: seaEast })) {
        expect(Math.sin(b) > 0.1, `night ${night}: a sea bearing ${b} was chosen`).toBe(false);
      }
    }
    const one = (b) => (Math.abs(b - Math.PI) < 1e-9 ? 3 : 1);
    expect(angles({ night: 1, seed: 3, landScore: one })[0], 'the bearing with the most land lost').toBe(Math.PI);
  });

  // The static review's F1 (round 2 of phase 2a): picked one at a time, the best bearing first, a land arc of three
  // octants loses its pair whenever the tie puts its middle first, since both ends are 45 degrees from it.
  it('take a land pair 90 degrees apart whenever one exists, whichever bearing the tie puts first', () => {
    const octant = (b) => ((Math.round(b / (Math.PI / 4)) % 8) + 8) % 8;
    const arc = (b) => ([4, 5, 6].includes(octant(b)) ? 3 : 0); // land at 180, 225 and 270 degrees only
    let cases = 0;
    const sea = [];
    for (let night = 3; night <= 12; night++) {
      for (let seed = 1; seed <= 50; seed++) {
        const degrees = angles({ night, seed, landScore: arc }).map((b) => octant(b) * 45).sort((a, b) => a - b);
        if (degrees.join() !== '180,270') sea.push({ night, seed, degrees });
        cases += 1;
      }
    }
    expect(cases).toBe(500);
    expect(sea.slice(0, 3), `${sea.length} of 500 nights took a sea bearing beside a land pair 90 degrees apart`).toEqual([]);
    // The best single bearing (225, all land) loses to a weaker pair that is all land: a pair is judged whole.
    const peak = (b) => ({ 4: 1, 5: 3, 6: 1 })[octant(b)] ?? 0;
    for (const seed of [1, 2, 3, 12345]) {
      expect(angles({ night: 5, seed, landScore: peak }).map((b) => octant(b) * 45).sort((a, b) => a - b),
        `seed ${seed}: the best single bearing took a sea one beside it`).toEqual([180, 270]);
    }
    // Two all-land pairs: 0 and 90 degrees hold 5 between them, 45 and 225 hold 4. Where the tie ranks 45 first, its
    // partner (225) comes before the richer pair in rank order, so only the sum picks 0 and 90.
    const rich = (b) => ({ 0: 3, 1: 3, 2: 2, 5: 1 })[octant(b)] ?? 0;
    let middleFirst = 0;
    for (let seed = 1; seed <= 40; seed++) {
      expect(angles({ night: 4, seed, landScore: rich }).map((b) => octant(b) * 45),
        `seed ${seed}: the pair with less land won, or its richer bearing (waves 1 and 3) is not first`).toEqual([0, 90]);
      if (octant(angles({ night: 4, seed, count: 1, landScore: rich })[0]) === 1) middleFirst += 1;
    }
    expect(middleFirst, 'SETUP: no seed ranks 45 degrees before 0, so the sum is never what decides').toBeGreaterThan(0);
  });

  // The plan's sea rule (encounters-siege plan, Review Focus 2): waves come from land, or from a widened sector, logged.
  it('widen a bearing with no land to PI/3 and flag it for the spawn log, only when no land pair 90 degrees apart exists', () => {
    const octant = (b) => ((Math.round(b / (Math.PI / 4)) % 8) + 8) % 8;
    const apart = (a, b) => Math.abs(((a - b + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
    expect(SECTOR_HALF).toEqual({ land: Math.PI / 6, widened: Math.PI / 3 });
    const pairless = (b) => ([4, 5].includes(octant(b)) ? 3 : 0); // land at 180 and 225 only, 45 degrees apart
    let cases = 0;
    for (let night = 3; night <= 12; night++) {
      for (let seed = 1; seed <= 20; seed++) {
        const [land, sea] = chooseBearings({ night, seed, landScore: pairless });
        expect([land.fallback, land.halfAngle], `night ${night} seed ${seed}: the land bearing was widened`).toEqual([false, SECTOR_HALF.land]);
        expect([sea.fallback, sea.halfAngle], `night ${night} seed ${seed}: the sea bearing was not widened and flagged`).toEqual([true, SECTOR_HALF.widened]);
        expect([4, 5].some((k) => apart(sea.bearing, (k * Math.PI) / 4) <= SECTOR_HALF.widened),
          `night ${night} seed ${seed}: the widened sector at ${octant(sea.bearing) * 45} degrees reaches no land`).toBe(true);
        cases += 1;
      }
    }
    expect(cases).toBe(200);
    for (let night = 1; night <= 12; night++) {
      for (const [name, landScore] of [['full', LAND], ['one probe of three', () => 1]]) {
        expect(chooseBearings({ night, seed: 5, landScore }).filter((s) => s.fallback || s.halfAngle !== SECTOR_HALF.land),
          `night ${night}: a sector was widened with land (${name}) on every bearing`).toEqual([]);
      }
    }
    expect(chooseBearings({ night: 4, seed: 5, landScore: () => 0 }).map((s) => [s.fallback, s.halfAngle]), 'an all-sea ring was not widened')
      .toEqual([[true, SECTOR_HALF.widened], [true, SECTOR_HALF.widened]]);
    expect(planNight({ night: 4, seed: 9, landScore: pairless }).sectors.map((s) => s.fallback), 'the plan dropped the flag').toEqual([false, true]);
  });

  it('stand opposite where land lies all round, and as far apart as the land allows where it does not', () => {
    for (let night = 1; night <= 12; night++) {
      for (const seed of [1, 2, 12345]) {
        const [a, b] = angles({ night, seed, landScore: LAND });
        expect(Math.abs(((a - b + 3 * Math.PI) % (2 * Math.PI)) - Math.PI), `night ${night} seed ${seed}: not opposite`).toBeCloseTo(Math.PI, 9);
      }
    }
    // Land from north-east round to south-west (octants 1 to 5): its ends are 180 degrees apart, and both are land.
    const arc = (bearing) => ([1, 2, 3, 4, 5].includes(Math.round(bearing / (Math.PI / 4)) % 8) ? 3 : 0);
    for (let seed = 1; seed <= 20; seed++) {
      expect(angles({ night: 1, seed, landScore: arc }).map((x) => Math.round(x / (Math.PI / 4))).sort(), `seed ${seed}`).toEqual([1, 5]);
    }
  });

  it('score a bearing by three probes from the anchor, 32 to 48 m out, above the sea', () => {
    const probes = [];
    const surface = (x, z) => { probes.push([Math.round(x), Math.round(z)]); return { surfaceY: z > -40 ? SEA_LEVEL + 5 : SEA_LEVEL }; };
    const score = landScoreFrom(surface, 0, 0);
    expect(score(0), 'north: 32 m stands on land, 40 and 48 m in the sea').toBe(1);
    expect(probes).toEqual([[0, -32], [0, -40], [0, -48]]);
    expect(score(Math.PI), 'south is all land').toBe(3);
    expect(probes.slice(3)).toEqual([[0, 32], [0, 40], [0, 48]]);
    expect(landScoreFrom(() => ({ surfaceY: SEA_LEVEL }), 0, 0)(1), 'the sea scores').toBe(0);
  });
});

describe('the horn\'s sweep', () => {
  it('sends off every natural hostile beyond 30 m that is not hunting the player, whatever room the night needs', () => {
    const mobs = [
      { id: 1, x: 40, z: 0, health: 30, natural: true }, { id: 2, x: 0, z: -90, health: 30, natural: true },
      { id: 3, x: 25, z: 0, health: 30, natural: true }, { id: 4, x: 50, z: 0, health: 30, natural: true, isAggro: true },
      { id: 5, x: 60, z: 0, health: 30, natural: true, passive: true }, { id: 6, x: 70, z: 0, health: 30, siegeRole: 'wave' },
      { id: 7, x: 80, z: 0, health: 30, isStatic: true, natural: true }, { id: 8, x: 45, z: 0, health: 0, natural: true },
      { id: 9, x: 55, z: 0, health: 30 },
    ];
    expect(hornSweep(mobs, { px: 0, pz: 0 })).toEqual([1, 2]);
    expect(hornSweep(mobs, { px: 40, pz: 0 }), 'measured from the player, not the Hearth').toEqual([2]);
  });
});

describe('the horn\'s room', () => {
  it('retires the farthest mobs the player is not fighting, beyond 30 m, until the night fits', () => {
    const mobs = [
      { id: 1, x: 80, z: 0, health: 50 }, { id: 2, x: 0, z: 60, health: 50 }, { id: 3, x: 31, z: 0, health: 50 },
      { id: 4, x: 25, z: 0, health: 50 }, { id: 5, x: 90, z: 0, health: 50, isStatic: true }, { id: 6, x: 0, z: -85, health: 50, isAggro: true },
      { id: 7, x: -70, z: 0, health: 50, siegeRole: 'wave' }, { id: 8, x: -88, z: 0, health: 0 },
    ];
    expect(CLEAR_BEYOND_M).toBe(30);
    expect(hornClearance(mobs, { px: 0, pz: 0, free: 1, need: 3 })).toEqual([1, 2]);
    expect(hornClearance(mobs, { px: 0, pz: 0, free: 0, need: 9 }), 'it took one it must not').toEqual([1, 2, 3]);
    expect(hornClearance(mobs, { px: 0, pz: 0, free: 7, need: 7 }), 'room was made where none was needed').toEqual([]);
  });

  // The day the night follows: the spawner fills to the day cap (siegeParams(0, z).maxMobs, the hub's four static NPCs
  // among them) between 20 and 90 m of the player at the Hearth; a third are passive, and a fifth of the hostiles are
  // already hunting the player. No mob is killed all night, so every slot a wave takes was free or made free.
  const carried = (zoneTier, rng) => {
    const out = Array.from({ length: HUB_SLOTS }, (_, i) => ({ id: `hub${i}`, x: 3 + i, z: 3, health: 120, isStatic: true }));
    for (let i = out.length; i < siegeParams(0, zoneTier).maxMobs; i++) {
      const r = 20 + rng() * 70;
      const a = rng() * 2 * Math.PI;
      out.push({ id: i, x: r * Math.sin(a), z: -r * Math.cos(a), health: 50, isAggro: rng() < 0.2 && rng() < 0.67, passive: rng() < 0.33 });
    }
    return out;
  };

  it('places every member of every night inside the cap, from the population a day leaves, with no kill', () => {
    expect(DAY_LENGTH_SECONDS, 'the day this was measured on').toBe(480);
    const nightSec = HALF_CYCLE_UNITS / GAME_UNITS_PER_SECOND;
    let cases = 0;
    for (let night = 1; night <= 12; night++) {
      for (let zoneTier = 0; zoneTier <= 4; zoneTier++) {
        const plan = planNight({ night, zoneTier, landScore: LAND });
        const cap = siegeParams(night, zoneTier).maxMobs;
        const mobs = carried(zoneTier, rngFor(night * 31 + zoneTier, night));
        let alive = mobs.length;
        alive -= hornClearance(mobs, { px: 0, pz: 0, free: cap - alive, need: plan.total }).length;
        const queue = [];
        let prev = -1;
        let placed = 0;
        let peak = alive;
        let captainAfter = null;
        for (let sec = 0; sec < nightSec; sec++) {
          const now = sec * GAME_UNITS_PER_SECOND;
          for (const k of waveLaunchesBetween(plan, prev, now)) queue.push(...plan.waves[k].members.map((m) => ({ ...m, launched: sec })));
          prev = now;
          const n = Math.min(3, cap - alive, queue.length);
          for (const m of queue.splice(0, n)) if (m.role === 'captain') captainAfter = sec - m.launched;
          placed += n;
          alive += n;
          peak = Math.max(peak, alive);
        }
        const where = `night ${night} tier ${zoneTier} (cap ${cap}, ${plan.total} members)`;
        expect(placed, `${where}: the night's waves were starved, ${queue.length} never placed`).toBe(plan.total);
        expect(peak, `${where}: the cap was passed`).toBeLessThanOrEqual(cap);
        expect(captainAfter, `${where}: the captain did not come within 2 s of wave 3`).toBeLessThanOrEqual(2);
        cases += 1;
      }
    }
    expect(cases).toBe(60);
  });
});

describe('a marcher at a wall', () => {
  const objective = { x: 0, z: 0 };
  const player = { x: 5, z: 5 };
  it('marches on its objective while it moves, sidesteps 8 m when it does not, and hunts after two sidesteps', () => {
    let t = marchStep(null, { x: 0, z: 40, now: 0, objective, player });
    expect([t.mode, t.anchorX, t.anchorZ]).toEqual(['march', 0, 0]);
    t = marchStep(t, { x: 0, z: 30, now: STUCK.windowMs, objective, player });
    expect(t.mode, 'a mob 10 m on in 6 s was called stuck').toBe('march');
    t = marchStep(t, { x: 0, z: 29, now: 2 * STUCK.windowMs, objective, player });
    expect(t.mode, 'a mob 1 m on in 6 s did not sidestep').toBe('side');
    expect(Math.hypot(t.anchorX - 0, t.anchorZ - 29), 'the sidestep is not 8 m').toBeCloseTo(STUCK.sideM, 6);
    expect(t.anchorZ, 'the sidestep is not square to the line to the objective').toBeCloseTo(29, 6);
    const firstSide = Math.sign(t.anchorX);
    t = marchStep(t, { x: 2, z: 29, now: 2 * STUCK.windowMs + STUCK.sideMs - 1, objective, player });
    expect(t.mode, 'the sidestep ended early').toBe('side');
    t = marchStep(t, { x: 3, z: 29, now: 2 * STUCK.windowMs + STUCK.sideMs, objective, player });
    expect([t.mode, t.anchorX, t.anchorZ], 'it did not march again after its sidestep').toEqual(['march', 0, 0]);
    const back = 2 * STUCK.windowMs + STUCK.sideMs;
    t = marchStep(t, { x: 3, z: 28.5, now: back + STUCK.windowMs, objective, player });
    expect(t.mode).toBe('side');
    expect(Math.sign(t.anchorX - 3), 'the second sidestep went the same way').toBe(-firstSide);
    t = marchStep(t, { x: 3, z: 28.5, now: back + STUCK.windowMs + STUCK.sideMs, objective, player });
    t = marchStep(t, { x: 3, z: 28.4, now: back + 2 * STUCK.windowMs + STUCK.sideMs, objective, player });
    expect([t.mode, t.anchorX, t.anchorZ], 'a mob stuck after two sidesteps did not hunt the player').toEqual(['hunt', 5, 5]);
    expect(marchStep(t, { x: 9, z: 9, now: 1e6, objective, player: { x: 7, z: 1 } }), 'the hunt let go of the player')
      .toMatchObject({ mode: 'hunt', anchorX: 7, anchorZ: 1 });
  });

  // The static review's F3 (round 2 of phase 2a): a marcher stopped beside its objective read as stuck, stepped 8 m out
  // and walked back, every 16 s.
  it('holds a marcher that has reached its objective, never calling it stuck', () => {
    expect(ARRIVED_M).toBe(3);
    for (const [x, z] of [[1, 0], [0, 0], [0, -2.9]]) {
      let t = null;
      const modes = new Set();
      for (let now = 0; now <= 60_000; now += 1000) {
        t = marchStep(t, { x, z, now, objective, player: { x: 25, z: 0 } });
        modes.add(t.mode);
      }
      expect([[...modes], t.anchorX, t.anchorZ], `a marcher still at (${x}, ${z}) for 60 s did not hold on its objective`).toEqual([['march'], 0, 0]);
      expect(t.tries).toBe(0);
    }
    let t = marchStep(null, { x: 3.1, z: 0, now: 0, objective, player });
    t = marchStep(t, { x: 3.1, z: 0, now: STUCK.windowMs, objective, player });
    expect(t.mode, 'a marcher still 3.1 m out was not called stuck').toBe('side');
    // Held 20 s, then its objective moves 30 m off (a doused Hearth hands the march to the player): a fresh window.
    let held = null;
    for (let now = 0; now <= 20_000; now += 1000) held = marchStep(held, { x: 1, z: 0, now, objective, player });
    held = marchStep(held, { x: 1, z: 0, now: 21_000, objective: { x: 30, z: 0 }, player });
    expect([held.mode, held.anchorX], 'a marcher leaving its objective was judged on the window before it arrived').toEqual(['march', 30]);
    // The review's walk: it steps toward its anchor and stops 1 m short of a march's. Held, it never leaves.
    let pos = { x: 1, z: 0 };
    let walk = null;
    let modes = '';
    for (let now = 0; now <= 60_000; now += 1000) {
      walk = marchStep(walk, { x: pos.x, z: pos.z, now, objective, player: { x: 25, z: 0 } });
      modes += walk.mode[0];
      const dx = walk.anchorX - pos.x;
      const dz = walk.anchorZ - pos.z;
      const d = Math.hypot(dx, dz);
      const step = Math.max(0, Math.min(d - (walk.mode === 'march' ? 1 : 0), 2));
      if (d > 0) pos = { x: pos.x + (dx / d) * step, z: pos.z + (dz / d) * step };
    }
    expect(modes, 'the marcher at the brazier left it').toBe('m'.repeat(61));
  });

  it('clears its count of sidesteps once it moves again', () => {
    let t = marchStep(null, { x: 0, z: 40, now: 0, objective, player });
    t = marchStep(t, { x: 0, z: 40, now: STUCK.windowMs, objective, player });
    t = marchStep(t, { x: 4, z: 40, now: STUCK.windowMs + STUCK.sideMs, objective, player });
    expect(t.tries).toBe(1);
    t = marchStep(t, { x: 4, z: 30, now: 2 * STUCK.windowMs + STUCK.sideMs, objective, player });
    expect([t.mode, t.tries], 'progress did not clear the count').toEqual(['march', 0]);
  });

  // J1 seed 2 on fd6963a9: a marcher wedged at a step it could not climb sidestepped, walked back to the same step,
  // and that walk reset its count, so it sidestepped all night and never hunted.
  it('does not clear its count for walking back to the wall it sidestepped from', () => {
    let t = marchStep(null, { x: 0, z: 40, now: 0, objective, player });
    t = marchStep(t, { x: 0, z: 15, now: STUCK.windowMs, objective, player });
    t = marchStep(t, { x: 0, z: 15, now: 2 * STUCK.windowMs, objective, player });
    expect([t.mode, t.tries]).toEqual(['side', 1]);
    const back = 2 * STUCK.windowMs + STUCK.sideMs;
    t = marchStep(t, { x: 8, z: 15, now: back, objective, player });
    t = marchStep(t, { x: 0.5, z: 15, now: back + STUCK.windowMs, objective, player });
    expect([t.mode, t.tries], 'the walk back to the wall cleared the count').toEqual(['march', 1]);
    t = marchStep(t, { x: 0.5, z: 15, now: back + 2 * STUCK.windowMs, objective, player });
    expect([t.mode, t.tries]).toEqual(['side', 2]);
    const back2 = back + 2 * STUCK.windowMs + STUCK.sideMs;
    t = marchStep(t, { x: -8, z: 15, now: back2, objective, player });
    t = marchStep(t, { x: -0.5, z: 15, now: back2 + STUCK.windowMs, objective, player });
    t = marchStep(t, { x: -0.5, z: 15, now: back2 + 2 * STUCK.windowMs, objective, player });
    expect(t.mode, 'a marcher wedged at one wall never hunted').toBe('hunt');
  });

  it('starts a new approach when its objective moves', () => {
    let t = marchStep(null, { x: 0, z: 10, now: 0, objective, player });
    t = marchStep(t, { x: 0, z: 10, now: STUCK.windowMs, objective, player });
    expect(t.tries).toBe(1);
    const far = { x: 0, z: 60 };
    t = marchStep(t, { x: 0, z: 10, now: STUCK.windowMs + STUCK.sideMs, objective: far, player });
    t = marchStep(t, { x: 0, z: 30, now: 2 * STUCK.windowMs + STUCK.sideMs, objective: far, player });
    expect([t.mode, t.tries], 'a gain toward the new objective did not clear the count').toEqual(['march', 0]);
  });
});

describe('the night-1 captain', () => {
  it('falls to a level-2 beast\'s swings, uncritted, with 4 s or more of a 14 s roar to spare, in every form', () => {
    const s = useGameStore.getState();
    useGameStore.setState({ level: 2 });
    const stats = useGameStore.getState().getEffectiveAttributes();
    const weapon = useGameStore.getState().equipment.weapon;
    vi.spyOn(Math, 'random').mockReturnValue(0.999); // no crit: the worst case
    const { damage, isCrit } = solveMeleeDamage(stats, getWeaponBaseDamage(weapon));
    useGameStore.setState({ level: s.level });
    expect(isCrit, 'SETUP: the swing critted').toBe(false);
    const captainHp = MOB_TYPES.emberhusk.health * CAPTAIN_SCALE.firstNight;
    const rows = Object.keys(BEAST_FORMS).map((element) => {
      const { dealt } = resolveFormMelee(damage, element, 1);
      const cadenceMs = SWING_COOLDOWN_MS * formMeleeCooldownMult(element);
      return { element, dealt, cadenceMs, killMs: (Math.ceil(captainHp / dealt) - 1) * cadenceMs };
    });
    expect(rows.length).toBe(4);
    expect(rows.filter((r) => r.killMs > 14000 - 4000), `the night-1 captain (${captainHp} HP) outlasts the roar's spare: ${JSON.stringify(rows)}`)
      .toEqual([]);
  });
});
