// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { Vector3 } from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

/**
 * THE PIRATE'S THREE MAPS, PLAYED START TO FINISH by a stepped player (tests/_support/missionPlayer.jsx) on the pirate sea of the
 * first world: from the captain's first word to the chest, with the real ship at sea (src/ship/ship.ts), her real gun, the real
 * ghost ship and the real ground, the skull's cave carved in it.
 *
 * Not here: the crews' brains (they stand where they were placed), the wreck's own walls, and the drawing.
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
    CapsuleCollider: () => null, CuboidCollider: () => null, CylinderCollider: () => null, TrimeshCollider: () => null,
    useRapier: () => ({ rapier: RAPIER, world: h.world }),
  };
});
vi.mock('../../src/render/playerRender', () => ({ StableMagicHands: () => null }));
vi.mock('../../src/render/ViewmodelLayer.jsx', () => ({ ViewmodelLayer: ({ children }) => <>{children}</> }));
vi.mock('../../src/render/BeastAvatar', () => ({ BeastAvatar: () => null }));
vi.mock('../../src/world/PhantomBlockSystem', () => ({ PhantomBlockSystem: () => null, phantomWorldPos: { x: 0, y: 0, z: 0 } }));
vi.mock('../../src/world/HurlSystem', () => ({ HurlSystem: () => null }));
vi.mock('../../src/world/SquadAISystem.jsx', () => ({ SquadAISystem: () => null }));
vi.mock('../../src/world/ElementZoneSystem.jsx', () => ({ ElementZoneSystem: () => null }));

const { makeMissionPlayer } = await import('../_support/missionPlayer.jsx');
const { shipDoor } = await import('../../src/ship/ship.ts');
const { BLOWS } = await import('../../src/missions/maps/rules.ts');
const { stageOf } = await import('../../src/pets/pup.ts');
const { setActive } = await import('../../src/input/inputState');
const { me } = await import('../../src/net/players.js');

const cove = (s) => [s.cove.oldMan.x - s.x, s.cove.oldMan.y - s.floor + 1.5, s.cove.oldMan.z - s.z + 9];
const p = makeMissionPlayer(h, { id: 'maps', start: cove, middle: cove, doorsOf: () => [] });
const { seconds, look, goTo, record, goal, S } = p;
const ship = () => p.methods.ship;
const spots = () => p.run().places();
const use = () => p.act(() => p.methods.mission.use());
const v = (q, up = 0) => new Vector3(q.x, q.y + up, q.z);
/** A place of the world's in the frame the player walks in. */
const local = (q) => { const s = p.site(); return [q.x - s.x, q.z - s.z]; };
/** Put the player down at a place, the ground about it made first. */
const land = (q, up = 1.6) => { p.load(q.x, q.z, 2); p.act(() => { p.teleport({ x: q.x, y: q.y + up, z: q.z }); h.camera.position.set(q.x, q.y + up + 0.7, q.z); }); seconds(0.8); };
const swingAll = () => { for (const m of [...p.mobs()]) p.methods.damageMob(m.id, 9999); seconds(0.6); };
/** Whether a person on foot could reach a creature with a blade: it stands on ground that bears it, near where they fight. */
const reachable = (m, by, r) => {
  expect(Math.hypot(m.position.x - by.x, m.position.z - by.z), `${m.type} stands by the fight`).toBeLessThan(r);
  const floor = S().getMobFloor(m.position.x, m.position.z, m.position.y + 0.6);
  expect(Math.abs(m.position.y - 0.5 - floor), `${m.type} at ${m.position.y.toFixed(1)} stands on its ground at ${floor}`).toBeLessThan(1.2);
};

/** Aboard and at the wheel, wherever she was moored. */
const board = (at) => {
  p.load(at.x, at.z, 1);
  p.act(() => ship().moor(at));
  const hull = ship().hull();
  p.act(() => p.teleport({ x: hull.x + Math.sin(hull.yaw) * 5.4, y: hull.y + 4.4, z: hull.z + Math.cos(hull.yaw) * 5.4 }));
  seconds(1.2);
  expect(ship().aboard(), 'SETUP: on her deck').toBe(true);
  p.act(() => ship().use());
  expect(ship().steering(), 'SETUP: at her wheel').toBe(true);
};
/** Look where a gunner looks to put the mark on a place: down the line the view over her stern will have. */
const sight = (q) => {
  const hull = ship().hull(), from = new Vector3(hull.x + Math.sin(hull.yaw) * 1.6, 36.2, hull.z + Math.cos(hull.yaw) * 1.6);
  const d = v(q).sub(from).normalize();
  look(h.camera.position.clone().add(d.multiplyScalar(50)));
};
const fireAt = (q) => { p.act(() => { for (let i = 0; i < 6; i++) { sight(q); p.step(); } ship().verb(); }); };

beforeAll(async () => {
  p.methods.ship = shipDoor;
  await p.begin();
}, 90000);
afterAll(() => { delete p.methods.ship; p.end(); });

describe('the Pirate\'s Three Maps, start to finish', () => {
  it('the captain gives his ship and a map drawn with his left foot', () => {
    expect(S().missionHere).toBe('maps');
    expect(goal()).toBe('mission.maps.go.captain');
    expect(p.run().mark().key).toBe('compass.maps.captain');
    goTo(...local(spots().captain), { within: 3, limit: 10 });
    seconds(0.3);
    expect(p.methods.mission.offer(), 'the screen says what Talk would do').toBe('act.captain');
    use();
    expect(record().seen).toBe(true);
    expect(S().missionCard?.id).toBe('mission.maps.card.seen');
    seconds(6);
    expect(S().showSeaMap, 'the map opens by itself').toBe(true);
    p.act(() => S().setShowSeaMap(false));
    expect(goal()).toMatch(/hull|eyes|ghost/);
  });

  it('one ball from the bow gun opens the wreck', () => {
    const w = spots(), out = p.site().cove.yaw;
    board({ x: w.kegs.x + Math.sin(out) * 52, z: w.kegs.z + Math.cos(out) * 52, yaw: out });
    seconds(0.5);
    expect(goal()).toBe('mission.maps.go.hull');
    fireAt({ ...w.kegs, y: w.kegs.y + 0.8 });
    seconds(2);
    expect(record().wreck, 'the kegs went up').toBe(true);
    seconds(1.6);
    expect(S().missionCard?.id).toBe('mission.maps.card.wreck');
  });

  it('her old crew is beaten hand to hand, and the strongbox holds the first piece', () => {
    const w = spots(), shore = w.isle('wreck').land.shore;
    land(shore);
    expect(ship().aboard()).toBe(false);
    goTo(...local(w.kegs), { within: 7, limit: 16 });
    seconds(0.6);
    expect(p.mobs().length).toBe(5);
    for (const m of p.mobs()) reachable(m, w.wreck, 14);
    expect(goal()).toBe('mission.maps.go.crew');
    goTo(...local(w.wreckBox), { within: 2.6, limit: 12 });
    use();
    expect(record().m1, 'not while they are up').toBe(false);
    swingAll();
    expect(goal()).toBe('mission.maps.go.box');
    use();
    expect(record().m1).toBe(true);
    seconds(4);
    expect(S().showSeaMap).toBe(true);
    p.act(() => S().setShowSeaMap(false));
  });

  it('a ball into each eye wakes the skull, one from the sea and one by hand', () => {
    const w = spots(), out = p.site().cove.yaw, skull = w.isle('skull');
    board({ x: skull.x + Math.sin(out) * 74, z: skull.z + Math.cos(out) * 74, yaw: out });
    seconds(0.5);
    expect(goal()).toBe('mission.maps.go.eyes');
    fireAt({ ...w.eyes[0], y: w.eyes[0].y + 1.7 });
    seconds(2);
    expect(record().eyes, 'the first eye').toBe(1);
    expect(goal()).toBe('mission.maps.go.eye');
    // From the ledge under it a spell will do as well.
    const ledge = skull.spots.cave;
    land({ x: ledge.x + Math.sin(out) * 3 + Math.cos(out), y: ledge.y, z: ledge.z + Math.cos(out) * 3 - Math.sin(out) }, 1.4);
    p.shoot(v(w.eyes[1], 1.7));
    expect(record().eyes).toBe(3);
    expect(S().missionCard?.id).toBe('mission.maps.card.gate');
  });

  it('the beach leads up to the open jaw, and what rattles in the cave can be reached and beaten', () => {
    const w = spots(), out = p.site().cove.yaw, skull = w.isle('skull');
    land(skull.land.shore);
    // Straight at the jaw is a cliff, so the compass points up the path, corner by corner, and then into the cave.
    const pointed = () => { const m = p.run().mark(); return [m.x, m.z]; }, flat = (v) => [v.x, v.z];
    expect(pointed(), 'from the beach').toEqual(flat(skull.spots.turn));
    expect(goal()).toBe('mission.maps.go.path');
    // The way a foot would take: the trodden path, up the east side and in along the ledge.
    goTo(...local(skull.spots.path), { within: 2.2, limit: 14 });
    const c = Math.cos(out), n = Math.sin(out);
    for (const [a, b] of [[20, 22], [15.5, 16.5], [5, 15.5]]) goTo(...local({ x: skull.x + a * c + b * n, z: skull.z - a * n + b * c }), { within: 1.6, limit: 14 });
    expect(pointed(), 'on the ledge').toEqual(flat(w.caveBox));
    goTo(...local(skull.spots.cave), { within: 2.2, limit: 8 });
    goTo(...local(w.gate), { within: 1.5, limit: 8 });
    seconds(0.6);
    expect(goal()).toBe('mission.maps.go.bones');
    expect(p.mobs().length).toBe(5);
    for (const m of p.mobs()) reachable(m, w.caveMiddle, 8);
    goTo(...local(w.caveMiddle), { within: 1.5, limit: 10 });
    swingAll();
    expect(goal()).toBe('mission.maps.go.cave');
    goTo(...local(w.caveBox), { within: 2.6, limit: 8 });
    use();
    expect(record().m2).toBe(true);
    seconds(4);
    p.act(() => S().setShowSeaMap(false));
  });

  it('until the map is whole the fog puts the ship about, and never holds her', () => {
    const s = spots().isle('sleeper'), out = p.site().cove.yaw;
    board({ x: s.x + Math.sin(out) * 150, z: s.z + Math.cos(out) * 150, yaw: out });
    let near = Infinity;
    p.act(() => {
      for (let i = 0; i < 60 * 25; i++) { p.hold('moveF', true); p.step(); near = Math.min(near, Math.hypot(ship().hull().x - s.x, ship().hull().z - s.z)); }
      p.hold('moveF', false);
    });
    expect(near).toBeGreaterThan(80);
    expect(Math.hypot(ship().hull().x - s.x, ship().hull().z - s.z), 'and sails on out').toBeGreaterThan(130);
  }, 60000);

  it('the ghost ship: rings show her shots, a moving ship is missed, and five blows sink her', () => {
    const w = spots(), reef = w.isle('reef'), g = p.run().ghost;
    board({ x: reef.x + 105, z: reef.z + 85, yaw: 0.9 });
    const hurt = p.hurts.length, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    let rings = 0, shot = 0, t = 0;
    p.act(() => {
      for (; t < 150 && record().ghost < BLOWS; t += 1 / 60) {
        const hull = ship().hull(), dx = g.hull.x - hull.x, dz = g.hull.z - hull.z, d = Math.hypot(dx, dz), rx = hull.x - reef.x, rz = hull.z - reef.z, r = Math.hypot(rx, rz);
        // Round her at fifty metres, off the reef, never slowing.
        const way = Math.sin(hull.yaw) * dz - Math.cos(hull.yaw) * dx >= 0 ? 1 : -1, off = Math.max(-1, Math.min(1, (d - 50) / 25));
        const want = r < 92 ? Math.atan2(-rx, -rz) : Math.atan2((dz / d) * way - (dx / d) * off, -(dx / d) * way - (dz / d) * off);
        const turn = wrap(want - hull.yaw);
        p.hold('moveF', true); p.hold('moveL', turn > 0.06); p.hold('moveR', turn < -0.06);
        sight({ x: g.hull.x, y: g.hull.y + 1.6, z: g.hull.z });
        if (g.rings().length) rings++;
        if (d < 110 && t - shot > 1.6) { shot = t; ship().verb(); }
        p.step();
      }
      for (const k of ['moveF', 'moveL', 'moveR']) p.hold(k, false);
    });
    expect(record().ghost, `blows landed in ${t.toFixed(0)} s`).toBe(BLOWS);
    expect(t).toBeGreaterThan(8);
    expect(rings, 'she fired, and the water said where').toBeGreaterThan(60);
    expect(p.hurts.length - hurt, 'a ship that keeps moving is hardly touched').toBeLessThan(3);
    expect(goal()).toBe('mission.maps.go.bottle');
  }, 120000);

  it('a ship that lies still under her guns is hit, and the fall is washed up on a beach with the ship beside it', () => {
    const reef = spots().isle('reef'), was = record();
    p.act(() => { p.store.setState((s) => ({ missions: { ...s.missions, maps: { ...was, ghost: 0, bottle: null } } })); p.changed(); });
    p.reset();
    board({ x: reef.x + 100, z: reef.z + 40, yaw: 1.6 });
    const hurt = p.hurts.length;
    seconds(45);
    expect(p.hurts.length - hurt, 'her shots find who does not move').toBeGreaterThan(1);
    p.act(() => p.store.setState({ isAlive: false }));
    seconds(0.5);
    p.load(reef.x, reef.z, 2);
    p.act(() => p.store.setState({ isAlive: true }));
    seconds(1.5);
    setActive(true); // dying lets go of the controls; a person clicks back in
    expect(Math.hypot(me().x - reef.land.shore.x, me().z - reef.land.shore.z), 'on the reef\'s own sand').toBeLessThan(4);
    expect(Math.hypot(ship().hull().x - me().x, ship().hull().z - me().z), 'the ship is there too').toBeLessThan(25);
    p.act(() => { p.store.setState((s) => ({ missions: { ...s.missions, maps: was } })); p.changed(); });
    p.reset();
  }, 60000);

  it('the bottle is scooped up under way, and the three pieces are one', () => {
    seconds(1);
    const b = p.run().bottleAt();
    board({ x: b.x + 26, z: b.z, yaw: Math.PI / 2 });
    p.act(() => { for (let i = 0; i < 60 * 9 && !record().m3; i++) { p.hold('moveF', true); p.step(); } p.hold('moveF', false); });
    expect(record().m3).toBe(true);
    expect(goal()).toBe('mission.maps.go.sleeper');
    expect(p.methods.mission.mark().key).toBe('compass.maps.sleeper');
    seconds(4);
    p.act(() => S().setShowSeaMap(false));
  });

  it('the fog lets her by, the pup is grown, and three spades of sand find the pirates\' chest; what sleeps under it wakes once the dragon has fallen', () => {
    const w = spots(), s = w.isle('sleeper'), out = p.site().cove.yaw;
    board({ x: s.x + Math.sin(out) * 118, z: s.z + Math.cos(out) * 118, yaw: out });
    p.act(() => { for (let i = 0; i < 60 * 14; i++) { p.hold('moveF', true); p.step(); } p.hold('moveF', false); });
    const bow = ship().hull();
    expect(Math.hypot(bow.x - s.x, bow.z - s.z), 'she runs up to the beach').toBeLessThan(s.r + 12);
    p.load(s.x, s.z, 3);
    land(s.land.shore);
    goTo(...local(s.spots.beach), { within: 2, limit: 10 });
    seconds(0.6);
    expect(record().island).toBe(true);
    expect(stageOf({ name: null, stage: 1, wins: 0 }, S().missions)).toBe(3);
    // The X is on the back of the giant that sleeps there, whose body is not in this harness: a rock stands in for it. Its climb is
    // tests/missions/giant-*.test.jsx's, and a last spade that wakes it tests/net/giant-two.test.js's.
    h.world.createCollider(RAPIER.ColliderDesc.cuboid(4, 1, 4).setTranslation(w.x.x, w.x.y - 1, w.x.z));
    land(w.x);
    const coins = S().coins ?? 0;
    for (let k = 1; k <= 3; k++) { use(); expect(record().digs).toBe(k); use(); expect(record().digs, 'one spade at a time').toBe(k); seconds(1); }
    expect(goal()).toBe('mission.maps.go.chest');
    seconds(1);
    use();
    expect(record().done, 'the chest is this story\'s end').toBe(true);
    expect(S().coins).toBeGreaterThan(coins);
    seconds(1);
    expect([S().missionHere, S().giantFight], 'and the hill is a hill').toEqual(['maps', null]);
    p.act(() => p.store.setState((s) => ({ bossTier: 1, missions: { ...s.missions, ...Object.fromEntries(['bell', 'mirror', 'pup', 'tower'].map((id) => [id, { done: true }])) } })));
    seconds(1);
    use();
    expect([S().missionHere, S().giantFight?.act]).toEqual(['giant', 'rise']);
    p.act(() => p.store.setState({ giantFight: null }));
  });

  it('the secret islands: each hoard opens once, dyes the sails, and a player left ashore can whistle for the ship', () => {
    const w = spots();
    for (let i = 0; i < 5; i++) {
      // The two nearest the giant are sailed to from its sand, where its own story has the player.
      if (i === 1 || i === 2) { land(w.isle('sleeper').land.shore, 1.2); expect(S().missionHere).toBe('giant'); }
      land(w.hoards[i], 1.5);
      expect(Math.hypot(me().x - w.hoards[i].x, me().z - w.hoards[i].z)).toBeLessThan(3.4);
      const coins = S().coins;
      use();
      expect(record().hoards & (1 << i), `hoard ${i + 1}`).toBeTruthy();
      expect(S().coins).toBeGreaterThan(coins);
      expect(record().sail).toBe(i + 1);
    }
    for (const id of ['secret5', 'sleeper', 'secret5']) {
      land(w.isle(id).land.shore, 1.2);
      if (id !== 'sleeper') expect(goal()).toBe('mission.maps.go.whistle');
      expect(p.methods.mission.offer(), id).toBe('act.whistle');
      use();
      seconds(0.3);
      expect(Math.hypot(ship().hull().x - me().x, ship().hull().z - me().z), id).toBeLessThan(25);
    }
    expect(goal(), 'nothing is left to say').toBe(null);
    // Whatever she wears, the captain will change it, and she is brought home to him if she is not there.
    const c = w.captain;
    land({ x: c.x + Math.sin(p.site().cove.yaw) * -2, y: c.y, z: c.z + Math.cos(p.site().cove.yaw) * -2 }, 1.2);
    use();
    expect(S().missionCard?.id).toBe('mission.maps.card.captain.ship');
    seconds(0.5);
    const worn = [0, 1, 2, 3, 4, 5].map(() => { use(); return record().sail; });
    expect([...worn].sort(), 'every suit once round').toEqual([0, 1, 2, 3, 4, 5]);
  });
});
