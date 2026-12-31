// @vitest-environment jsdom
import { strength } from '../../src/missions/rematch.js';
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';

/**
 * THE UPSIDE-DOWN TOWER, PLAYED START TO FINISH by a stepped player (tests/_support/missionPlayer.jsx), in the crater it stands
 * in in the first world: every turn is a blow on a glass from where a person could stand. The colliders are the scene's own
 * (missions/tower/solids.ts).
 *
 * Not here: the tortoise's brain (it stands where it was put) and the drawing.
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
const { useGameStore } = await import('../../src/store/useGameStore');
const { hasPower } = await import('../../src/missions/powers.ts');
const plan = await import('../../src/missions/tower/plan.ts');
const { SLABBACK, HALL_SAND_MS } = await import('../../src/missions/tower/run.ts');
const { STANDING, movingSolids } = await import('../../src/missions/tower/solids.ts');
const { setIntent } = await import('../../src/input/inputState');
const { sceneStands } = await import('../../src/missions/solid.ts');

let run = null;
/** The scene's boxes in the site's frame: the found copy's are turned over, which turns their yaw about. */
const boxesOf = (record) => plan.COPIES.flatMap((copy) => {
  const box = (name, stands, { half, at, turnY = 0 }) => {
    const c = plan.toCopy(copy, { x: at[0], n: at[1], z: at[2] });
    return [`${copy}:${name}`, stands, half, [c.x, c.h, c.z], copy === 'up' ? -turnY : turnY];
  };
  const moving = Object.entries(movingSolids(record, copy, (h) => (run ? run().shut(h) : !record[h])));
  return [
    ...STANDING[copy].map((s, i) => box(i, true, s)),
    ...moving.filter(([name]) => name !== 'stone').map(([name, [stands, s]]) => box(name, stands, s)),
    // The stone moves, so it is a box for every place it can stand, one of them there.
    ...[0, 1, 2, 3, 4].flatMap((k) => [[k, 0], [4, k]]).map(([ix, iz]) => box(`stone${ix}${iz}`, record.stone.ix === ix && record.stone.iz === iz,
      movingSolids({ ...record, stone: { ix, iz } }, copy, () => true).stone[1])),
  ];
});
const p = makeMissionPlayer(h, { id: 'tower', start: [0, 4, 24], middle: [0, 0, 0], doorsOf: boxesOf });
const { at, bodyAt, seconds, look, swing, record, goal } = p;
run = p.run;
beforeAll(p.begin, 60000);
afterAll(p.end);

/** Where the player's feet are in the tower's own frame, and the copy they are in. */
const feet = () => { const b = bodyAt(), copy = plan.copyAt(b.h); return { copy, ...plan.toOwn(copy, b) }; };
/** A point of the tower's own frame in the copy the player is in, for walking and looking. */
const here = (o) => plan.toCopy(feet().copy, o);
const spot = (o) => { const l = here(o); return at(l.x, l.h, l.z); };
const go = (x, z, opts) => { const l = here({ x, n: 0, z }); p.goTo(l.x, l.z, { limit: 10, ...opts }); };
/** A point of the tower's own frame in the copy `copy`. */
const spotIn = (copy, o) => { const l = plan.toCopy(copy, o); return at(l.x, l.h, l.z); };
const glass = (id) => plan.glassMiddle(plan.GLASSES.find((g) => g.id === id));
/** Strike a glass, and stand up on the other side of the turn. */
const turn = (id) => {
  const was = feet().copy;
  seconds(2);
  swing(spot(id === 'great' ? plan.GREAT_GLASS : glass(id)));
  expect(feet().copy, `the blow on ${id} turned the tower`).toBe(plan.otherCopy(was));
  seconds(1.6);
  expect(Math.abs(h.camera.rotation.z), 'the view is upright again').toBeLessThan(0.01);
};

describe('the Upside-Down Tower, start to finish', () => {
  it('the crater leads in at the foot of the tower, and the way in is at the ground', () => {
    expect(goal()).toBe('mission.tower.go.find');
    seconds(1);
    p.goTo(0, 12, { limit: 12 });
    p.goTo(0, 3.4, { limit: 12 });
    seconds(0.5);
    expect(record().seen).toBe(true);
    expect(feet()).toMatchObject({ copy: 'up' });
    expect(Math.abs(feet().n - plan.TOP_N)).toBeLessThan(0.2);
    expect(goal()).toBe('mission.tower.go.turn');
  });

  it('a blow on the great hourglass turns the tower over, and nothing the player sees moves but the way down', () => {
    seconds(1);
    const own = () => run().mine().at;
    look(spot(plan.GREAT_GLASS));
    const before = own();
    p.press(spot(plan.GREAT_GLASS)); p.step(); p.step();
    p.lift();
    const after = own();
    expect(run().mine().copy).toBe('down');
    expect(Math.hypot(after.x - before.x, after.n - before.n, after.z - before.z)).toBeLessThan(0.35);
    expect(Math.abs(Math.abs(h.camera.rotation.z) - Math.PI), 'and is seen upside down').toBeLessThan(0.3);
    seconds(2);
    expect(Math.abs(h.camera.rotation.z)).toBeLessThan(0.01);
    expect(Math.abs(feet().n - plan.ROOMS.attic.n[0])).toBeLessThan(0.2);
    expect(goal()).toBe('mission.tower.go.drop');
  });

  it('a hole in the floor drops onto the library\'s gallery; a turn in the wrong place comes down in the thorns, and is no dead end', () => {
    go(-3.5, 0.5);
    seconds(1.5);
    expect(Math.abs(feet().n - plan.GALLERY.n[1])).toBeLessThan(0.2);
    expect(goal()).toBe('mission.tower.go.plate');
    go(0.8, 0.5); go(1.2, -1.6);
    seconds(0.5);
    expect(Math.abs(feet().n - 24)).toBeLessThan(0.2);
    const hurt = p.hurts.length;
    turn('l1');
    expect(p.hurts.length, 'the thorns bite').toBeGreaterThan(hurt);
    seconds(4);
    expect(feet().z, 'and throw the player clear').toBeGreaterThan(plan.THORNS.z[1] - 0.2);
    const bitten = p.hurts.length;
    seconds(2);
    expect(p.hurts.length).toBe(bitten);
    turn('l3');
    expect(record().library).toBe(false);
  });

  it('turned from under the gallery, the player comes down on its underside, where the plate is', () => {
    go(0.6, 1); go(-3, -1.2); go(-3, -3.4);
    turn('l1');
    expect(Math.abs(feet().n - plan.PLATE.n)).toBeLessThan(0.2);
    go(plan.PLATE.x, plan.PLATE.z, { within: 0.6 });
    seconds(0.3);
    expect(record().library).toBe(true);
    expect(goal()).toBe('mission.tower.go.turnback');
    go(-4.4, 1.8);
    turn('l2');
    expect(goal()).toBe('mission.tower.go.hatch');
    go(0.5, 4.5);
    seconds(2);
    expect(Math.abs(feet().n - plan.ROOMS.works.n[0])).toBeLessThan(0.2);
    expect(goal()).toBe('mission.tower.go.stone');
  });

  it('the stone rolls along one rail, falls with the turn, rolls along the other, and falls onto its plate', () => {
    go(-2, 2); go(-3.4, -0.6); go(-5.6, -1); go(-5.7, -3.6, { within: 0.5 });
    const stone = () => spot(plan.stoneAt(record().stone, feet().copy));
    for (let k = 1; k <= 4; k++) {
      swing(stone());
      expect(record().stone).toEqual({ ix: k, iz: 0 });
      if (k < 4) go(-5.7 + 2 * k, -4, { within: 0.5 });
    }
    swing(stone());
    expect(record().stone, 'it stops at the end').toEqual({ ix: 4, iz: 0 });
    expect(goal()).toBe('mission.tower.go.stone2');
    go(1.6, -1.6);
    turn('w1');
    // Round behind it, to its corner by the wall.
    go(1.8, -4.6); go(2.4, -5.7, { within: 0.5 }); go(3.7, -5.5, { within: 0.5 });
    for (let k = 1; k <= 4; k++) {
      swing(stone());
      expect(record().stone).toEqual({ ix: 4, iz: k });
      if (k < 4) go(4, -5.6 + 2 * k, { within: 0.5 });
    }
    expect(record().works).toBe(false);
    go(1.4, 1); go(-1.4, 1);
    turn('w2');
    seconds(1);
    expect(record().works).toBe(true);
    expect(goal()).toBe('mission.tower.go.hall');
  });

  it('the hall\'s tortoise sleeps where it can be reached, shuts the bars when it wakes, and no blow gets through its shell', () => {
    go(-1.5, 2.5); go(-3.5, 2.5);
    seconds(2);
    expect(Math.abs(feet().n)).toBeLessThan(0.2);
    expect(record().hall).toBe(true);
    const e = p.mobs().find((m) => m.keeper);
    expect(e, 'the tortoise is there').toBeTruthy();
    const den = plan.toOwn('down', localOf(e));
    expect(Math.hypot(den.x - plan.KEEPER.x, den.z - plan.KEEPER.z)).toBeLessThan(0.6);
    expect(Math.abs(den.n)).toBeLessThan(0.7);
    seconds(0.6);
    expect(e.missionAsleep, 'it sleeps on while they look round').toBe(true);
    expect(goal()).toBe('mission.tower.go.wake');
    go(-2.4, 1);
    seconds(0.6);
    expect(e.missionAsleep, 'a step from it wakes it').toBe(false);
    p.watch(); // it is filmed getting up
    expect(run().shut('works')).toBe(true);
    expect(p.methods.damageMob(e.id, 50)).toBe(null);
    expect(goal()).toBe('mission.tower.go.keeper');
  });

  it('turned over, it lies on its back to be struck, gets up again, and its landing sends a wave to jump', () => {
    const e = p.mobs().find((m) => m.keeper);
    go(4.6, 1.4); go(5.4, -0.6);
    turn('h1');
    expect(e.crusted).toBe(false);
    expect(Math.abs(plan.toOwn('up', localOf(e)).n - plan.ROOMS.hall.n[1]), 'it fell to the same floor').toBeLessThan(0.7);
    expect(p.methods.damageMob(e.id, Math.round(e.maxHealth * 0.4))).toBeTruthy();
    const hurt = p.hurts.length;
    seconds(SLABBACK.overMs[0] / 1000 - 1);
    expect(e.crusted).toBe(true);
    seconds(3.2);
    expect(p.hurts.slice(hurt), 'standing still, the wave hits once').toEqual([Math.round(e.damage * SLABBACK.waveHurt)]);
    swing(spot(glass('h3')));
    expect(feet().copy, 'the sand is still running').toBe('up');
    go(5.4, 1.2);
    seconds(HALL_SAND_MS / 1000 - 6);
    turn('h3');
    expect(feet().copy).toBe('down');
    expect(e.crusted).toBe(false);
    e.health = 1; // its last plate: no one blow goes through ten (game/greatOnes.ts)
    p.methods.damageMob(e.id, 9999);
    expect(record().keeper).toBe(true);
    expect(run().shut('works')).toBe(false);
  });

  it('the treasure is the hook, and with it the front door over the player\'s head is the way out onto the sky', () => {
    expect(hasPower('hook')).toBe(false);
    expect(goal()).toBe('mission.tower.go.treasure');
    seconds(1);
    go(0, -7); go(0, -11.2);
    expect(p.methods.mission.use()).toBe(true);
    expect(record().done).toBe(true);
    expect(hasPower('hook')).toBe(true);
    expect(goal()).toBe('mission.tower.go.last');
    go(0, -7); go(5, -2.6);
    // With reduced motion on, the view never rolls: the picture dims and clears on the other floor.
    useGameStore.setState({ juiceIntensity: 0 });
    seconds(2);
    expect(p.press(spot(glass('h1')))).toBe('attack');
    let rolled = 0;
    for (let i = 0; i < 60; i++) { p.frames(1); if (i === 2) p.lift(); rolled = Math.max(rolled, Math.abs(h.camera.rotation.z)); }
    expect(rolled).toBeLessThan(0.05);
    expect(feet().copy).toBe('up');
    expect(Math.abs(feet().n - plan.ROOMS.hall.n[1]), 'on its feet').toBeLessThan(0.3);
    useGameStore.setState({ juiceIntensity: 1 });
    expect(goal()).toBe('mission.tower.go.out');
    p.methods.hasPower = hasPower;
    go(0, 1);
    p.watch(); // the door, filmed as it opens
    // The edge of the front door's passage: 5 m over the floor of the hall as it is found.
    look(spot({ x: 0, n: 5.6, z: 9 }));
    p.act(() => { setIntent('hook', true); p.step(); setIntent('hook', false); });
    seconds(2.5);
    const f = feet();
    expect(Math.abs(f.n - plan.FRONT.n[1]), `in the doorway, at ${JSON.stringify(f)}`).toBeLessThan(0.3);
    go(0, 14.6);
    seconds(0.3);
    expect(Math.abs(feet().n - plan.BALCONY.n[0]), 'on the balcony').toBeLessThan(0.3);
    const column = here({ x: 3.15, n: 0, z: 11.9 });
    expect(p.walkTo(column.x, column.z, { limit: 2, jump: false }), 'the columns by the door are stone').toBe(false);
    expect(feet().z).toBeGreaterThan(12.4);
    delete p.methods.hasPower;
  });

  it('with reduced motion a turn stands the player on the furniture that is under them, not in it', () => {
    const up = plan.toCopy('up', { x: 6.5, n: 35, z: 2.42 });
    p.teleport(at(up.x, up.h + 1, up.z));
    useGameStore.setState({ juiceIntensity: 0 });
    seconds(2.5);
    p.press(spot(glass('l3'))); p.lift();
    seconds(1.5);
    useGameStore.setState({ juiceIntensity: 1 });
    expect(feet().copy).toBe('down');
    expect(Math.abs(feet().n - 28.05), `on the bookcase, at ${JSON.stringify(feet())}`).toBeLessThan(0.2);
  });

  it('with reduced motion a turn sets whoever stands against the works\' stone down beside it, not in it', () => {
    const c = plan.stoneAt(record().stone, 'down'), l = plan.toCopy('down', { x: c.x + 1.46, n: plan.ROOMS.works.n[0] + 1.05, z: c.z - 0.5 });
    p.teleport(at(l.x, l.h, l.z));
    useGameStore.setState({ juiceIntensity: 0 });
    seconds(2.5);
    p.act(() => { run().ask('turn', 'down'); p.changed(); });
    seconds(1.5);
    useGameStore.setState({ juiceIntensity: 1 });
    const f = feet();
    expect(f.copy).toBe('up');
    expect(Math.max(Math.abs(f.x - c.x), Math.abs(f.z - c.z)), `from the stone's middle, at ${JSON.stringify(f)}`).toBeGreaterThan(plan.STONE_SIZE / 2 + 0.35);
    expect(Math.abs(f.n - plan.ROOMS.works.n[1]), 'on the floor').toBeLessThan(0.3);
  });

  it('a stone that a friend rolls at the player pushes them along, and does not shut them in it', () => {
    p.act(() => { useGameStore.setState({ missions: { ...useGameStore.getState().missions, tower: { ...record(), works: false, hall: false, keeper: false, done: false, stone: { ix: 0, iz: 0 }, turns: 1 } } }); p.changed(); });
    const c = plan.stoneAt({ ix: 0, iz: 0 }, 'down'), l = plan.toCopy('down', { x: c.x + 1.5, n: plan.ROOMS.works.n[0] + 1.05, z: c.z });
    p.teleport(at(l.x, l.h, l.z));
    seconds(0.3);
    p.act(() => { run().ask('push', { copy: 'down', by: 1 }); p.changed(); p.syncDoors(); });
    seconds(0.6);
    expect(record().stone).toEqual({ ix: 1, iz: 0 });
    const to = plan.stoneAt(record().stone, 'down'), f = feet();
    expect(f.copy).toBe('down');
    expect(Math.max(Math.abs(f.x - to.x), Math.abs(f.z - to.z)), `from the stone's middle, at ${JSON.stringify(f)}`).toBeGreaterThan(plan.STONE_SIZE / 2 + 0.3);
  });

  it('a page opened again on a hatch\'s bars or on a bookcase stands the player on them, though they come a second after the ground', () => {
    /** Where the feet are after a load with the feet at own (x, n, z), the scene a second late. */
    const opened = (story, { x, n, z }) => {
      p.act(() => { useGameStore.setState({ missions: { ...useGameStore.getState().missions, tower: { seen: true, turned: true, turns: 1, ...story } } }); p.changed(); });
      const l = plan.toCopy('down', { x, n: n + 0.95, z }), w = at(l.x, l.h, l.z);
      p.stand(false);
      useGameStore.setState({ resumeSpawn: { x: w.x, y: w.y, z: w.z } });
      seconds(1);
      p.stand(true);
      const gone = sceneStands('tower');
      seconds(1);
      gone();
      return feet();
    };
    expect(opened({}, { x: 0.5, n: 23.16, z: 4.5 }).n, 'the library\'s bars').toBeCloseTo(23.16, 0);
    expect(opened({ library: true }, { x: -3.5, n: 11.16, z: 2.5 }).n, 'the works\' bars').toBeCloseTo(11.16, 0);
    expect(record().works, 'and its puzzle is still to be done').toBe(false);
    expect(opened({ library: true }, { x: 6.5, n: 28, z: 2.42 }).n, 'a bookcase').toBeCloseTo(28, 0);
  });

  it('a load goes on when a mission\'s scene never comes', () => {
    const l = plan.toCopy('down', { x: 3, n: 1, z: 3 }), w = at(l.x, l.h, l.z);
    useGameStore.setState({ resumeSpawn: { x: w.x, y: w.y, z: w.z } });
    seconds(11);
    expect(useGameStore.getState().resumeSpawn).toBe(null);
  });

  it('a fall in the tower rises at its door, and nothing can be built in it', () => {
    const inside = spot({ x: 0, n: 5, z: 0 });
    expect(p.methods.mission.riseAt(inside)).toMatchObject({ kind: 'mission' });
    expect(p.methods.mission.sheds(Math.floor(inside.x), Math.floor(inside.y), Math.floor(inside.z))).toBe('tower-sheds');
    const outside = at(30, 2, 0);
    expect(p.methods.mission.sheds(Math.floor(outside.x), Math.floor(outside.y), Math.floor(outside.z))).toBe(null);
  });

  it('whoever runs or rolls out over a hole that is the way down falls through it, whichever way they come; who jumps it, or passes beside it, does not', () => {
    p.act(() => { useGameStore.setState({ missions: { ...useGameStore.getState().missions, tower: { ...record(), library: true, works: true, hall: true, keeper: true, done: true } } }); p.changed(); });
    p.teleport(spotIn('down', { x: 3, n: 37.97, z: 3 }));
    seconds(1.5);
    p.watch();
    /** Straight on over the middle of a hole, or `aside` of it, forward held: how far down they are a second later. */
    const over = (hole, [ux, uz], how, aside = 0) => {
      const v = plan.HATCHES[hole], x = (v.x[0] + v.x[1]) / 2 - uz * aside, z = (v.z[0] + v.z[1]) / 2 + ux * aside;
      p.teleport(spotIn('down', { x: x - ux * 2.1, n: v.n[1] + 0.97, z: z - uz * 2.1 }));
      seconds(0.6);
      const way = spotIn('down', { x: x + ux * 40, n: 0, z: z + uz * 40 });
      p.act(() => {
        for (let i = 0; i < 60; i++) {
          look(way.setY(h.camera.position.y));
          setIntent('moveF', true);
          if (i === 3 && how) setIntent(how, true);
          p.step();
        }
        setIntent('moveF', false);
      });
      return v.n[1] - feet().n;
    };
    const ways = [[1, 0], [0, 1], [-1, 0], [0, -1], [0.7, 0.7], [-0.7, 0.7], [-0.7, -0.7], [0.7, -0.7]];
    for (const hole of ['attic', 'works']) {
      for (const way of ways) for (const how of [null, 'dodge']) expect(over(hole, way, how), `${how ?? 'run'} over the ${hole}'s hole toward ${way}`).toBeGreaterThan(3);
      expect(over(hole, [1, 0], 'jump'), `a jump over the ${hole}'s hole`).toBeLessThan(0.3);
      expect(over(hole, [1, 0], null, 1.6), `past the ${hole}'s hole`).toBeLessThan(0.3);
    }
  });
});
function localOf(e) { return run().local(e.position.x, e.position.y - 0.5, e.position.z); }
