// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';

/**
 * THE MIRROR SHRINE, PLAYED START TO FINISH by a stepped player (tests/_support/missionPlayer.jsx), on the mountain it stands
 * on in the first world. The doors' and mirrors' colliders are the scene's own, read from the plan.
 *
 * Not here: the mobs' brains (the Gloam stands where it was placed) and the drawing.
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
vi.mock('../../src/world/PhantomBlockSystem', () => ({ PhantomBlockSystem: () => null, phantomWorldPos: { x: 0, y: 0, z: 0 } }));
vi.mock('../../src/world/HurlSystem', () => ({ HurlSystem: () => null }));
vi.mock('../../src/world/SnareTetherSystem.jsx', () => ({ SnareTetherSystem: () => null }));
vi.mock('../../src/world/SquadAISystem.jsx', () => ({ SquadAISystem: () => null }));
vi.mock('../../src/world/ElementZoneSystem.jsx', () => ({ ElementZoneSystem: () => null }));

const { makeMissionPlayer } = await import('../_support/missionPlayer.jsx');
const { hasPower } = await import('../../src/missions/powers.ts');
const plan = await import('../../src/missions/mirror/plan.js');
const { KEEP } = await import('../../src/missions/mirror/run.js');
const { landBeforeMissions } = await import('../../src/world/heightAt.js');
const { climateNoise } = await import('../../src/world/climate.js');
const { worldNow } = await import('../../src/game/worldClock.js');
const { act: request } = await import('../../src/net/role.js');
const { buildSaveData } = await import('../../src/game/saveSchema.js');

const doorBox = (name, shut, d) => [name, shut, d.across === 'z' ? [0.25, d.height / 2, d.width / 2 + 0.05] : [d.width / 2 + 0.05, d.height / 2, 0.25], [d.at.x, d.height / 2, d.at.z]];
const p = makeMissionPlayer(h, {
  id: 'mirror', start: [0.5, 4, 30], middle: [0, 0, -10],
  doorsOf: (r) => [
    ...Object.entries(plan.DOORS).map(([k, d]) => doorBox(k, !r[k], d.door)),
    doorBox('past', !r.keeper, plan.PAST), doorBox('out', !r.done, plan.OUT),
    ...plan.MIRROR_KEYS.map((k) => { const m = plan.MIRRORS[k].at; return [k, true, [0.42, 1, 0.42], [m.x, 1, m.z]]; }),
  ],
});
const run = () => p.run();
const { at, bodyAt, seconds, look, walkTo, goTo, swing, shoot, record, goal, S } = p;
const mirror = (k) => { const m = plan.MIRRORS[k].at; return at(m.x, m.h, m.z); };
beforeAll(p.begin, 60000);
afterAll(p.end);

describe('the Mirror Shrine, start to finish', () => {
  it('the mountain is a walk up from its foot to the porch', () => {
    expect(goal()).toBe('mission.mirror.go.climb');
    p.teleport(at(0.5, 6, 44));
    seconds(2);
    goTo(0.5, 17.5, { limit: 25 });
    goTo(0.5, 12.5);
    seconds(0.5);
    expect(record().seen).toBe(true);
    expect(goal()).toBe('mission.mirror.go.one');
  });

  it('three blows turn the first mirror, and the door it wakes stays open whatever is turned after', () => {
    goTo(0.5, 10.6);
    for (let k = 0; k < 3; k++) { expect(record().first).toBe(false); swing(mirror('a')); }
    expect(record()).toMatchObject({ first: true, turns: { a: 1 } });
    expect(p.methods.mission.use(), 'the talk verb turns it too').toBe(true);
    seconds(0.5);
    expect(record()).toMatchObject({ first: true, turns: { a: 2 } });
    for (let k = 0; k < 3; k++) { p.methods.mission.use(); seconds(0.4); }
    expect(record().turns.a).toBe(1);
  });

  it('the long room: three mirrors lead the light round the pillar, one of them turned by a spell', () => {
    goTo(-1, 8.2); goTo(-1, 6); goTo(0.5, 4.5); goTo(0.5, -1.5);
    expect(goal()).toBe('mission.mirror.go.three');
    for (let k = 0; k < 3; k++) { swing(mirror('b')); }
    expect(record().turns.b).toBe(3);
    goTo(-6, -1.6); goTo(-6.6, -5.4);
    for (let k = 0; k < 2; k++) { shoot(mirror('c')); seconds(0.4); }
    expect(record().turns.c).toBe(3);
    expect(record().hand).toBe(false);
    for (let k = 0; k < 3; k++) { swing(mirror('d')); }
    seconds(0.3);
    expect(record()).toMatchObject({ hand: true, turns: { d: 1 } });
    expect(goal()).toBe('mission.mirror.go.chest');
  });

  it('the hand mirror throws the light up at the eye no mirror reaches', () => {
    expect(hasPower('mirror')).toBe(false);
    goTo(10, -7.5, { limit: 10 });
    goTo(15, -7.2);
    expect(p.methods.mission.use()).toBe(true);
    expect(hasPower('mirror')).toBe(true);
    expect(goal()).toBe('mission.mirror.go.high');
    goTo(3, -7.4, { limit: 10 });
    expect(record().court).toBe(false);
    const eye = plan.DOORS.court.eye;
    look(at(eye.x, eye.h, eye.z));
    seconds(0.5);
    expect(record().court).toBe(true);
  });

  it('nothing touches the Gloam until the light does, and its dark comes back', () => {
    goTo(0.5, -8); goTo(0.5, -13.5, { limit: 10 });
    seconds(KEEP.wakeMs / 1000 + 1);
    const gloam = p.mobs().find((e) => e.keeper);
    expect(gloam, 'the Gloam is up').toBeTruthy();
    expect(p.methods.damageMob(gloam.id, 50)).toBe(null);
    // In the shaft and looking away, with the Gloam at the player's shoulder: standing in the light is not throwing it.
    goTo(0.5, -19.5, { within: 0.5 });
    const den = gloam.position.clone();
    gloam.position.copy(at(0.5, 0.5, -20.6));
    look(at(0.5, 1.6, -10)); seconds(1);
    expect(gloam.crusted).toBe(true);
    gloam.position.copy(den);
    look(gloam.position.clone());
    seconds(KEEP.tearMs / 1000 + 0.3);
    expect(gloam.crusted).toBe(false);
    p.methods.damageMob(gloam.id, gloam.maxHealth * 0.4);
    look(at(0.5, 1.6, -10));
    seconds(KEEP.bareMs / 1000 + 1);
    expect(gloam.crusted, 'the dark is back').toBe(true);
    // The shaft has moved: the old place is dark, the new one is not.
    look(gloam.position.clone()); seconds(1);
    expect(gloam.crusted).toBe(true);
    goTo(-4.5, -19.5, { within: 0.5 });
    look(gloam.position.clone()); seconds(1);
    expect(gloam.crusted).toBe(false);
    // Lured out of the door, it comes apart and is back in its court as hurt as it was.
    const left = gloam.health;
    gloam.position.copy(at(0.5, 0.5, -5));
    seconds(0.5);
    expect(p.mobs().some((e) => e.keeper)).toBe(false);
    seconds(KEEP.wakeMs / 1000 + 0.7);
    const again = p.mobs().find((e) => e.keeper);
    expect(again.health).toBe(left);
    p.act(() => { request('missions.mirror.light'); });
    p.methods.damageMob(again.id, 9999);
    seconds(0.5);
    expect(record().keeper).toBe(true);
  });

  it('the treasure gives the sunstone, and the back door opens on the ledge', () => {
    goTo(0.5, -26, { limit: 10 }); goTo(0.5, -31, { limit: 10 });
    walkTo(3, -36.2, { limit: 3 });
    expect(bodyAt().z, 'the way out is shut').toBeGreaterThan(-36.6);
    goTo(0.5, -31.5);
    expect(p.methods.mission.use()).toBe(true);
    expect(hasPower('sunstone')).toBe(true);
    expect(hasPower('glider'), 'whoever has won the shrine flies').toBe(true);
    expect(goal()).toBe(null);
    seconds(0.5);
    goTo(3, -33.5); goTo(1.2, -35.5); goTo(0.5, -38.4, { limit: 8 });
    expect(bodyAt().h).toBeGreaterThan(-1.5);
  });

  it('a charged blow throws daylight far ahead, and a wall stops it', () => {
    goTo(0.5, -34.5, { limit: 8 }); goTo(0.5, -31.5, { limit: 8 });
    p.frames(240); // the last heavy's rest
    const put = (type, x, z) => { const w = at(x, 1, z); let e; p.act(() => { e = S().spawnMob(w.x, w.z, type, w.y, { source: 'mission', group: 'test', tag: {} }); }); return p.mobs().at(-1) ?? e; };
    const husk = put('zombie', 0.5, -22), brute = put('moss_brute', 0.8, -20), behind = put('zombie', 0.5, -35.6), walled = put('zombie', 5, -21);
    const full = [husk, brute, behind, walled].map((m) => m.health);
    p.heavy(at(0.5, 1.6, -20));
    expect(full[0] - husk.health, 'the dark burns').toBeGreaterThan(40);
    expect(full[1] - brute.health).toBeGreaterThan(10);
    for (const m of [husk, brute]) expect(m.staggerUntil).toBeGreaterThan(worldNow());
    for (const m of [behind, walled]) expect(m.staggerUntil || 0, 'not what is behind, nor past a wall').toBe(0);
    const left = brute.health;
    p.heavy(at(0.5, 1.6, -20));
    expect(brute.health, 'it gathers light before it flashes again').toBe(left);
    p.act(() => { for (const m of [husk, brute, behind, walled]) p.methods.damageMob(m.id, 99999); });
  });

  it('once the game is won a stone in the court calls the Gloam back, stronger each time it falls', () => {
    const stones = () => p.methods.mission.stones().map((s) => [s.id, s.tier]);
    expect(stones(), 'not before the win').toEqual([]);
    const paid = [];
    p.act(() => { p.store.setState({ gameWon: true, addNotification: (key, _kind, o) => paid.push([key, o?.vars?.coins]) }); });
    expect(stones()).toEqual([['mirror', 1]]);
    seconds(1);
    expect(paid.map(([k]) => k).filter((k) => k === 'rematch.stones'), 'the player is told, once').toHaveLength(1);
    goTo(0.5, -30.5, { limit: 8 }); goTo(0.5, -25, { limit: 8 }); goTo(7.6, -19.8, { limit: 14 });
    seconds(0.5);
    expect(S().callStone).toMatchObject({ id: 'mirror', tier: 1 });
    const coins = S().coins, healths = [];
    for (const tier of [1, 2]) {
      expect(p.methods.mission.use()).toBe(true);
      const gloam = run().keeper();
      expect(gloam).toMatchObject({ crusted: true, again: tier });
      expect(stones(), 'no second one while it is up').toEqual([]);
      healths.push(gloam.maxHealth);
      expect(p.methods.damageMob(gloam.id, 50), 'the light must open it, as before').toBe(null);
      p.act(() => run().flashed(gloam));
      p.act(() => { p.methods.damageMob(gloam.id, 99999); });
      seconds(0.5);
      expect(S().missions.rematch).toMatchObject({ mirror: tier });
      expect(S().callStone).toMatchObject({ id: 'mirror', tier: tier + 1 });
    }
    expect(healths[1]).toBeGreaterThan(healths[0]);
    expect(paid.filter(([k]) => k === 'rematch.won')).toEqual([['rematch.won', 160], ['rematch.won', 220]]);
    expect(S().coins - coins).toBe(380);
    expect(record().done).toBe(true);
    // The count is the world's: a load pays nobody again.
    p.act(() => p.reset());
    seconds(0.5);
    expect(S().coins - coins).toBe(380);
    expect(paid.filter(([k]) => k === 'rematch.stones')).toHaveLength(1);
  });

  it('a chest an old save left under the raised mountain gives its things back', () => {
    const side = at(0.5, 0, 45);
    const was = Math.floor(landBeforeMissions(climateNoise())(side.x, side.z)) + 1;
    expect(was, 'SETUP: the mountain is above it').toBeLessThan(at(0, -8, 0).y);
    const key = `${Math.floor(side.x)}_${was}_${Math.floor(side.z)}`;
    const far = '3_40_3';
    const given = [];
    p.act(() => {
      p.store.setState({ _tombstone: { migrated: [] }, chests: new Map([[key, { inventory: { emerald: 3 } }], [far, { inventory: { bone: 1 } }]]), addToInventory: (item, n) => given.push([item, n]) });
      p.reset();
    });
    expect(given).toEqual([['emerald', 3]]);
    expect([...S().chests.keys()]).toEqual([far]);
  });

  it('the save holds it all', () => {
    const saved = JSON.parse(JSON.stringify(buildSaveData(S(), { position: { x: 0, y: 0, z: 0 } })));
    expect(saved.game_state.missions.mirror).toEqual(record());
  });
});
