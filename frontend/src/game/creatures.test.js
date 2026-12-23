import { describe, it, expect, beforeAll } from 'vitest';
import {
  CREATURES, CREATURE_IDS, CREATURE_MOB_TYPES, BIOME_ELEMENT, isCreature, pickCreature,
  evolutionAfter, elementForBiome, creatureForSpawn, CREATURE_DAY_SHARE, LEGEND_NIGHT_CHANCE, registerCreatureTypes,
} from './creatures.js';
import { MOB_TYPES, provokeCreature } from './mobTypes.js';

const ELEMENTS = ['fire', 'ice', 'lightning', 'arcane'];

describe('the wave-one roster', () => {
  it('holds 28 creatures: six in two lines of three, and one legendary, for each element', () => {
    expect(CREATURE_IDS).toHaveLength(28);
    for (const el of ELEMENTS) {
      const mine = CREATURE_IDS.map((id) => CREATURES[id]).filter((c) => c.element === el);
      expect(mine.filter((c) => c.legend), el).toHaveLength(1);
      const lines = new Set(mine.filter((c) => !c.legend).map((c) => c.line));
      expect(lines.size, el).toBe(2);
      for (const line of lines) expect(mine.filter((c) => c.line === line).map((c) => c.stage), line).toEqual([1, 2, 3]);
    }
  });

  it('has one starter in each element', () => {
    for (const el of ELEMENTS) expect(CREATURE_IDS.filter((id) => CREATURES[id].element === el && CREATURES[id].starter), el).toHaveLength(1);
  });

  it('names every creature once, and never as a mob already in the game', () => {
    const names = CREATURE_IDS.map((id) => CREATURES[id].name);
    expect(new Set(names).size).toBe(names.length);
    const others = Object.keys(MOB_TYPES).filter((k) => !isCreature(k)).map((k) => MOB_TYPES[k].displayName);
    for (const n of names) expect(others).not.toContain(n);
  });

  it('grows as a line evolves, and a legendary stands over them all', () => {
    const long = (id) => Math.max(...CREATURES[id].bodySize);
    for (const id of CREATURE_IDS) if (CREATURES[id].evolvesTo) expect(long(CREATURES[id].evolvesTo), id).toBeGreaterThan(long(id) * 1.2);
    const biggest = Math.max(...CREATURE_IDS.filter((id) => !CREATURES[id].legend).map(long));
    for (const id of CREATURE_IDS.filter((x) => CREATURES[x].legend)) expect(long(id), id).toBeGreaterThan(biggest);
  });

  it('grows tougher as a line evolves', () => {
    for (const id of CREATURE_IDS) {
      const c = CREATURES[id];
      if (c.evolvesTo) expect(CREATURES[c.evolvesTo].health, id).toBeGreaterThan(c.health);
    }
  });
});

describe('creatures as mobs', () => {
  it('registers every creature in MOB_TYPES when the chunk installs, calm and out of the generic spawn pick', () => {
    expect(CREATURE_IDS.filter((id) => id in MOB_TYPES), 'a creature is in MOB_TYPES before the chunk installs').toEqual([]);
    registerCreatureTypes();
    for (const id of CREATURE_IDS) {
      expect(MOB_TYPES[id], id).toEqual(CREATURE_MOB_TYPES[id]);
      expect(MOB_TYPES[id].passive, id).toBe(true);
      expect(MOB_TYPES[id].weight, id).toBe(0);
      expect(MOB_TYPES[id].creature, id).toBe(true);
    }
  });

  it('leaves the mobs that were there untouched', () => {
    expect(isCreature('pig')).toBe(false);
    expect(MOB_TYPES.pig.creature).toBeUndefined();
  });
});

describe('where creatures turn up', () => {
  it('gives every land biome an element, and water none', () => {
    for (const b of ['desert', 'mesa', 'savanna', 'snow', 'taiga', 'plains', 'meadow', 'forest', 'jungle', 'swamp']) {
      expect(ELEMENTS, b).toContain(BIOME_ELEMENT[b]);
    }
    expect(elementForBiome('ocean')).toBeNull();
  });

  it('picks only its element\'s creatures, the legendary only by night', () => {
    for (const el of ELEMENTS) {
      for (let r = 0; r < 1; r += 0.05) {
        const day = CREATURES[pickCreature(el, r)];
        expect(day.element).toBe(el);
        expect(day.legend).toBe(false);
        expect(CREATURES[pickCreature(el, r, { night: true })].legend).toBe(true);
      }
    }
    expect(pickCreature(null, 0.5)).toBeNull();
  });

  it('turns up first stages far more often than final stages', () => {
    const counts = { 1: 0, 2: 0, 3: 0 };
    for (let i = 0; i < 1000; i++) counts[CREATURES[pickCreature('fire', (i + 0.5) / 1000)].stage]++;
    expect(counts[1]).toBeGreaterThan(counts[2]);
    expect(counts[2]).toBeGreaterThan(counts[3]);
    expect(counts[3]).toBeGreaterThan(0);
  });
});

describe('evolution', () => {
  it('evolves a first stage at 10 wins and a second at 25, and never a final stage or a legendary', () => {
    expect(evolutionAfter('scorchnewt', 9)).toBeNull();
    expect(evolutionAfter('scorchnewt', 10)).toBe('slagrunner');
    expect(evolutionAfter('slagrunner', 24)).toBeNull();
    expect(evolutionAfter('slagrunner', 25)).toBe('calderox');
    expect(evolutionAfter('calderox', 999)).toBeNull();
    expect(evolutionAfter('orrery', 999)).toBeNull();
    expect(evolutionAfter('pig', 999)).toBeNull();
  });

  it('evolves within its own line', () => {
    for (const id of CREATURE_IDS) {
      const c = CREATURES[id];
      if (c.evolvesTo) {
        expect(CREATURES[c.evolvesTo].line, id).toBe(c.line);
        expect(CREATURES[c.evolvesTo].stage, id).toBe(c.stage + 1);
      }
    }
  });
});

describe('a spawn in the wild', () => {
  it('is a creature of its lands for the day share of rolls, and the ordinary pick otherwise', () => {
    expect(CREATURES[creatureForSpawn({ biome: 'snow', isDay: true, rolls: [0, 0.5] })].element).toBe('ice');
    expect(creatureForSpawn({ biome: 'snow', isDay: true, rolls: [CREATURE_DAY_SHARE, 0.5] })).toBeNull();
    expect(creatureForSpawn({ biome: 'ocean', isDay: true, rolls: [0, 0.5] })).toBeNull();
  });

  it('is the lands\' legendary by night, rarely, and never while it already walks', () => {
    expect(creatureForSpawn({ biome: 'desert', isDay: false, rolls: [0, 0.5] })).toBe('ashwhale');
    expect(creatureForSpawn({ biome: 'desert', isDay: false, rolls: [LEGEND_NIGHT_CHANCE, 0.5] })).toBeNull();
    expect(creatureForSpawn({ biome: 'desert', isDay: false, rolls: [0, 0.5], liveTypes: new Set(['ashwhale']) })).toBeNull();
  });
});

describe('rousing a creature', () => {
  beforeAll(registerCreatureTypes);

  it('turns a calm creature struck into a fighting foe, once', () => {
    const e = { type: 'coilet', passive: true, isAggro: false };
    expect(provokeCreature(e)).toBe(true);
    expect([e.passive, e.isAggro]).toEqual([false, true]);
    expect(provokeCreature(e)).toBe(false);
  });

  it('leaves the Boar, a squad creature and nothing at all alone', () => {
    const boar = { type: 'pig', passive: true };
    expect(provokeCreature(boar)).toBe(false);
    expect(boar.passive).toBe(true);
    const ally = { type: 'coilet', passive: true, isAlly: true };
    expect(provokeCreature(ally)).toBe(false);
    expect(ally.passive).toBe(true);
    expect(provokeCreature(null)).toBe(false);
  });
});
