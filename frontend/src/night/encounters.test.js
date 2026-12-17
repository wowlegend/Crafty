import { describe, it, expect } from 'vitest';
import {
  ENCOUNTERS, ELITE_ALIVE_CAP, pickEncounter, eligibleRows, memberShare, scaledStats,
} from './encounters.js';
import { MOB_TYPES } from '../game/mobTypes.js';
import { siegeParams } from '../game/dayNight.js';

// A seeded stream, so a sampled share is the same on every run.
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hostile = (type) => !MOB_TYPES[type].passive;

/** The hostile share of members spawned by `draws` picks. */
function sampledShare(args, draws = 40000, seed = 7) {
  const rng = seeded(seed);
  let h = 0;
  let all = 0;
  for (let i = 0; i < draws; i++) {
    for (const m of pickEncounter({ ...args, rng }).members) {
      all += 1;
      if (hostile(m.type)) h += 1;
    }
  }
  return h / all;
}

/** Today's ambient pick (SpawnerSystem): with the night's hostileChance a hostile type, else any type, by weight. */
function todaysShare(night) {
  const w = (t) => MOB_TYPES[t].weight ?? 1;
  const types = Object.keys(MOB_TYPES);
  const hw = types.filter(hostile).reduce((s, t) => s + w(t), 0);
  const all = types.reduce((s, t) => s + w(t), 0);
  const h = night > 0 ? siegeParams(night, 0).hostileChance : 0;
  return h + (1 - h) * (hw / all);
}

describe('the encounter table (W3-A N1, encounters-siege plan Move A)', () => {
  it('names only types the registry has, and an ambient group never passes 3 members', () => {
    for (const row of ENCOUNTERS) {
      for (const m of row.members) expect(MOB_TYPES[m.type], `${row.id}: ${m.type}`).toBeDefined();
      if (row.contexts.some((c) => c === 'day' || c === 'night')) {
        expect(row.members.reduce((s, m) => s + m.count[1], 0), row.id).toBeLessThanOrEqual(3);
      }
    }
    // the Settler row adds a body that is never a way to power up
    expect(MOB_TYPES.villager.bank).toBe(0);
  });

  it('keeps a tier-0 day hostile share in [0.55, 0.75], and the pick agrees with the table', () => {
    const share = memberShare({ context: 'day', zoneTier: 0 });
    expect(share).toBeGreaterThanOrEqual(0.55);
    expect(share).toBeLessThanOrEqual(0.75);
    expect(Math.abs(sampledShare({ context: 'day', zoneTier: 0 }) - share)).toBeLessThan(0.01);
  });

  it('puts no brute, no hound pack and no elite at tier 0 by day', () => {
    const types = eligibleRows({ context: 'day', zoneTier: 0 }).flatMap((r) => r.members.map((m) => m.type));
    expect(types).not.toContain('moss_brute');
    expect(types).not.toContain('duskhound');
    const rng = seeded(3);
    for (let i = 0; i < 5000; i++) {
      for (const m of pickEncounter({ context: 'day', zoneTier: 0, rng }).members) expect(m.elite).toBeFalsy();
    }
  });

  it('holds nights 1-3 within 0.005 of today\'s hostile share under the same siegeParams bias', () => {
    for (const night of [1, 2, 3]) {
      const hostileBias = siegeParams(night, 0).hostileChance;
      const share = memberShare({ context: 'night', zoneTier: 0, hostileBias });
      expect(Math.abs(share - todaysShare(night)), `night ${night}`).toBeLessThanOrEqual(0.005);
      expect(Math.abs(sampledShare({ context: 'night', zoneTier: 0, hostileBias }) - share)).toBeLessThan(0.01);
    }
  });

  it('runs a night pack of 2 at tier 0 and of 3 beyond it', () => {
    const pack = (tier) => eligibleRows({ context: 'night', zoneTier: tier }).find((r) => r.members[0].type === 'duskhound'
      && r.members.length === 1);
    expect(pack(0).members[0].count).toEqual([2, 2]);
    expect(pack(1).members[0].count).toEqual([3, 3]);
  });

  it('rolls an ember elite from tier 2 on the first hostile member, and never past the live cap', () => {
    const rng = seeded(11);
    let groups = 0;
    let elites = 0;
    for (let i = 0; i < 20000; i++) {
      const { members } = pickEncounter({ context: 'night', zoneTier: 2, rng, hostileBias: 1 });
      groups += 1;
      const at = members.findIndex((m) => m.elite);
      if (at >= 0) {
        elites += 1;
        expect(members[at].elite).toBe('ember');
        expect(at).toBe(members.findIndex((m) => hostile(m.type)));
        expect(members.filter((m) => m.elite)).toHaveLength(1);
      }
    }
    expect(Math.abs(elites / groups - 0.15)).toBeLessThan(0.01);
    const capped = seeded(11);
    for (let i = 0; i < 2000; i++) {
      for (const m of pickEncounter({ context: 'night', zoneTier: 4, rng: capped, elitesAlive: ELITE_ALIVE_CAP }).members) {
        expect(m.elite).toBeFalsy();
      }
    }
    for (let i = 0; i < 2000; i++) {
      for (const m of pickEncounter({ context: 'night', zoneTier: 1, rng: capped }).members) expect(m.elite).toBeFalsy();
    }
  });

  it('gives the dungeon warden its ember affix, unless the cap is full', () => {
    const rng = seeded(5);
    const warden = pickEncounter({ context: 'dungeon', zoneTier: 3, rng });
    expect(warden.id).toBe('dungeon_warden');
    expect(warden.members[0]).toEqual({ type: 'moss_brute', elite: 'ember' });
    const full = pickEncounter({ context: 'dungeon', zoneTier: 3, rng, elitesAlive: ELITE_ALIVE_CAP });
    expect(full.members[0].elite).toBeFalsy();
  });

  it('keeps a passive-only pick to rows with no hostile member, and has none in a dungeon', () => {
    const rng = seeded(9);
    for (let i = 0; i < 2000; i++) {
      for (const m of pickEncounter({ context: 'day', zoneTier: 3, rng, passiveOnly: true }).members) {
        expect(hostile(m.type)).toBe(false);
      }
    }
    expect(pickEncounter({ context: 'dungeon', zoneTier: 0, rng, passiveOnly: true })).toBeNull();
  });

  it('names only the contexts something draws: day and night ambient and the dungeon guard', () => {
    // A row in a context no drawer asks for is a knob that turns nothing (the siege and the shrine pace their own waves).
    expect([...new Set(ENCOUNTERS.flatMap((r) => r.contexts))].sort()).toEqual(['day', 'dungeon', 'night']);
  });

  it('scales HP and damage with the zone tier (rounded), leaves tier 0 alone, and leaves XP to the elite', () => {
    const z = MOB_TYPES.zombie;
    expect(scaledStats('zombie', 0)).toEqual({ health: z.health, damage: z.damage, xp: z.xp });
    const r = Math.round;
    expect(scaledStats('zombie', 4)).toEqual({ health: r(z.health * 1.6), damage: r(z.damage * 1.4), xp: z.xp });
    expect(scaledStats('zombie', 9)).toEqual(scaledStats('zombie', 4));
    expect(scaledStats('zombie', -1)).toEqual(scaledStats('zombie', 0));
    expect(scaledStats('zombie', 2, 'ember')).toEqual({ health: r(z.health * 1.3 * 1.6), damage: r(z.damage * 1.2 * 1.15), xp: z.xp * 2 });
    expect(scaledStats('zombie', 0, 'captain')).toEqual({ health: r(z.health * 2.4), damage: r(z.damage * 1.25), xp: z.xp * 3 });
  });

  it('no row draws a type nearer home than its tier floor (MOB_TYPES minTier, which the refill keeps before the table is in)', () => {
    for (const r of ENCOUNTERS) {
      for (const m of r.members) {
        expect(MOB_TYPES[m.type].minTier ?? 0, `${r.id} draws ${m.type} at tier ${r.tiers[0]}`).toBeLessThanOrEqual(r.tiers[0]);
      }
    }
    expect(MOB_TYPES.moss_brute.minTier).toBe(Math.min(...ENCOUNTERS.filter((r) => r.members.some((m) => m.type === 'moss_brute')
      && !r.contexts.includes('dungeon')).map((r) => r.tiers[0])));
  });
});
