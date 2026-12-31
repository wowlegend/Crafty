import { describe, it, expect } from 'vitest';
import {
  ENCOUNTERS, ELITE_ALIVE_CAP, pickEncounter, eligibleRows, scaledStats,
} from './encounters.js';
import { FIRST_KINDS, LONE_KINDS } from '../game/spawnWeights.js';
import { PACK } from './firstFight.js';
import { MOB_TYPES } from '../game/mobTypes.js';

// A seeded stream, the same on every run.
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

describe('the encounter table', () => {
  it('names only types the registry has, and an ambient group never passes 3 members', () => {
    for (const row of ENCOUNTERS) {
      for (const m of row.members) expect(MOB_TYPES[m.type], `${row.id}: ${m.type}`).toBeDefined();
      if (row.contexts.some((c) => c === 'day' || c === 'night')) {
        expect(row.members.reduce((s, m) => s + m.count[1], 0), row.id).toBeLessThanOrEqual(3);
      }
    }
  });

  it('sends about two hostile ones for each peaceful one by day, and hardly any peaceful one on a night that leans hard to the hostile', () => {
    const share = (args) => { const rng = seeded(7), all = Array.from({ length: 20000 }, () => pickEncounter({ zoneTier: 0, rng, ...args }).members).flat(); return all.filter((m) => hostile(m.type)).length / all.length; };
    const day = share({ context: 'day' });
    expect(day).toBeGreaterThan(0.55);
    expect(day).toBeLessThan(0.75);
    expect(share({ context: 'night', hostileBias: 0.9 })).toBeGreaterThan(0.93);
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

  it('a mob is what its kind says near home, tougher further out, and an elite on top', () => {
    const { health, damage, xp } = MOB_TYPES.zombie, far = scaledStats('zombie', 4);
    expect(scaledStats('zombie', 0)).toEqual({ health, damage, xp });
    expect(far.health).toBeGreaterThan(health);
    expect(far.damage).toBeGreaterThan(damage);
    expect(far.xp).toBe(xp);
    expect(scaledStats('zombie', 9)).toEqual(far);
    const ember = scaledStats('zombie', 4, 'ember');
    expect([ember.health > far.health, ember.damage > far.damage, ember.xp > far.xp]).toEqual([true, true, true]);
  });

  it('no row draws a type nearer home than its tier floor (MOB_TYPES minTier)', () => {
    for (const r of ENCOUNTERS) {
      for (const m of r.members) {
        expect(MOB_TYPES[m.type].minTier ?? 0, `${r.id} draws ${m.type} at tier ${r.tiers[0]}`).toBeLessThanOrEqual(r.tiers[0]);
      }
    }
  });
});

describe('a new land until its first dawn', () => {
  it('has only the kinds that its first fight brings anyway, and something to hunt', () => {
    for (const context of ['day', 'night']) {
      const rows = eligibleRows({ context, among: FIRST_KINDS });
      expect(new Set(rows.flatMap((r) => r.members.map((m) => m.type)))).toEqual(new Set(context === 'day' ? FIRST_KINDS : ['zombie', 'emberhusk', 'pig']));
      expect(eligibleRows({ context, among: FIRST_KINDS, passiveOnly: true }).length, 'by a light too').toBeGreaterThan(0);
      expect(eligibleRows({ context, among: LONE_KINDS, passiveOnly: true }).length, 'and before their first blow').toBeGreaterThan(0);
      expect(eligibleRows({ context, among: LONE_KINDS }).some((r) => r.id === 'lone_husk')).toBe(true);
    }
    for (const type of PACK) expect(FIRST_KINDS.has(type), type).toBe(true);
  });
});
