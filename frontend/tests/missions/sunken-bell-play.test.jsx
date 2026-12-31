// @vitest-environment jsdom
import { wardenTag } from '../../src/missions/bell/warden.ts';
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';

/**
 * THE SUNKEN BELL, PLAYED START TO FINISH by a stepped player (tests/_support/missionPlayer.jsx). The doors'
 * colliders are the scene's own, read from the plan.
 *
 * Not here: the mobs' brains (the Warden stands where it was placed) and the drawing.
 */

const h = vi.hoisted(() => ({ frame: null, camera: null, body: null, world: null, wall: 10 }));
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
vi.mock('../../src/world/SquadAISystem.jsx', () => ({ SquadAISystem: () => null }));
vi.mock('../../src/world/ElementZoneSystem.jsx', () => ({ ElementZoneSystem: () => null }));

const { makeMissionPlayer } = await import('../_support/missionPlayer.jsx');
const plan = await import('../../src/missions/bell/plan.js');
const { BELL_SOLIDS } = await import('../../src/missions/bell/hall.ts');
const { MOUTH_SOLIDS, sandAt } = await import('../../src/missions/bell/mouth.ts');
const { WARDEN } = await import('../../src/missions/bell/warden.js');
const { setPlayerPoint } = await import('../../src/game/playerPoint.js');
const { EYE_HEIGHT_M } = await import('../../src/combat/swingOrigin.js');
const { columnSurface } = await import('../../src/world/columnSurface.js');
const { climateNoise } = await import('../../src/world/climate.js');
const { buildSaveData } = await import('../../src/game/saveSchema.js');

const mid = (v) => (v[0] + v[1]) / 2;
const G = plan.GREAT_BELL;
const p = makeMissionPlayer(h, {
  id: 'bell', start: [0.5, 24, 7], middle: [0, 0, -18],
  solids: [...BELL_SOLIDS.map(([half, centre, turn]) => [half, centre, [0, turn, 0]]), ...MOUTH_SOLIDS],
  doorsOf: (r) => [
    ['gate', !r.warden, [1.55, plan.GATE.h[1] / 2, 0.25], [mid(plan.GATE.x), plan.GATE.h[1] / 2, plan.GATE.z]],
    ['grate', !r.done, [1.5, 0.1, 1.5], [mid(plan.GRATE.x), plan.GRATE.h, mid(plan.GRATE.z)]],
    ['bars', true, [2, (plan.BARS.solid[1] - plan.BARS.solid[0]) / 2, 0.1], [mid(plan.BARS.x), mid(plan.BARS.solid), plan.BARS.z]],
    ['bell', true, [G.radius * 0.7, G.height / 2, G.radius * 0.7], [G.at.x, G.at.h + G.height / 2, G.at.z]],
  ],
});
const { at, bodyAt, frames, seconds, walkTo, goTo, swing, heavy, dig, shoot, record, goal, S } = p;
const eyeAt = (...l) => { const e = at(...l); setPlayerPoint({ x: e.x, y: e.y - EYE_HEIGHT_M, z: e.z }); };
const bell = (name) => { const b = plan.BELLS[name].at; return at(b.x, b.h, b.z); };
beforeAll(p.begin, 60000);
afterAll(p.end);

describe('the Sunken Bell, start to finish', () => {
  it('low ground beside the temple is not the temple: nobody walking there has entered it or rises in it', () => {
    for (const [wx, wz] of [[148, -2], [166, 93]]) {
      const y = columnSurface(climateNoise(), wx, wz).groundY + 0.9;
      expect(y, 'lower than the temple is deep').toBeLessThan(p.site().floor + plan.LAND_H - 7);
      setPlayerPoint({ x: wx, y, z: wz });
      p.act(() => p.tick());
      const spot = `on the grass at ${wx}, ${wz}`;
      expect(record().seen, spot).toBe(false);
      expect(goal(), spot).toBe('mission.bell.go.dig');
      expect(p.run().inside({ x: wx, y, z: wz }), spot).toBe(false);
      p.act(() => p.store.setState({ missions: { bell: { seen: true } } }));
      expect(p.methods.mission.riseAt({ x: wx, y, z: wz }), spot).toBe(null);
      p.act(() => p.store.setState({ missions: {} }));
    }
    const hall = at(0.5, 11, -13);
    p.act(() => p.store.setState({ missions: { bell: { seen: true } } }));
    expect(p.methods.mission.riseAt(hall), 'a fall in the hall').toMatchObject({ kind: 'mission' });
    expect(p.run().inside(hall)).toBe(true);
    p.act(() => p.store.setState({ missions: {} }));
    frames(2);
  });

  it('the chest at the shaft is not opened through the rock round it', () => {
    for (const from of [[17.5, 11.6, -17.55], [17.5, 8.5, -20.5]]) {
      eyeAt(...from);
      expect(goal(), `${from}`).toBe('mission.bell.go.dig');
      expect(p.methods.mission.use(), `${from}`).toBe(false);
    }
    eyeAt(16.2, 11.7, -20.5);
    expect(goal()).toBe('mission.open');
    frames(2);
  });

  it('nobody is caught on the tower over it or under it: wherever they come down, on its columns, its arches and its fallen stones or beside them, they walk to the door', () => {
    const from = MOUTH_SOLIDS.flatMap(([[w, t, d], [x, h, z]]) => [[x, h + Math.max(t, 1) + 1.2, z], [x + w + 0.45, h + 0.4, z], [x - w - 0.45, h + 0.4, z], [x, h + 0.4, z + d + 0.45], [x, h + 0.4, z - d - 0.45]]);
    const caught = [], body = new RAPIER.Capsule(0.5, 0.4);
    let tried = 0;
    for (const [x, h0, z] of from) {
      const spot = at(x, Math.max(h0, sandAt(x, z) + 1), z).add({ x: 0, y: 0.9, z: 0 });
      // Nobody comes to stand inside a stone.
      if (h.world.intersectionWithShape(spot, { x: 0, y: 0, z: 0, w: 1 }, body, undefined, undefined, undefined, h.body)) continue;
      tried++;
      p.teleport(spot);
      seconds(1.2);
      // Round by the front, as whoever has come down behind it goes.
      const ok = (z > 2 || walkTo(x < 0.5 ? -5.4 : 6.4, 2.5, { limit: 9, within: 1.2 })) && walkTo(0.5, 5.2, { limit: 9 });
      if (!ok) caught.push(`${[x, h0, z].map((v) => v.toFixed(1))} -> ${JSON.stringify(bodyAt())}`);
    }
    expect(caught).toEqual([]);
    expect(tried).toBeGreaterThan(80);
    goTo(0.5, 7);
  }, 240000);

  it('the stair under the bowl is dug out in under a minute of clicks, and leads to the flooded hall', () => {
    expect(goal()).toBe('mission.bell.go.dig');
    let clicks = 0;
    const digs = (x, y, z) => { for (let k = 0; k < 4; k++) { const n = S().worldBlocks.size; dig(at(x, y, z)); if (S().worldBlocks.size === n) break; clicks++; } };
    goTo(0.5, 4.2);
    for (let z = 2.5; z > -10; z -= 1) {
      const step = 21 - (2.5 - z);
      digs(0.5, step + 0.2, z); digs(-0.5, step + 1.2, z); digs(0.5, step + 1.6, z - 1);
      walkTo(0.5, z + 1.2, { limit: 1.5 });
    }
    // The arch is choked two metres deep; the stair behind it stands open.
    expect(clicks, `${clicks} picks`).toBeLessThan(12);
    expect(clicks).toBeGreaterThan(1);
    goTo(0.5, -13.5, { limit: 10 });
    expect(bodyAt().h).toBeGreaterThan(9.5);
    seconds(0.5);
    expect(record().seen).toBe(true);
    expect(goal()).toBe('mission.bell.go.ring');
  });

  it('a pick leaves the temple as it stood', () => {
    const before = S().worldBlocks.size;
    expect(dig(at(0.5, 9, -12.5))).toBe('attack');
    expect(dig(at(-4, 11, -9))).toBe('attack');
    p.pickAt(at(-4, 11, -9));
    expect(S().worldBlocks.size).toBe(before);
  });

  it('the hall is deep water, and the first bell takes it down to the ledge', () => {
    goTo(0.5, -13.5);
    goTo(-5, -20);
    seconds(1);
    expect(bodyAt().h, 'floats').toBeGreaterThan(8.4);
    goTo(2.5, -13.6, { limit: 10, y: 10 });
    swing(bell('mid'));
    expect(record().tide).toBe(1);
    seconds(3);
  });

  it('swims to the west ledge and wakes the low bell through the bars', () => {
    goTo(-4, -20);
    goTo(-7.6, -20.5, { limit: 10, y: 5 });
    goTo(-15, -21, { y: 5 });
    expect(goal()).toBe('mission.bell.go.bars');
    // The bars hold a body.
    walkTo(-15, -28, { limit: 3 });
    expect(bodyAt().z).toBeGreaterThan(-25.9);
    goTo(-15, -21, { y: 5 });
    // Aimed at the bell from a hand no higher than the sill, which is where it leaves a hero seen from behind.
    const hand = at(-16, 5.85, -21.4), to = bell('low'), d = Math.hypot(to.x - hand.x, to.y - hand.y, to.z - hand.z);
    const dir = { x: (to.x - hand.x) / d, y: (to.y - hand.y) / d, z: (to.z - hand.z) / d };
    p.act(() => p.methods.mission.cast('fire', hand, { x: -dir.x, y: dir.y, z: -dir.z }));
    seconds(1);
    expect(record().low).toBe(false);
    p.act(() => p.methods.mission.cast('fire', hand, dir));
    seconds(1);
    expect(record()).toMatchObject({ tide: 0, low: true });
    seconds(4);
    expect(goal()).toBe('mission.bell.go.plug');
  });

  it('the floor is dry and guarded, and the way back up is a walk', () => {
    goTo(-8, -20.5, { y: 5 });
    goTo(-4.5, -27.5, { y: 5, limit: 6 });
    goTo(4.5, -27.2, { y: 0, limit: 8 });
    seconds(0.5);
    expect(p.mobs().length).toBeGreaterThan(0);
    // Up again, by the stairs alone: floor, ledge, gallery.
    goTo(3.2, -27.2, { y: 0 });
    goTo(-4.5, -27.2, { y: 5, limit: 8 });
    goTo(-7.8, -20, { y: 5, limit: 8 });
    goTo(-7.8, -17, { y: 5, limit: 8 });
    goTo(-1.5, -16.5, { y: 10, limit: 8 });
    goTo(0.5, -13.5, { y: 10 });
  });

  it('a swing that wakes the high bell floods the floor again, and the steps lead back to a dry one', () => {
    goTo(-7.5, -20.5, { y: 5 });
    swing(at(-7.8, 6, -23));
    expect(record()).toMatchObject({ tide: 2, low: true });
    expect(goal()).toBe('mission.bell.go.ring');
    seconds(5);
    goTo(2.5, -13.6, { limit: 10, y: 10 });
    swing(bell('mid'));
    expect(goal()).toBe('mission.bell.go.bars');
    seconds(3);
    goTo(-4, -20);
    goTo(-7.6, -20.5, { limit: 10, y: 5 });
    goTo(-15, -21, { y: 5 });
    shoot(bell('low'));
    seconds(5);
    expect(goal()).toBe('mission.bell.go.plug');
    goTo(-8, -20.5, { y: 5 });
  });

  it('digs the east sand, shoots the high bell from the shaft, and rides the water up to the Toll', () => {
    goTo(4, -19);
    goTo(7.5, -20.5, { y: 0 });
    for (let k = 0; k < 8; k++) dig(at(10.5 + (k % 2), 0.4 + (k % 3), -20.5));
    goTo(13.5, -20.5, { y: 0 });
    expect(goal()).toBe('mission.bell.go.rise');
    shoot(bell('high'));
    expect(record().tide).toBe(2);
    expect(p.mobs().length, 'the water takes the guard').toBe(0);
    seconds(5);
    expect(bodyAt().h).toBeGreaterThan(8.4);
    goTo(16.2, -20.5, { y: 10, limit: 6 });
    expect(p.methods.mission.use()).toBe(true);
    expect(record().power).toBe(true);
    expect(goal()).toBe('mission.bell.go.toll');
  });

  it('the Toll breaks the crusted wall, and beside the great bell it calls the water out', () => {
    goTo(13.6, -20.5, { limit: 3 });
    heavy(at(10.5, 11.5, -20.5));
    seconds(0.5);
    p.mountMeshes();
    goTo(8, -20.5, { y: 10, limit: 8 });
    goTo(7.5, -17, { y: 10, limit: 8 });
    goTo(4, -14, { y: 10, limit: 8 });
    goTo(0.5, -13.5, { y: 10 });
    goTo(0.5, -16.2, { y: 10, within: 0.9 });
    heavy(at(0.5, 10.5, -20.5));
    expect(record()).toMatchObject({ tolled: true, tide: 0 });
    seconds(5);
    expect(goal()).toBe('mission.bell.go.warden');
    const warden = p.mobs().find((e) => e.warden);
    expect(warden, 'the Warden is up').toBeTruthy();
    expect(warden.crusted).toBe(true);
    // Up the stair after somebody who fled, it is back in the silt a moment later, as hurt as it was.
    const up = at(0.5, 16.5, -3);
    warden.position.set(up.x, up.y, up.z);
    warden.health -= 7;
    const left = warden.health;
    seconds(2.5);
    const hall = p.run().local(warden.position.x, warden.position.y, warden.position.z);
    expect([Math.hypot(hall.x, hall.z - plan.HALL_Z) < 9, hall.h < 1, warden.health, p.mobs().filter((e) => e.warden).length]).toEqual([true, true, left, 1]);
    seconds(1.5); // and out of it again, before it is fought
  });

  it('the Warden gives way only while its crust is off, and its wave is one a jump clears', () => {
    const warden = p.mobs().find((e) => e.warden);
    goTo(-1, -21.5, { limit: 14 });
    expect(p.methods.damageMob(warden.id, 50)).toBe(null);
    // Its wave: standing takes it, a jump does not.
    warden.stampAt = p.worldNow();
    seconds(0.3 + WARDEN.stampWarnMs / 1000 + 1.5);
    expect(p.hurts.length).toBe(1);
    warden.stampAt = p.worldNow();
    let jumped = false;
    const from = p.worldNow();
    p.act(() => {
      for (let i = 0; i < 240; i++) {
        const w = p.run().wave();
        const b = h.body.translation();
        if (w && w.t > from && !jumped && w.r > Math.hypot(b.x - w.x, b.z - w.z) - 2) { jumped = true; p.jump(); }
        p.step();
      }
    });
    expect(jumped).toBe(true);
    expect(p.hurts.length).toBe(1);
    const it = warden.position;
    goTo(-2.5, -20.5); // within a swing of it
    const told = [];
    p.store.setState({ addNotification: (key) => { told.push(key); } });
    const slips = () => told.filter((key) => key === 'mission.bell.said.crust').length;
    // The game's own damage path meets the crust with a clang (systems/CombatSystem.tsx).
    const { damageMob } = p.methods;
    p.methods.checkMobsInMeleeCone = (from) => (warden.health > 0 && from.distanceTo(it) < 4 ? [warden] : []);
    p.methods.damageMob = (id, damage) => { if (warden.crusted && id === warden.id) { p.methods.mission.clang(warden, 'player'); return null; } return damageMob(id, damage); };
    swing(it);
    const scolded = slips(), full = warden.health;
    expect(scolded, 'SETUP: an ordinary blow slides off').toBeGreaterThan(0);
    heavy(it);
    expect(warden.crusted).toBe(false);
    expect(slips() - scolded, 'the press swings a light blow first; the Toll itself is not scolded').toBeLessThanOrEqual(1);
    expect(warden.health, 'the blow that rang the Toll also lands').toBeLessThan(full);
    p.methods.damageMob = damageMob;
    p.methods.checkMobsInMeleeCone = () => [];
    p.methods.damageMob(warden.id, 100);
    expect(warden.health).toBeLessThan(warden.maxHealth);
    seconds(WARDEN.openMs / 1000 + 0.5);
    expect(warden.crusted, 'it grows back').toBe(true);
    heavy(it);
    p.methods.damageMob(warden.id, 9999);
    seconds(0.5);
    expect(record().warden).toBe(true);
  });

  it('the gate opens on the treasure, and the well carries the player home', () => {
    goTo(0.5, -29);
    goTo(0.5, -35, { y: 0 });
    expect(p.methods.mission.use()).toBe(true);
    expect(record().done).toBe(true);
    expect(goal()).toBe('mission.bell.go.out');
    seconds(0.5);
    expect(p.methods.mission.out(), 'the compass leads to the water').toMatchObject({ key: 'compass.next' });
    walkTo(3, -38, { limit: 3 });
    goTo(0.5, -41.5, { limit: 8, within: 0.9 });
    seconds(5);
    expect(bodyAt().h, 'up the well').toBeGreaterThan(plan.WELL_FACE - 1.4);
    expect(goal()).toBe(null);
    goTo(0.5, -47, { limit: 8 });
    expect(bodyAt().h).toBeGreaterThan(22);
  });

  it('once the game is won the hall has a stone that calls the Warden back, stronger', () => {
    p.act(() => { p.store.setState({ gameWon: true }); });
    p.teleport(at(1.8, 1.5, -17.5));
    seconds(1);
    expect(S().callStone).toMatchObject({ id: 'bell', tier: 1 });
    expect(p.methods.mission.use()).toBe(true);
    const warden = p.mobs().find((e) => e.warden);
    expect(warden).toMatchObject({ crusted: true, again: 1 });
    expect(warden.maxHealth / wardenTag(S(), [], 0).health, 'as long again as the first and half more').toBeCloseTo(1.5, 1);
    p.act(() => { warden.crusted = false; warden.health = 1; // its last plate: no one blow goes through ten (game/greatOnes.ts)
      p.methods.damageMob(warden.id, 99999); });
    seconds(0.5);
    expect(S().missions.rematch).toMatchObject({ bell: 1 });
    expect(record().done).toBe(true);
    p.act(() => { p.store.setState({ gameWon: false }); });
  });

  it('a player who falls into the well from the grass floats, before the mission and after', () => {
    const done = S().missions;
    for (const missions of [{}, done]) {
      p.act(() => { p.store.setState({ missions }); p.syncDoors(); });
      p.teleport(at(0.5, 29, -41.5));
      seconds(2);
      expect(bodyAt().h).toBeGreaterThan(plan.WELL_FACE - 1.4);
      goTo(0.5, -47, { limit: 8 });
    }
  });

  it('the save holds it all', () => {
    const saved = JSON.parse(JSON.stringify(buildSaveData(S(), { position: { x: 0, y: 0, z: 0 } })));
    expect(saved.game_state.missions.bell).toEqual(record());
  });
});
