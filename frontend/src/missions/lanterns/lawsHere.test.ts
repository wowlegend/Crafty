import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Vector3 } from 'three';
import type { Mob } from '../../ecs/entity.ts';
import { GameMethods } from '../../GameMethods.ts';
import { clearHazards, hazards } from '../../game/mobHazards.ts';
import { BOLT, BURST, GOLD, TWICE } from './laws.ts';
import { makeLawsHere } from './lawsHere.ts';

let t = 0, id = 1;
const foe = (x: number, more: Partial<Mob> = {}) => ({ id: id++, type: 'zombie', position: new Vector3(x, 1, 0), health: 100, maxHealth: 100, ...more }) as unknown as Mob;
let up: Mob[] = [], store: { maxHealth: number; lastHurtAt: number | null; healPlayer: ReturnType<typeof vi.fn> };
const rises = vi.fn(() => { const e = foe(0); up.push(e); return e.id; });
const make = () => makeLawsHere({ now: () => t, getState: () => store as never, foes: () => up, feet: () => [{ x: 0, y: 0, z: 0 }], ground: (p) => Math.abs(p.x) < 15, rises, sound() {} });
beforeEach(() => { t = 1000; up = []; store = { maxHealth: 200, lastHurtAt: 5, healPlayer: vi.fn() }; rises.mockClear(); clearHazards(); GameMethods.damageMob = vi.fn() as never; });

describe('the laws on an island', () => {
  it('one that falls gets up once more, and not a second time', () => {
    const l = make(), first = foe(3);
    l.fell(['twice'], first); expect(l.owed()).toBe(true);
    t += TWICE.ms + 1; l.tick(['twice'], true);
    expect(rises).toHaveBeenCalledTimes(1); expect(l.owed()).toBe(false);
    l.fell(['twice'], up[0]!); expect(l.owed()).toBe(false);
  });
  it('whoever is thrown over the edge stays gone, and does not blow up in the sky', () => {
    const l = make(); l.fell(['twice', 'burst'], foe(40));
    expect(l.owed()).toBe(false); expect(hazards).toHaveLength(0);
  });
  it('a fire seed is shown on the ground before it takes those who stand there', () => {
    const l = make(), near = foe(1), far = foe(9); up = [near, far];
    l.fell(['burst'], foe(0)); expect(hazards).toHaveLength(1); l.tick(['burst'], true); expect(GameMethods.damageMob).not.toHaveBeenCalled();
    t += BURST.ms + 1; l.tick(['burst'], true);
    expect(vi.mocked(GameMethods.damageMob!).mock.calls.map((c) => c[0])).toEqual([near.id]);
  });
  it('lightning marks where a player stands, and not before a trial has begun', () => {
    const l = make(); l.tick(['storm'], false); t += BOLT.everyMs * 2; l.tick(['storm'], false); expect(hazards).toHaveLength(0);
    l.tick(['storm'], true); t += BOLT.everyMs + 1; l.tick(['storm'], true); expect(hazards).toHaveLength(1);
  });
  it('a wound knocks out no more coins than were won, and none for a wound from before the road', () => {
    const l = make(); expect(l.wounds(['gold'], 50)).toBe(0);
    store.lastHurtAt = 9; expect(l.wounds(['gold'], 50)).toBe(GOLD.wound); expect(l.wounds(['gold'], 50)).toBe(0);
    store.lastHurtAt = 12; expect(l.wounds(['gold'], 1)).toBe(1);
  });
});
