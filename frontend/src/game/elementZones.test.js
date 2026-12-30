import { describe, it, expect } from 'vitest';
import { makeZoneRegistry, spawnZone, stepZones, MAX_ZONES, ZONE, applyZoneEffects, BURN_TICK } from './elementZones';

const at = (x, z) => ({ x, y: 50, z });

describe('the ground a dash leaves alight', () => {
  it('a full board gives up the soonest to go out, not the first lit: one renewed since keeps its place', () => {
    const r = makeZoneRegistry();
    for (let i = 0; i < MAX_ZONES; i++) spawnZone(r, at(i * 10, 0), i);
    spawnZone(r, at(1, 0), 9);
    spawnZone(r, at(500, 0), 9.5);
    expect(r.zones.map((z) => z.pos.x)).toEqual([0, 20, 30, 40, 50, 60, 70, 500]);
  });

  it('one lit within two metres of another renews it', () => {
    const r = makeZoneRegistry();
    const first = spawnZone(r, at(0, 0), 10);
    expect(spawnZone(r, at(1.5, 0), 15)).toBe(first);
    expect(r.zones).toHaveLength(1);
    expect(first.expiresAt).toBe(15 + ZONE.ttl);
    expect(spawnZone(r, at(2.5, 0), 15)).not.toBe(first);
  });

  it('goes out at the end of its life', () => {
    const r = makeZoneRegistry();
    spawnZone(r, at(0, 0), 10);
    spawnZone(r, at(20, 0), 12);
    stepZones(r, 10 + ZONE.ttl);
    expect(r.zones.map((z) => z.pos.x)).toEqual([20]);
  });
});

describe('who burns in it', () => {
  const zones = [{ pos: at(0, 0), radius: 2.5 }, { pos: at(2, 0), radius: 2.5 }];
  const burnt = (mobs) => { const hits = []; applyZoneEffects(zones, mobs, (...a) => hits.push(a), () => true); return hits; };

  it('who stands in it, once however many zones overlap there, and nobody dead or beside it', () => {
    expect(burnt([{ id: 1, health: 9, position: at(1, 0) }, { id: 2, health: 9, position: at(50, 0) }, { id: 3, health: 0, position: at(0, 0) }]))
      .toEqual([[1, BURN_TICK, 'fireball', 'player-dot', true]]);
  });

  it('the dragon at its edge; a mob the same way off does not', () => {
    expect(burnt([{ id: 'shadow-dragon', health: 300, bodyRadius: 1.6, position: at(-3.5, 0) }, { id: 9, health: 30, position: at(-3.5, 0) }]).map(([id]) => id)).toEqual(['shadow-dragon']);
  });

  it('up or down its slope, but nobody in the room below or on the ledge above', () => {
    expect(burnt([33, 7, 1.5, 0.5, -1.5, -7].map((up) => ({ id: up, health: 50, position: { x: 1, y: 50 + up, z: 0 } }))).map(([id]) => id)).toEqual([1.5, 0.5, -1.5]);
  });
});
