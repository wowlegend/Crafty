// @vitest-environment jsdom
// A friend's spell as this page shows it (powers/friends.ts): it flies from their hand as one's own does, bursts on what stands in its way, and
// harms nothing here. And one's own stops at a house and counts in a duel (powers/spells.ts).
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as THREE from 'three';

const { useGameStore } = await import('../../src/store/useGameStore.jsx');
const { GameMethods } = await import('../../src/GameMethods.ts');
const { ecs } = await import('../../src/ecs/world.ts');
const { net } = await import('../../src/net/role.ts');
const { friendCast } = await import('../../src/powers/friends.ts');
const { QUICK, stepFlights } = await import('../../src/powers/spells.ts');
const { eye } = await import('../../src/powers/eye.ts');
const { clearStage, flights, pictures, walls } = await import('../../src/powers/stage.ts');
const { tickWorldClock } = await import('../../src/game/worldClock.ts');
const { G, builtLand } = await import('../_support/builtLand.js');

const HAND = { x: 0.5, y: G + 1.6, z: 0.5 }, AWAY = { x: 0, y: 0, z: -1 };
const hurts = vi.fn(() => ({}));
const husk = (z) => ecs.add({ id: `h${z}`, type: 'zombie', health: 50, maxHealth: 50, isMob: true, position: new THREE.Vector3(0.5, G + 0.5, z) });
/** Everything under way, thirty frames a second, for `s` seconds. */
const run = (s) => { for (let i = 0; i < s * 30; i++) { tickWorldClock(1 / 30); stepFlights(1 / 30); } };
const bursts = () => pictures.filter((p) => p.kind === 'burst');

beforeEach(() => {
  const land = builtLand();
  hurts.mockClear();
  GameMethods.damageMob = hurts;
  useGameStore.setState({ getMobFloor: land.floorAt, getMobGroundLevel: land.topAt, bossActive: false, playSpatialSound: () => {} });
  Object.assign(eye.at, HAND); Object.assign(eye.hand, HAND); eye.dir.set(0, 0, -1);
});
afterEach(() => {
  clearStage(); walls.met = null; net.boltHits = null; net.rivals = null;
  for (const e of [...ecs.entities]) ecs.remove(e);
  delete GameMethods.damageMob;
  useGameStore.setState(useGameStore.getInitialState(), true);
});

describe('a friend\'s spell', () => {
  it.each([['fireball', 1], ['iceball', 0]])('%s flies from their hand, bursts on the monster in its way and harms nothing', (spell, stops) => {
    husk(-11.5);
    friendCast(spell, HAND, AWAY);
    expect(flights).toHaveLength(1);
    run(0.6);
    expect(bursts().some((b) => b.z < -9 && b.z > -13), 'it burst nowhere near the monster').toBe(true);
    expect(flights).toHaveLength(stops ? 0 : 1); // a spear goes on through
    expect(hurts, 'it hurt it here too').not.toHaveBeenCalled();
  });

  it('a bolt of storm ends in the monster at once', () => {
    husk(-9.5);
    friendCast('lightning', HAND, AWAY);
    expect(pictures.find((p) => p.kind === 'bolt').tz).toBeCloseTo(-9.5, 0);
    expect(hurts).not.toHaveBeenCalled();
  });

  it('a name that is no spell, or no way to fly, is nothing', () => {
    friendCast('constructor', HAND, AWAY);
    friendCast('fireball', HAND, { x: 0, y: 0, z: 0 });
    expect(flights.length + pictures.length).toBe(0);
  });
});

describe('one\'s own', () => {
  it('stops at a house the land knows nothing of, before who stands behind it', () => {
    husk(-9.5);
    walls.met = (a, b) => (a.z > -4 && b.z <= -4 ? a.z + 4 : null);
    QUICK.fire();
    run(1);
    expect(bursts()[0].z).toBeGreaterThan(-4.6);
    expect(hurts).not.toHaveBeenCalled();
  });

  it('strikes the friend it is thrown at in a duel once, and a bolt finds them', () => {
    const them = { x: 0.5, y: G + 1, z: -8 };
    net.rivals = () => [them];
    net.boltHits = vi.fn((at, r) => Math.hypot(at.x - them.x, at.y - them.y, at.z - them.z) < r);
    QUICK.frost();
    run(1);
    expect(net.boltHits.mock.results.filter((r) => r.value)).toHaveLength(1);
    net.boltHits.mockClear();
    QUICK.storm();
    expect(net.boltHits).toHaveBeenCalledOnce();
    expect(net.boltHits).toHaveReturnedWith(true);
  });
});
