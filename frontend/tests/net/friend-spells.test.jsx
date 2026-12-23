// @vitest-environment jsdom
// A friend's spell as this page shows it (net/ui/FriendSpells.tsx): it flies from their hand and bursts on what stands in its way.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import * as THREE from 'three';

let frame = null;
const drawn = { bolts: 0 };
vi.mock('@react-three/fiber', async (orig) => ({ ...(await orig()), useFrame: (cb) => { frame = cb; } }));
vi.mock('../../src/render/spellVfx.jsx', () => ({
  EnhancedSpellProjectile: () => { drawn.bolts += 1; return null; }, SpellImpactPop: () => null, CastTelegraph: () => null, ImpactPools: () => null,
  spawnImpact() {}, advanceImpactPools() {},
}));

const { FriendSpellsView } = await import('../../src/net/ui/FriendSpells.tsx');
const { useGameStore } = await import('../../src/store/useGameStore.jsx');
const { GameMethods } = await import('../../src/GameMethods.js');
const { nearestDamageable } = await import('../../src/combat/targeting.js');
const { G, builtLand } = await import('../_support/builtLand.js');

const HAND = [0.5, G + 1.6, 0.5];
let sounds = [], hurts = 0, mobs = [];

beforeEach(() => {
  sounds = []; hurts = 0; mobs = []; drawn.bolts = 0;
  const ground = builtLand();
  GameMethods.checkMobCollision = (pos, range) => nearestDamageable(mobs, pos, range, ground.floorAt);
  GameMethods.damageMob = () => { hurts += 1; return null; };
  useGameStore.setState({
    getMobFloor: ground.floorAt, getMobGroundLevel: ground.topAt, bossActive: false, getBossPosition: null, triggerGPUSparks: () => {},
    playSpatialSound: (name, at) => { sounds.push([name, at]); },
  });
});
afterEach(() => { cleanup(); delete GameMethods.checkMobCollision; delete GameMethods.damageMob; useGameStore.setState(useGameStore.getInitialState(), true); });

/** Their spell along -z on this page, ten frames a second: where it burst, or null while it flies. */
function thrown(type, { seconds = 2, metWall = null } = {}) {
  render(<FriendSpellsView metWall={metWall} />);
  act(() => { useGameStore.getState().friendSpell(type, HAND, [0, 0, -1]); });
  for (let i = 0; i < seconds * 10; i++) act(() => { frame({}, 0.1); });
  return sounds.find(([name]) => name === 'magicHit')?.[1] ?? null;
}

describe('a friend\'s spell', () => {
  it('flies from their hand, bursts on the monster in its way and harms nothing', () => {
    mobs.push({ id: 1, type: 'zombie', health: 50, maxHealth: 50, position: new THREE.Vector3(0.5, G + 0.5, -11.5) });
    const at = thrown('fireball');
    expect(sounds.map(([name]) => name)).toEqual(['magicCast', 'magicHit', 'magicExplosion']);
    expect(at[2], 'it burst where the monster is').toBeGreaterThan(-12.5);
    expect(at[2]).toBeLessThan(-8);
    expect(hurts, 'it hurt it here too').toBe(0);
    expect(drawn.bolts, 'it was never drawn').toBeGreaterThan(0);
  });

  it('stops at a building the land knows nothing of, before who stands behind it', () => {
    mobs.push({ id: 1, type: 'zombie', health: 50, maxHealth: 50, position: new THREE.Vector3(0.5, G + 0.5, -9.5) });
    const at = thrown('iceball', { metWall: (a, b) => (a.z > -4 && b.z <= -4 ? a.z + 4 : null) });
    expect(at[2]).toBeCloseTo(-4, 5);
  });

  it('bursts at the end of its flight in the open, and on the dragon', () => {
    expect(thrown('arcane'), 'it burst on nothing').toBeNull();
    for (let i = 0; i < 12; i++) act(() => { frame({}, 0.1); });
    expect(sounds.some(([name]) => name === 'magicHit')).toBe(true);
    cleanup();
    sounds = [];
    useGameStore.setState({ bossActive: true, getBossPosition: () => [0.5, G + 3, -30] });
    expect(thrown('arcane')[2]).toBeGreaterThan(-26);
  });

  it('a name that is no spell, or no way to fly, is nothing', () => {
    render(<FriendSpellsView />);
    act(() => { for (const [type, way] of [['constructor', [0, 0, -1]], ['fireball', [0, 0, 0]]]) useGameStore.getState().friendSpell(type, HAND, way); });
    expect(sounds).toEqual([]);
  });
});
