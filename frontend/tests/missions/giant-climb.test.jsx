// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';

/**
 * THE GIANT, CLIMBED WHILE IT WALKS by a stepped player (tests/_support/giantPlayer.jsx) with keys and gaze only: what it
 * carries stays where it stood, and every way up is a way up, on a 60 Hz and a 120 Hz screen.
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
const { addCarrier } = await import('../../src/game/movingGround.ts');
const { addHolds } = await import('../../src/travel/climb.ts');
const { shellMesh, vineHolds } = await import('../../src/missions/giant/shell.ts');
const { STAND, VINES, shellPoint, shellTop } = await import('../../src/missions/giant/plan.ts');
const { travelPose } = await import('../../src/travel/travel.ts');
const { playerFight } = await import('../../src/fight/playerFight.ts');
const { dirFromBody } = await import('../../src/game/movingGround.ts');

const p = makeGiantPlayer(h);
let giant, pose;
const quat = (yaw, pitch, roll) => {
  const [cy, sy, cx, sx, cz, sz] = [Math.cos(yaw / 2), Math.sin(yaw / 2), Math.cos(pitch / 2), Math.sin(pitch / 2), Math.cos(roll / 2), Math.sin(roll / 2)];
  return { x: cy * sx * cz + sy * cx * sz, y: sy * cx * cz - cy * sx * sz, z: cy * cx * sz - sy * sx * cz, w: cy * cx * cz + sy * sx * sz };
};
const still = { x: 0, z: 0, yaw: 0, lift: STAND.up, walk: 0, turn: 0, sway: 0 };
let t = 0;
const move = (dt) => {
  t += dt;
  pose.yaw += pose.turn * dt;
  pose.x += Math.sin(pose.yaw) * pose.walk * dt; pose.z += Math.cos(pose.yaw) * pose.walk * dt;
  const y = GROUND + pose.lift + pose.sway * 0.5 * Math.sin(t * 2.6);
  giant.setTranslation({ x: pose.x, y, z: pose.z }, true);
  giant.setRotation(quat(pose.yaw, pose.sway * 0.06 * Math.sin(t * 1.7), pose.sway * 0.05 * Math.sin(t * 1.3)), true);
};
const settle = (at) => {
  pose = { ...still, ...at };
  giant.setTranslation({ x: pose.x, y: GROUND + pose.lift, z: pose.z }, true);
  giant.setRotation(quat(pose.yaw, 0, 0), true);
  h.world.propagateModifiedBodyPositionsToColliders();
};
const shell = (r, y, a) => () => p.fromBody(giant, shellPoint(r, y, a));

beforeAll(async () => {
  await p.begin({ x: 0, y: GROUND, z: 60 });
  giant = h.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, GROUND + STAND.up, 0));
  const m = shellMesh();
  h.world.createCollider(RAPIER.ColliderDesc.trimesh(m.vertices, m.indices), giant);
  addCarrier(giant, move);
  addHolds(vineHolds(giant));
  settle({});
}, 60000);
afterAll(p.end);
beforeEach(() => { p.rate(60); p.keys(); });

const MARCH = { walk: 3, turn: 0.42, sway: 1 };
describe.each([60, 120])('on a %i Hz screen', (hz) => {
  beforeEach(() => p.rate(hz));

  it('a player standing on it goes where it goes, and stands where they stood', () => {
    settle({});
    const at = shell(18, 0, 1.2)();
    p.place({ x: at.x, y: GROUND + STAND.up + 8.4, z: at.z });
    p.seconds(0.6);
    const was = p.on(giant), from = p.feet();
    Object.assign(pose, MARCH);
    let worst = 0;
    for (let i = 0; i < 40; i++) { p.seconds(0.25); const n = p.on(giant); worst = Math.max(worst, Math.hypot(n.x - was.x, n.y - was.y, n.z - was.z)); }
    const to = p.feet();
    expect(Math.hypot(to.x - from.x, to.z - from.z)).toBeGreaterThan(5);
    expect(worst, 'metres in ten seconds').toBeLessThan(0.5);
  });

  it('a jump lands where it left', () => {
    const was = p.on(giant);
    p.jump(); p.seconds(0.3);
    expect(p.on(giant).y - was.y).toBeGreaterThan(1.2);
    p.seconds(0.9);
    const n = p.on(giant);
    expect(Math.hypot(n.x - was.x, n.z - was.z)).toBeLessThan(0.4);
  });

  it('from the sand to the crown while it walks, by its vines', () => {
    settle({});
    const legs = [0, 6, 11].map((i) => VINES[i]);
    const a0 = legs[0].a;
    const start = shellPoint(34, 0, a0);
    p.place({ x: start.x, y: GROUND, z: start.z });
    p.seconds(0.3);
    Object.assign(pose, MARCH, { turn: -0.1 });
    const height = () => p.on(giant).y;
    // Whoever is on a vine looks into it, however the giant turns under them, and climbs it rather than hangs.
    let faced = 1, climbed = 0;
    const looks = (v) => {
      if (travelPose.mode !== 'climb') return;
      const n = dirFromBody(giant, { x: Math.sin(v.a), y: 0, z: Math.cos(v.a) });
      climbed += playerFight.doing === 'climb' ? 1 : 0;
      faced = Math.min(faced, (Math.sin(travelPose.heading) * n.x + Math.cos(travelPose.heading) * n.z) / Math.hypot(n.x, n.z));
    };
    const vine = (v, high) => p.go(shell(v.to[0] - 0.6, 0, v.a), { limit: 10, on: giant, until: () => { looks(v); return height() > high; } });
    expect(vine(legs[0], 0.5), `boarded, at ${JSON.stringify(p.on(giant))}`).toBe(true);
    p.seconds(0.5);
    const beach = p.on(giant);
    expect(Math.abs(beach.y - shellTop(beach.x, beach.z))).toBeLessThan(0.5);
    // Round the beach to the first cliff's vine, up it, across the terrace, up the second, and up the step to the crown.
    expect(p.go(shell(23, 0, legs[1].a), { limit: 8, within: 1, on: giant }), JSON.stringify(p.on(giant))).toBe(true);
    expect(vine(legs[1], 7.4), JSON.stringify(p.on(giant))).toBe(true);
    expect(p.go(shell(15, 0, legs[2].a), { limit: 8, within: 1, on: giant }), JSON.stringify(p.on(giant))).toBe(true);
    expect(vine(legs[2], 13.3), JSON.stringify(p.on(giant))).toBe(true);
    expect(p.go(shell(3, 0, legs[2].a), { limit: 8, within: 1, on: giant }), JSON.stringify(p.on(giant))).toBe(true);
    p.seconds(0.5);
    expect(height()).toBeGreaterThan(15.6);
    expect(climbed).toBeGreaterThan(30);
    expect(faced).toBeGreaterThan(0.8);
  });

  it('it sits down with a player on its beach, and they are neither left in the air nor pressed into the sand', () => {
    settle({});
    const at = shell(24.5, 0, 0.3)();
    p.place({ x: at.x, y: GROUND + STAND.up + 1.8, z: at.z });
    p.seconds(0.5);
    act(() => { for (let i = 0; i < 0.5 * hz; i++) { pose.lift -= (STAND.up - STAND.sat) / (0.5 * hz); p.step(); } });
    p.seconds(0.3);
    const n = p.on(giant);
    expect(Math.abs(n.y - shellTop(n.x, n.z))).toBeLessThan(0.4);
    expect(p.feet().y).toBeGreaterThan(GROUND);
  });
});
const act = p.act;
