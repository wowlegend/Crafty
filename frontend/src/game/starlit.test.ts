import { describe, expect, it } from 'vitest';
import type { Mob } from '../ecs/entity.ts';
import { CREATURE_TYPES, isLegend } from './creatureIds.ts';
import { EMPTY_GUIDE, liveGuide, noteInGuide } from './fieldGuide.ts';
import { liveSquad } from './squadRoster.ts';
import { outside, whoStays } from './homeRoster.ts';
import { HEARD_M, ONE_IN, bornStarlit, starlitNear, starlitTurn, turned } from './starlit.ts';

describe('starlit creatures', () => {
  it('are one in thirty, and the first comes sooner to who has bound a few', () => {
    expect(bornStarlit('frostkit', EMPTY_GUIDE, 0.99 / ONE_IN)).toBe(true);
    expect(bornStarlit('frostkit', EMPTY_GUIDE, 1.01 / ONE_IN)).toBe(false);
    const few = noteInGuide(EMPTY_GUIDE, [], ['frostkit', 'coilet', 'runekit']);
    expect(bornStarlit('frostkit', few, 0.1)).toBe(true);
    expect(bornStarlit('frostkit', noteInGuide(few, [], [], ['coilet']), 0.1)).toBe(false);
    for (const type of ['orrery', 'zombie', 'cow']) expect(bornStarlit(type, few, 0)).toBe(false);
  });

  it('turn far enough to be told from their kind, a line of three by the same angle', () => {
    CREATURE_TYPES.forEach((type, i) => {
      if (isLegend(type)) { expect(starlitTurn(type)).toBe(0); return; }
      expect(Math.cos(starlitTurn(type))).toBeLessThan(0.6);
      expect(starlitTurn(type)).toBe(starlitTurn(CREATURE_TYPES[i - (i % 3)]!));
    });
  });

  it('are as light as before, and white stays white', () => {
    turned([1, 1, 1], 2.1).forEach((v) => { expect(v).toBeCloseTo(1, 5); });
    const [r, g, b] = turned([0.6, 0.2, 0.1], starlitTurn('scorchnewt'));
    expect(b).toBeGreaterThan(r);
    expect(0.2126 * r + 0.7152 * g + 0.0722 * b).toBeCloseTo(0.2126 * 0.6 + 0.7152 * 0.2 + 0.0722 * 0.1, 3);
  });

  it('are kept by a save, and nothing else is made one by it', () => {
    expect(liveSquad([{ type: 'coilet', starlit: true, wins: 3 }, { type: 'coilet', starlit: 1 }, { type: 'zombie', starlit: true }])).toEqual([{ type: 'coilet', wins: 3, starlit: true }, { type: 'coilet' }, { type: 'zombie' }]);
    expect(liveGuide({ seen: [], bound: [], starlit: ['coilet', 'nobody'] })).toEqual({ seen: ['coilet'], bound: ['coilet'], starlit: ['coilet'] });
    expect(liveGuide({ seen: ['coilet'], bound: [] }).starlit).toEqual([]); // a save of before
  });

  it('stay at the player\'s side when somebody has to go home, and are out in the village before their like', () => {
    expect(whoStays([{ type: 'coilet', starlit: true }, { type: 'coilet' }])).toBe(1);
    expect(outside([{ type: 'coilet' }, { type: 'coilet', starlit: true }], 1)).toEqual([1]);
  });

  it('are told of once, when they are near', () => {
    const at = (id: number, x: number, starlit = true) => ({ id, health: 5, starlit, position: { x, y: 0, z: 0 } }) as unknown as Mob, told = new Set<number>();
    const mobs = [at(1, 5), at(2, HEARD_M + 1), at(3, 5, false)];
    expect(starlitNear(mobs, 0, 0, told).map((m) => m.id)).toEqual([1]);
    expect(starlitNear(mobs, 0, 0, told)).toEqual([]);
  });
});
