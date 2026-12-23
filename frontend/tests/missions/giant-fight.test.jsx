// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';

/**
 * THE GIANT, FOUGHT by a stepped player (tests/_support/giantPlayer.jsx) with keys, gaze and swings only: from the hill it
 * sleeps as to the treasure in its crown, and lost by whoever stands about.
 */
const h = vi.hoisted(() => ({ frame: null, each: null, camera: null, body: null, world: null, wall: 10 }));
vi.mock('@react-three/fiber', async (orig) => ({
  ...(await orig()),
  useFrame: (cb) => { h.frame = cb; },
  useThree: (sel) => (sel ? sel({ camera: h.camera }) : { camera: h.camera }),
}));
vi.mock('@react-three/rapier', async () => {
  const R = await import('react');
  return {
    RigidBody: R.forwardRef(function RigidBody(_props, ref) { R.useImperativeHandle(ref, () => h.body); return null; }),
    CapsuleCollider: () => null, CuboidCollider: () => null, CylinderCollider: () => null,
    useRapier: () => ({ rapier: RAPIER, world: h.world }),
  };
});
vi.mock('../../src/render/playerRender', () => ({ StableMagicHands: () => null }));
vi.mock('../../src/render/ViewmodelLayer.jsx', () => ({ ViewmodelLayer: ({ children }) => <>{children}</> }));
vi.mock('../../src/render/BeastAvatar', () => ({ BeastAvatar: () => null }));
vi.mock('../../src/world/PhantomBlockSystem', () => ({ PhantomBlockSystem: () => null, phantomWorldPos: { x: 0, y: 0, z: 0 } }));
vi.mock('../../src/world/HurlSystem', () => ({ HurlSystem: () => null }));
vi.mock('../../src/world/SnareTetherSystem.jsx', () => ({ SnareTetherSystem: () => null }));
vi.mock('../../src/world/SquadAISystem.jsx', () => ({ SquadAISystem: () => null }));
vi.mock('../../src/world/ElementZoneSystem.jsx', () => ({ ElementZoneSystem: () => null }));

const { makeGiantPlayer, GROUND } = await import('../_support/giantPlayer.jsx');
const { shellPoint, VINES } = await import('../../src/missions/giant/plan.ts');

const p = makeGiantPlayer(h);
beforeAll(() => p.begin({ x: 0, y: GROUND, z: 72 }), 60000);
afterAll(p.end);
beforeEach(() => { p.rate(60); p.keys(); });
const on = () => { const q = p.where(); return `${p.S().giantFight?.act ?? 'asleep'} at ${JSON.stringify(q)}`; };

describe('the giant', () => {
  it('sleeps as a hill a player can climb to its chest', () => {
    p.giant({});
    p.place({ x: 20, y: GROUND, z: 60 });
    p.seconds(0.4);
    expect(p.climb(() => p.where().r < 4, 40), on()).toBe(true);
    expect(p.run.goal()).toBe('mission.giant.go.open');
  });
  it('wakes under whoever opens it, and throws them off onto the sand', () => {
    expect(p.run.use()).toBe(true);
    p.seconds(5);
    expect(p.S().giantFight.act).toBe('rise');
    expect(p.feet().y).toBeGreaterThan(GROUND + 20);
    p.seconds(3);
    const f = p.feet();
    expect(f.y, on()).toBeLessThan(GROUND + 1);
    expect(Math.hypot(f.x, f.z)).toBeGreaterThan(34);
    expect(p.hurts).toEqual([]);
  });
  it('is beaten by someone who has learned it', () => {
    const log = p.fight({});
    console.log(JSON.stringify(log), JSON.stringify(p.said));
    expect(log.ok, `${on()} ${JSON.stringify(log)}`).toBe(true);
  }, 120000);
});
