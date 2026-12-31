// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { Vector3 } from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

/**
 * THE LOST PUP, PLAYED START TO FINISH by a stepped player (tests/_support/missionPlayer.jsx), over the real snowfield it lies
 * on in the first world, and home to the Hearth on its mother's back.
 *
 * Not here: the pack's brains (the hounds stand where they were placed) and the drawing.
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
const { LAST, LEGS } = await import('../../src/missions/pup/rules.ts');
const { stonesOf } = await import('../../src/missions/pup/trail.ts');
const { dismount, rideNow, riding } = await import('../../src/pets/ride.ts');
const { MOUNTS } = await import('../../src/pets/mounts.ts');
const { pet, stepPet } = await import('../../src/pets/petBrain.ts');
const { setActive } = await import('../../src/input/inputState');
const { placeBody } = await import('../../src/game/kinematicMove.js');
const { buildSaveData } = await import('../../src/game/saveSchema.js');
const { sitesHere } = await import('../../src/missions/ward.ts');

const near = (s) => { const d = Math.hypot(s.x, s.z); return { x: -(s.x / d) * 24, z: -(s.z / d) * 24 }; }; // the Hearth's side of the den
const p = makeMissionPlayer(h, {
  id: 'pup', start: (s) => { const n = near(s); return [n.x, s.ground(s.x + n.x, s.z + n.z) + 3, n.z]; }, middle: () => [0, 0, 0],
  doorsOf: () => [],
});
const { bodyAt, seconds, look, walkTo, goTo, record, goal, S } = p;
const local = (n) => { const s = p.site(), q = s.points[n]; return { x: q.x - s.x, z: q.z - s.z }; };
const use = () => p.act(() => p.methods.mission.use());
beforeAll(async () => {
  await p.begin();
  for (const q of p.site().points) p.load(q.x, q.z, 2);
}, 90000);
afterAll(() => { dismount(); p.end(); });

describe('the Lost Pup, start to finish', () => {
  let onFoot = 0; // the eye over the feet of a player who walks
  it('the storm closes in on the way to the den, and its mother is there', () => {
    expect(goal()).toBe('mission.pup.go.den');
    expect(S().missionHere).toBe('pup');
    goTo(0, 0, { within: 5.5, limit: 12 });
    seconds(2);
    expect(p.run().storm()).toBeGreaterThan(0.8);
    expect(record().seen).toBe(true);
    expect(p.run().mother.placed).toBe(true);
    expect(goal()).toBe('mission.pup.go.plain');
  });

  it('every leg of the trail is a walk, and the wind holds back only whoever will not wait for it', () => {
    for (let n = 1; n < LAST; n++) {
      const to = local(n);
      if (LEGS[n] === 'wind') {
        // From stone to stone, resting in the lee of each until the gust is over.
        const s = p.site();
        for (const st of stonesOf(s.points[n - 1], s.points[n])) {
          const a = s.points[n - 1], b = s.points[n], d = Math.hypot(b.x - a.x, b.z - a.z);
          walkTo(st.x - s.x - ((b.x - a.x) / d) * 1.9, st.z - s.z - ((b.z - a.z) / d) * 1.9, { limit: 9, within: 1.2 });
          const was = bodyAt();
          seconds(3.5);
          expect(Math.hypot(bodyAt().x - was.x, bodyAt().z - was.z), 'the stone keeps the wind off').toBeLessThan(3);
        }
      }
      goTo(to.x, to.z, { within: 5, limit: 14 });
      seconds(0.4);
      expect(record().way, `reached ${n}`).toBeGreaterThanOrEqual(n);
      expect(goal()).toBe(n + 1 > LAST ? 'mission.pup.go.cry' : `mission.pup.go.${LEGS[n + 1]}`);
    }
  });

  it('lying dead in the wind banks no shove for the respawn', () => {
    const n = LEGS.indexOf('wind'), a = local(n - 1), b = local(n);
    const back = bodyAt();
    p.act(() => { p.store.setState((s) => ({ missions: { ...s.missions, pup: { ...record(), way: n - 1 } } })); p.changed(); });
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    const mid = { x: (a.x + b.x) / 2 - ((b.z - a.z) / d) * 4, z: (a.z + b.z) / 2 + ((b.x - a.x) / d) * 4 }; // out of any stone's lee
    const s = p.site(), put = (x, z) => placeBody(h.world, h.body, { x: s.x + x, y: s.ground(s.x + x, s.z + z) + 1.5, z: s.z + z });
    put(mid.x, mid.z);
    p.act(() => p.store.setState({ isAlive: false }));
    seconds(8);
    p.act(() => p.store.setState({ isAlive: true }));
    seconds(1);
    expect(Math.hypot(bodyAt().x - a.x, bodyAt().z - a.z), 'up again at the last point reached, and still').toBeLessThan(4);
    setActive(true); // dying lets go of the controls; a person clicks back in
    p.act(() => { p.store.setState((st) => ({ missions: { ...st.missions, pup: { ...record(), way: LAST - 1 } } })); p.changed(); });
    put(back.x, back.z);
    seconds(0.3);
  });

  it('the pack is at the hollow log, and the pup comes to a hand once they are gone', () => {
    const n = local(LAST), f = local(LAST - 1), d = Math.hypot(n.x - f.x, n.z - f.z);
    const by = (m) => [n.x - ((n.x - f.x) / d) * m, n.z - ((n.z - f.z) / d) * m];
    goTo(...by(12), { within: 2, limit: 14 });
    seconds(0.6);
    expect(record().found).toBe(true);
    expect(p.mobs().length).toBe(3);
    const s = p.site(), log = s.points[LAST];
    for (const m of p.mobs()) expect(Math.hypot(m.position.x - log.x, m.position.z - log.z), 'the pack is round the log, where a sword reaches it').toBeLessThan(7);
    use();
    expect(record().calm, 'not while they are here').toBe(0);
    for (const m of [...p.mobs()]) p.methods.damageMob(m.id, 9999);
    seconds(0.6);
    expect(record().pack).toBe(true);
    goTo(...by(2.6), { within: 1, limit: 10 });
    for (let k = 1; k <= 3; k++) { use(); expect(record().calm).toBe(k); use(); expect(record().calm, 'one call at a time').toBe(k); seconds(1.1); }
    expect(record().pet).toBe(true);
    expect(S().pup).toEqual({ name: null, stage: 1, wins: 0 });
  });

  it('it asks for a name once, and follows', () => {
    seconds(8); // the pup and its mother are looked at first (missions/shot.ts)
    expect(S().showPupName).toBe(true);
    p.act(() => { S().setShowPupName(false); p.store.setState({ pup: { ...S().pup, name: 'Rex' } }); });
    p.act(() => { for (let i = 0; i < 60; i++) stepPet(1 / 60); });
    const b = bodyAt(), s = p.site();
    expect(Math.hypot(pet.x - s.x - b.x, pet.z - s.z - b.z)).toBeLessThan(8);
  });

  it('its mother kneels, and gallops as far as the land has come in', () => {
    seconds(1.5);
    const m = p.run().mother, s = p.site();
    walkTo(m.x - s.x, m.z - s.z, { within: 4, limit: 8 });
    expect(goal()).toBe('mission.pup.go.climb');
    onFoot = h.camera.position.y - bodyAt().h;
    p.act(() => { S().enterBeastForm('fire'); }); // still roaring from the fight
    expect(S().beastFormActive).toBe(true);
    use();
    expect(riding()).toBe('mother');
    expect(S().beastFormActive, 'and a person again').toBe(false);
    // She is faster than the land comes in, and waits at its edge: nobody rides off it into nothing.
    const on = h.body.translation(), set = { x: on.x, y: on.y, z: on.z };
    p.act(() => { for (let i = 0; i < 300; i++) { look(new Vector3(0, h.camera.position.y, 0)); p.hold('moveF', true); p.step(); } });
    const edge = h.body.translation(), rode = Math.hypot(edge.x - set.x, edge.z - set.z);
    expect(rode, 'as far as the land goes').toBeGreaterThan(10);
    expect(rode, 'and not home by falling through it').toBeLessThan(105); // five seconds at her gallop, with nothing in the way, are 100
    expect(edge.y, 'on the land').toBeGreaterThan(s.ground(edge.x, edge.z));
    placeBody(h.world, h.body, set);
  });

  it('and past the places already done, whose ground the straight way home may cross', () => {
    const { bell, rift } = sitesHere(), was = { ...h.body.translation() }, { missions } = S();
    p.act(() => { p.store.setState({ missions: { ...missions, bell: { done: true } } }); p.changed(); });
    for (const at of [bell, rift]) {
      placeBody(h.world, h.body, { x: at.x, y: p.site().ground(at.x, at.z) + 3, z: at.z });
      seconds(0.3);
      expect(S().missionHere, at === bell ? 'over the Sunken Bell' : 'under the Rift').toBe('pup');
    }
    p.act(() => { p.store.setState({ missions }); p.changed(); });
    placeBody(h.world, h.body, was);
    seconds(0.3);
  });

  it('and all the way home with the player on her back', () => {
    const coins = S().coins ?? 0;
    let top = 0, t = 0, still = 0;
    let high = 0;
    for (; t < 60 && !record().done; t += 0.5) {
      const b = h.body.translation();
      const from = { x: b.x, z: b.z }, d = Math.hypot(b.x, b.z);
      p.load(b.x - (b.x / d) * 20, b.z - (b.z / d) * 20, 1); // the land comes in ahead of her
      p.act(() => {
        for (let i = 0; i < 30; i++) {
          look(new Vector3(0, h.camera.position.y, 0));
          p.hold('moveF', true);
          if (still > 1 && i === 5) p.jump();
          p.step();
        }
      });
      const q = h.body.translation(), went = Math.hypot(q.x - from.x, q.z - from.z);
      still = went < 2 ? still + 1 : 0;
      top = Math.max(top, rideNow().speed);
      high = Math.max(high, h.camera.position.y - bodyAt().h);
    }
    p.hold('moveF', false);
    expect(top).toBeGreaterThan(MOUNTS.mother.top * 0.9);
    expect(high, 'the eye is up in the saddle').toBeGreaterThan(onFoot + 1.5);
    expect(record().done, `home in ${t} s, at ${JSON.stringify(h.body.translation())}`).toBe(true);
    expect(riding(), 'she sets the player down').toBe(null);
    expect((S().coins ?? 0) - coins, 'and the way home is paid').toBeGreaterThanOrEqual(200);
    expect(S().missionCard?.id).toBe('mission.pup.card.done');
  });

  it('the pup is grown by the wins at its side and by the story, and the save holds it', () => {
    p.act(() => { p.store.setState({ missions: { ...S().missions, tower: { done: true } } }); p.changed(); });
    expect(S().pup).toMatchObject({ name: 'Rex', stage: 2 });
    const saved = JSON.parse(JSON.stringify(buildSaveData(S(), { position: { x: 0, y: 0, z: 0 } })));
    expect(saved.game_state.missions.pup).toEqual(record());
    expect(saved.progression.pup ?? saved.player_data.pup).toEqual(S().pup);
  });
});
