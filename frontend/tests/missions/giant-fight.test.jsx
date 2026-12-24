// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { act } from '@testing-library/react';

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
vi.mock('../../src/world/SquadAISystem.jsx', () => ({ SquadAISystem: () => null }));
vi.mock('../../src/world/ElementZoneSystem.jsx', () => ({ ElementZoneSystem: () => null }));

const { makeGiantPlayer, GROUND } = await import('../_support/giantPlayer.jsx');
const { begin, crystalFoot, nextAct, wakeFight } = await import('../../src/missions/giant/brain.ts');
const { BARNACLES, heightAt, shellPoint, shellTop } = await import('../../src/missions/giant/plan.ts');

const { act: request } = await import('../../src/net/role.ts');
const { missionRuns } = await import('../../src/missions/live.ts');
const { answered, closeEnding } = await import('../../src/ui/ending/ending.ts');
const { pet, resetPet, stepPet } = await import('../../src/pets/petBrain.ts');
const { newPup } = await import('../../src/pets/pup.ts');
const { floorWithSteps } = await import('../../src/game/mobFloor.ts');

const p = makeGiantPlayer(h);
beforeAll(() => p.begin({ x: 0, y: GROUND, z: 72 }), 60000);
afterAll(p.end);
beforeEach(() => { p.rate(60); p.keys(); });
const on = () => { const q = p.where(); return `${p.S().giantFight?.act ?? 'asleep'} at ${JSON.stringify(q)}`; };
let acts = 50;
/** Awake where it slept, and in this act; `len` seconds of it. */
const hold = (act, len, more = {}) => {
  const t = p.worldNow(), at = { x: 0, z: 0, yaw: 0 };
  p.store.setState({ giantFight: begin({ ...wakeFight(t, 0, 0), n: (acts += 5) }, { act, len, ...more }, at, t) });
};

describe('the giant', () => {
  it('sleeps as a hill a player can climb to its chest', () => {
    p.giant({});
    p.place({ x: 20, y: GROUND, z: 60 });
    act(() => { request('missions.giant', { event: 'heard' }); });
    expect(p.S().missionCard, 'the call to it is a card, as every mission\'s').toMatchObject({ title: 'mission.giant.title', text: 'mission.giant.heard' });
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
  it('is beaten by someone who has learned it, and lies down over its treasure', () => {
    const log = p.fight({});
    expect(log.ok, `${on()} ${JSON.stringify(log)}`).toBe(true);
    expect(log.crystals.length + 1, 'the crystals broke one at a time').toBe(4);
    p.seconds(10);
    expect(p.S().giantFight, 'it never lay down').toBeNull();
    expect(p.run.record()).toMatchObject({ open: true, beaten: 1, done: false });
  }, 120000);
  it('gives up its treasure once, and that wins the game', () => {
    let won = 0;
    p.run.onWin(() => { won += 1; answered(); });
    expect(p.climb(() => p.where().r < 5, 60), on()).toBe(true);
    p.seconds(0.3);
    expect(p.run.offer()).toBe('act.chest');
    expect(p.run.goal()).toBe('mission.giant.go.treasure');
    expect(p.run.use()).toBe(true);
    expect(p.run.record()).toMatchObject({ open: false, beaten: 1, done: true, broken: 0 });
    p.seconds(1);
    expect([p.run.broken(), p.run.tier()], 'it lies as the fight left it, its crystals gone and its coat its own').toEqual([4, 0]);
    p.seconds(5);
    expect(won).toBe(1);
    expect(p.run.use(), 'a second treasure').toBe(false);
    // Out of its open crown and off, and up again from the sand: the chest lies in the top as before, and it sleeps on.
    p.place({ x: 20, y: GROUND, z: 60 });
    p.seconds(1.5);
    expect(p.climb(() => p.where().r < 4, 60), on()).toBe(true);
    expect(p.run.use()).toBe(true);
    expect(p.S().giantFight, 'it woke again the same night').toBeNull();
    expect(p.said.at(-1)).toBe('giant.again.asleep');
    expect(won).toBe(1);
    p.place({ x: 420, y: GROUND, z: 0 });
    p.seconds(0.1);
    expect([p.run.broken(), p.run.tier()], 'ready for the next, once nobody sees it change').toEqual([0, 1]);
  }, 60000);
  it('shows its ending again to whoever lost the page in front of it, until they have answered', () => {
    let shown = 0;
    p.run.onWin(() => { shown += 1; p.store.setState({ endingPending: true }); });
    const saved = { ...p.run.record(), owed: true };
    for (const [missions, times] of [[{ giant: saved }, 1], [{ giant: { ...saved, owed: false } }, 0], [{ giant: { heard: true, seen: true, woke: true, done: true, beaten: 1 } }, 0]]) {
      shown = 0;
      p.giant({ missions, endingPending: false, gameStarted: false });
      p.place({ x: 20, y: GROUND, z: 60 });
      p.seconds(10);
      expect(shown, 'behind the title, where it would be answered unseen').toBe(0);
      p.store.setState({ gameStarted: true });
      p.seconds(10);
      expect(shown, JSON.stringify(missions)).toBe(times);
      if (times) { act(() => closeEnding()); expect(p.run.record().owed).toBe(false); }
    }
    // A treasure that stood open before the giant waited for the rest of the story: the ending comes when that is done too.
    shown = 0;
    missionRuns().bell = {}; // a place still to mend
    p.giant({ missions: { giant: { heard: true, seen: true, woke: true, broken: 4, open: true, beaten: 1 } }, bossTier: 0, endingPending: false });
    act(() => p.run.ask('treasure', 3));
    p.seconds(12);
    expect([shown, p.run.record()], 'the ring is whole and the dragon lives').toEqual([0, expect.objectContaining({ done: true, owed: true })]);
    p.store.setState({ bossTier: 1 });
    p.seconds(10);
    expect(shown, 'the ring is still broken').toBe(0);
    p.store.setState((s) => ({ missions: { ...s.missions, bell: { done: true } } }));
    p.seconds(10);
    act(() => closeEnding());
    delete missionRuns().bell;
    expect([shown, p.run.record().owed]).toEqual([1, false]);
    p.run.onWin(null);
  });
  it('films a rematch\'s prize by its own name, and the last piece of the ring once', () => {
    const titles = [{ beaten: 1 }, { beaten: 2, done: true }].map((more) => {
      p.giant({ missions: { giant: { heard: true, seen: true, woke: true, broken: 4, open: true, ...more } }, bossTier: 1, endingPending: false, missionShot: null });
      p.place({ x: 0, y: GROUND + 15, z: 0 });
      p.seconds(0.2);
      act(() => p.run.ask('treasure', 5));
      return p.S().missionShot?.cuts.map((c) => c.title).find(Boolean);
    });
    expect(titles).toEqual(['mission.giant.treasure', 'mission.giant.treasure.again']);
    act(() => p.store.setState({ missionShot: null }));
  });
  it('never closes round someone a world opens on, who was left standing on its back', () => {
    for (const [missions, x] of [[{}, 9], [{ giant: { heard: true, seen: true, woke: true, broken: 4, open: true, beaten: 1 } }, 1], [{ giant: { heard: true, seen: true, woke: true, done: true, beaten: 1 } }, 24]]) {
      p.rest();
      p.place({ x, y: GROUND, z: 1 }); // they fell to the sand before the hill had come
      p.seconds(0.3);
      p.giant({ missions });
      p.seconds(1);
      const q = p.where();
      expect(q.y, `at ${x}: ${JSON.stringify(q)}`).toBeGreaterThan(q.r < 3 ? 14 : 1.5);
    }
  });
  it('is lost by someone who stands about on the sand', () => {
    p.giant({ missions: { giant: { heard: true, seen: true, woke: true, broken: 2 } } });
    p.place({ x: 0, y: GROUND, z: 38 });
    p.hurts.length = 0;
    p.wake();
    expect(p.S().giantFight.crystal, 'the two broken before are broken still').toBe(2);
    let t = 0;
    for (; t < 90 && p.hurts.reduce((n, [d]) => n + d, 0) < 100; t++) p.seconds(1);
    expect(t, `after a minute and a half: ${JSON.stringify(p.hurts)}`).toBeLessThan(70);
    expect(new Set(p.hurts.map(([, by]) => by)).size, 'one trick did it all').toBeGreaterThan(1);
  }, 60000);
  it('gets its breath back while whoever fought it is down, and keeps what they broke', () => {
    const f = p.S().giantFight;
    p.store.setState({ giantFight: { ...f, crust: 0, hp: f.hp / 2 } });
    p.dead(true);
    p.seconds(4);
    expect(p.S().giantFight).toMatchObject({ hp: f.full, crystal: 2 });
    p.dead(false);
    p.seconds(1);
  });
  it('says it has learned something only when it has', () => {
    for (const [beaten, line] of [[5, 'giant.again.stronger'], [6, 'giant.again.tougher']]) {
      p.giant({ nightCount: 9, missions: { giant: { heard: true, seen: true, woke: true, done: true, beaten, lastNight: 8 } } });
      p.place({ x: 0, y: GROUND, z: 38 });
      p.said.length = 0;
      p.wake();
      p.seconds(6.2);
      expect(p.said.filter((k) => k.startsWith('giant.again')), `rematch ${beaten}`).toEqual([line]);
    }
  });
  it('is stronger the next time, and a player who has learned it still wins', () => {
    p.giant({ nightCount: 9, missions: { giant: { heard: true, seen: true, woke: true, done: true, beaten: 5, lastNight: 8 } } });
    p.place({ x: 0, y: GROUND, z: 38 });
    p.wake();
    expect(p.S().giantFight.tier).toBe(5);
    p.seconds(7.4);
    const log = p.fight({ limit: 300 });
    expect(log.ok, `${on()} ${JSON.stringify(log)}`).toBe(true);
    expect(log.acts.storm, 'it never showed what it has learned').toBeGreaterThan(0);
    p.seconds(10);
    expect(p.run.record()).toMatchObject({ open: true, beaten: 6, done: true });
  }, 120000);
  it('lets a player under it jump, and shoves them no further than its rim when it crouches', () => {
    p.giant({});
    const out = () => Math.hypot(p.feet().x, p.feet().z);
    for (const x of [2, 10]) {
      p.place({ x: 70, y: GROUND, z: 0 });
      hold('stand', 99);
      p.seconds(2);
      p.place({ x, y: GROUND, z: 0 });
      p.seconds(0.5);
      p.jump();
      p.seconds(1.5);
      expect(out(), 'a jump').toBeCloseTo(x, 0);
      hold('buck', 2.5);
      p.seconds(2.4);
      expect(out(), 'out from where it presses').toBeGreaterThan(16);
      expect(out(), 'and no further').toBeLessThan(42);
    }
    p.place({ x: 70, y: GROUND, z: 0 });
    hold('stand', 99);
    p.seconds(2);
    p.place({ x: 10, y: GROUND + 6, z: 0 });
    p.seconds(1.5);
    expect(out(), 'whoever is in the shell itself is set outside it').toBeGreaterThan(30);
  });
  it('lets the pup at their heels climb it with them while it sleeps', () => {
    // The floor as world/Terrain.tsx gives it: the sand's, and what a mission has laid on it.
    p.giant({ pup: newPup(), getMobFloor: (x, z, feet) => floorWithSteps(GROUND, p.run.stepsAt(x, z, feet), feet) });
    resetPet();
    p.place({ x: 20, y: GROUND, z: 60 });
    p.seconds(0.4);
    const carry = h.after;
    let inside = 0;
    h.after = (d) => { carry(d); stepPet(d); if (pet.y < GROUND + shellTop(pet.x, pet.z) - 1) inside += 1; };
    expect(p.climb(() => p.where().r < 4, 40), on()).toBe(true);
    p.seconds(3);
    expect(inside, 'frames it spent in the hill').toBeLessThan(5);
    expect(pet.y, 'up on the crown beside them').toBeGreaterThan(GROUND + 13);
    expect(Math.hypot(pet.x - p.feet().x, pet.z - p.feet().z)).toBeLessThan(8);
    p.store.setState({ pup: null, getMobFloor: () => GROUND });
  });
  it('brings its claw down on whoever stands before it, and leaves nobody inside it', () => {
    p.giant({});
    const home = { x: 0, z: 0, yaw: 0 }, aim = { x: 0, z: 45 }, slams = [];
    for (const [r, deg] of [[33, 28], [36, -30], [38, 20], [40, -25], [44, 10], [52, 0]]) {
      const a = (deg * Math.PI) / 180, foe = { x: Math.sin(a) * r, z: Math.cos(a) * r, on: false, r: Infinity, shell: null };
      const next = nextAct({ ...wakeFight(0, 0, 0), act: 'stand' }, home, [foe], ['rise']);
      if (next.act === 'slam') slams.push(Math.hypot(next.aim.x - foe.x, next.aim.z - foe.z));
    }
    expect(slams.length).toBeGreaterThan(1);
    expect(Math.max(...slams), 'metres from them to where it falls').toBeLessThan(5);
    const inIt = () => {
      let n = 0;
      h.world.intersectionsWithShape(h.body.translation(), { x: 0, y: 0, z: 0, w: 1 }, new RAPIER.Capsule(0.5, 0.35), (c) => { if (c.shapeType() === RAPIER.ShapeType.Cuboid && c.halfExtents().x < 10) n += 1; return true; }, undefined, undefined, undefined, h.body);
      return n;
    };
    // On its mark, short of it, and under the claw behind it.
    for (const back of [0, 3, 8]) {
      const u = { x: -15 / Math.hypot(15, 25.5), z: 25.5 / Math.hypot(15, 25.5) };
      p.place({ x: 70, y: GROUND, z: 0 });
      hold('stand', 99);
      p.seconds(1);
      p.place({ x: aim.x - u.x * back, y: GROUND, z: aim.z - u.z * back });
      p.hurts.length = 0;
      hold('slam', 5.4, { aim, arm: 0 });
      p.seconds(1.7);
      expect(p.hurts, `${back} m behind its tip`).toHaveLength(1);
      expect(inIt(), `${back} m behind its tip, in the claw`).toBe(0);
    }
  });
  it('throws nobody who rolled through its rock', () => {
    p.giant({});
    const at = { x: 0, z: 50 }, far = () => Math.hypot(p.feet().x - at.x, p.feet().z - at.z);
    for (const [rolls, least, most] of [[true, 0, 0.3], [false, 1.5, 99]]) {
      p.place({ x: 70, y: GROUND, z: 0 });
      hold('stand', 99);
      p.seconds(1);
      p.place({ ...at, y: GROUND });
      p.store.setState({ isPlayerInvincible: () => rolls });
      hold('volley', 9, { spots: [at] });
      p.seconds(2.75);
      expect(far(), `rolls ${rolls}`).toBeGreaterThanOrEqual(least);
      expect(far(), `rolls ${rolls}`).toBeLessThan(most);
    }
  });
  it('a barnacle about to spit forgets a rider who has left the back', () => {
    p.giant({});
    p.place({ x: 70, y: GROUND, z: 0 });
    hold('stand', 99);
    p.seconds(1);
    const a = BARNACLES[0].a + 0.15;
    p.place(p.fromBody(p.shell(), shellPoint(16, heightAt(16) + 0.2, a)));
    for (let i = 0; i < 600 && !p.run.swell.some(Boolean); i++) p.frames(1);
    expect(p.run.swell.some(Boolean), on()).toBe(true);
    p.place({ x: 70, y: GROUND, z: 0 });
    p.seconds(0.1);
    expect(p.run.swell.some(Boolean), on()).toBe(false);
  });
  it('takes a spell on whatever side of its stuck claw it stops', () => {
    p.giant({});
    p.place({ x: 70, y: GROUND, z: 0 });
    hold('stand', 99);
    p.seconds(1);
    hold('slam', 60, { aim: { x: 0, z: 45 }, arm: 0 });
    p.seconds(2);
    const lost = [];
    let met = 0;
    for (let i = 0; i < 24; i++) for (const up of [0.7, 1.4, 2.4]) {
      const a = (i * Math.PI) / 12, dir = { x: -Math.sin(a), y: 0, z: -Math.cos(a) }, from = { x: Math.sin(a) * 9, y: GROUND + up, z: 45 + Math.cos(a) * 9 };
      const hit = h.world.castRay(new RAPIER.Ray(from, dir), 8, false, undefined, undefined, undefined, h.body);
      if (!hit) continue;
      met += 1;
      p.store.setState({ giantFight: { ...p.S().giantFight, claw: 99 } });
      const m = hit.timeOfImpact - 0.1, at = { x: from.x + dir.x * m, y: from.y, z: from.z + dir.z * m };
      if (!p.run.struckBySpell(at)) lost.push([i * 15, up]);
    }
    expect(met).toBeGreaterThan(40);
    expect(lost, 'bearing and height of the spells that went for nothing').toEqual([]);
  });
  it('one of the greatest spells, fallen on its back, strikes the crystal through all the shell round it, as hard as a heavy', async () => {
    const { GameMethods } = await import('../../src/GameMethods.ts'), { ringsRound, GREAT } = await import('../../src/game/spellRings.ts');
    p.giant({ seen: true });
    hold('stand', 60);
    p.seconds(1);
    const was = GameMethods.mission, c = crystalFoot(0);
    // Four metres off it towards the middle, where the player stands.
    const k = 1 - 4 / Math.hypot(c.x, c.z), at = { x: c.x * k, y: GROUND + shellTop(c.x * k, c.z * k), z: c.z * k };
    p.place({ ...at, y: at.y + 0.2 });
    p.seconds(0.5);
    GameMethods.mission = p.run;
    expect(p.run.struckBySpell({ ...at, y: at.y - 0.5 }), 'the shell only stops it').toBe('wall');
    const before = p.S().giantFight;
    expect(ringsRound(at, 5, 12, GREAT)).toBe(true);
    GameMethods.mission = was;
    p.seconds(0.2);
    const now = p.S().giantFight;
    expect(before.crust - now.crust).toBeGreaterThan(2);
  });
});
