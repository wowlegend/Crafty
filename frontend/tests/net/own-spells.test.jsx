// @vitest-environment jsdom
// A spell stops at a house, and counts in a duel (powers/spells.ts). What a friend sees of it is in src/powers/withFriends.test.ts.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as THREE from 'three';

const { useGameStore } = await import('../../src/store/useGameStore.jsx');
const { GameMethods } = await import('../../src/GameMethods.ts');
const { ecs } = await import('../../src/ecs/world.ts');
const { net } = await import('../../src/net/role.ts');
const { QUICK, stepFlights } = await import('../../src/powers/spells.ts');
const { eye } = await import('../../src/powers/eye.ts');
const { clearStage, flights, pictures } = await import('../../src/powers/stage.ts');
const { tickWorldClock } = await import('../../src/game/worldClock.ts');
const { G, builtLand } = await import('../_support/builtLand.js');

const HAND = { x: 0.5, y: G + 1.6, z: 0.5 };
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
  clearStage(); delete GameMethods.wallBetween; net.boltHits = null;
  for (const e of [...ecs.entities]) ecs.remove(e);
  delete GameMethods.damageMob;
  useGameStore.setState(useGameStore.getInitialState(), true);
});

describe('one\'s own', () => {
  it('stops at a house the land knows nothing of, before who stands behind it', () => {
    husk(-9.5);
    GameMethods.wallBetween = (a, b) => (a.z > -4 && b.z <= -4 ? a.z + 4 : null);
    QUICK.fire();
    run(1);
    expect(bursts()[0].z).toBeGreaterThan(-4.6);
    expect(hurts).not.toHaveBeenCalled();
  });

  it('strikes the friend it is thrown at in a duel once', () => {
    const them = { x: 0.5, y: G + 1, z: -8 };
    net.boltHits = vi.fn((at, r) => Math.hypot(at.x - them.x, at.y - them.y, at.z - them.z) < r);
    QUICK.frost();
    run(1);
    expect(net.boltHits.mock.results.filter((r) => r.value)).toHaveLength(1);
  });
});
