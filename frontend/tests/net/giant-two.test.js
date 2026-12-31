// The giant with two in the world (tests/_support/twoPlayers.js): fought by a friend while the host is at home, and side by side.
// Who climbs it is stood where they would have climbed to; the climb itself is tests/missions/giant-climb.test.jsx's.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { twoPlayers } from '../_support/twoPlayers.js';

const w = {};
beforeAll(async () => { Object.assign(w, await twoPlayers()); });
afterAll(() => w.end?.());

const giant = (p) => p.mission('giant'), fight = (p) => p.S().giantFight, record = (p) => p.S().missions.giant ?? {};
const EYE = 1.57, NEW = { heard: true, seen: true }, DUG = { m1: true, m2: true, m3: true, done: true };
/** Everything told before the giant, but for the dragon. */
const BEFORE = { ...Object.fromEntries(['bell', 'mirror', 'pup', 'tower'].map((id) => [id, { heard: true, seen: true, done: true }])), maps: DUG };
/** Stand `p` on the giant at a point of its shell's frame, wherever it has moved to. */
const stand = (p, at) => { const q = giant(p).bodyWorld(at); p.go(q); return q; };
function strikeAt(p) {
  const c = giant(p).target(), at = stand(p, { x: c.x * 0.4, y: c.y + 0.3, z: c.z * 0.4 }), to = giant(p).bodyWorld({ ...c, y: c.y + 1.4 });
  p.look(to);
  const eye = { x: at.x, y: at.y + EYE, z: at.z }, d = Math.hypot(to.x - eye.x, to.y - eye.y, to.z - eye.z);
  return giant(p).swing(eye, { x: (to.x - eye.x) / d, y: (to.y - eye.y) / d, z: (to.z - eye.z) / d }, true);
}
/** What the story pays each from here on. */
function pay() {
  const paid = { host: [], friend: [] };
  for (const p of w.both) { const grant = p.S().grantXP; p.store.setState({ grantXP: (n, why) => { if (why === 'Quest') paid[p.name].push(n); grant(n, why); } }); w.undo.push(() => p.store.setState({ grantXP: grant })); }
  return paid;
}
/** `p` opens the chest, and `fighters` strike until it lies down. */
async function play(p, fighters, limit = 60) {
  stand(p, giant(p).chestAt());
  await w.seconds(0.6);
  expect(giant(p).use(), 'the chest did not open').toBe(true);
  await w.seconds(1);
  expect(w.both.map((q) => fight(q)?.act)).toEqual(['rise', 'rise']);
  for (let i = 0; i < limit * 2 && record(w.host).open !== true; i++) { for (const q of fighters) if (fight(q)) strikeAt(q); await w.seconds(0.5); }
}

describe('the giant with two in the world', () => {
  beforeEach(async () => {
    for (const undo of w.undo ?? []) undo();
    w.undo = [];
    for (const p of w.both) { p.resume(); p.store.setState({ isAlive: true, playerHealth: p.S().maxHealth, isPlayerInvincible: () => true, pup: null }); p.go({ x: 0, z: 0 }); }
    w.host.store.setState({ gameWon: false, giantFight: null, bossTier: 1, missions: { ...BEFORE, giant: NEW }, gameTime: 100, isDay: true, nightCount: 4 });
    await w.seconds(1);
    for (const p of w.both) giant(p).step(9); // flat asleep again: with no fight and no scene nothing else lays it down
  });

  for (const [title, both] of [['a friend beats it alone while the host is at home, and it is the world\'s', false], ['two beat it side by side', true]]) {
    it(`${title}; each is paid once`, async () => {
      const { host, friend } = w, paid = pay();
      if (both) stand(host, { x: 0, y: 16.5, z: 3 });
      await play(friend, both ? [friend, host] : [friend]);
      expect(record(host), JSON.stringify(fight(host))).toMatchObject({ open: true, beaten: 1 });
      expect(record(friend)).toEqual(record(host));
      await w.seconds(9);
      expect(w.both.map(fight), 'it lies down on both screens').toEqual([null, null]);
      const before = paid.friend.length;
      stand(friend, giant(friend).chestAt());
      await w.seconds(0.6);
      expect(giant(friend).offer()).toBe('act.chest');
      giant(friend).use(); giant(friend).use();
      await w.seconds(1);
      expect(record(host)).toMatchObject({ open: false, done: true, beaten: 1 });
      expect(record(friend)).toEqual(record(host));
      expect(paid.friend.length - before, `the treasure paid ${paid.friend}`).toBe(1);
      if (both) expect(paid.host).toEqual(paid.friend); else expect(paid.friend.length).toBeGreaterThan(3);
      if (!both) {
        expect(host.S().gameWon, 'the world is won, wherever its host was').toBe(true);
        let told = false;
        host.ring().onWhole(() => { told = true; });
        host.store.setState({ showPupName: false }); // the page that asks its name, which this start has it owe
        await w.seconds(24);
        expect(told, 'and its host, at home, sees the ring close and then the ending').toBe(true);
        host.ring().onWhole(null);
      }
      expect(friend.bag().Diamond, 'the friend\'s share').toBeGreaterThan(0);
    });
  }

  it('it lies down again when both have gone, with what they broke still broken', async () => {
    const { host, friend } = w;
    await play(friend, [], 0);
    await w.seconds(7);
    while (record(host).broken !== 1) { strikeAt(friend); await w.seconds(0.5); }
    friend.go({ x: 0, z: 0 });
    await w.seconds(40);
    expect(w.both.map(fight)).toEqual([null, null]);
    expect(record(friend)).toMatchObject({ broken: 1, open: false, beaten: 0 });
    // And it wakes for the next who comes as they left it.
    stand(friend, giant(friend).chestAt());
    await w.seconds(0.6);
    giant(friend).use();
    await w.seconds(1);
    expect(fight(host)?.crystal).toBe(1);
  });

  it('it fights on for a friend while the host, beside it, has another tab in front', async () => {
    const { host, friend } = w;
    await play(friend, [], 0);
    await RAPIER.init();
    const world = new RAPIER.World({ x: 0, y: -30, z: 0 }), { stepCarriers } = await host.page.load('/src/game/movingGround.ts');
    w.undo.push(giant(host).attach(world, RAPIER), () => host.show());
    let t = 0;
    const drawn = () => { if (!host.page.hidden) { stepCarriers((t += 1), 1 / 30); world.step(); } }; // the scene's, whose frames a hidden page has none of
    await w.seconds(8, drawn);
    host.go({ x: giant(host).middle().x + 40, z: giant(host).middle().z });
    host.hide();
    const { n } = fight(host), broken = record(host).broken ?? 0;
    for (let i = 0; i < 80 && (record(host).broken ?? 0) < broken + 2; i++) { strikeAt(friend); await w.seconds(0.5, drawn); }
    expect(record(host).broken, `it stood in ${JSON.stringify(fight(host))}`).toBe(broken + 2);
    expect(fight(host).n - n, 'acts it began with nobody looking at the host\'s').toBeGreaterThan(4);
    host.show();
    await w.seconds(2, drawn);
    expect(fight(friend).n).toBe(fight(host).n);
  });

  it('a friend\'s ball that the host flies too stops at an eye, and only the friend\'s own makes it wink', async () => {
    const { host, friend } = w;
    await play(friend, [], 0);
    host.go({ x: giant(host).middle().x + 40, z: giant(host).middle().z });
    await w.seconds(8);
    const { EYES, shellPoint } = await host.page.load('/src/missions/giant/plan.ts'), [e] = EYES, at = { x: 0, z: 0, yaw: 0 };
    host.store.setState({ giantFight: { ...fight(host), n: fight(host).n + 7, act: 'volley', len: 9, from: host.game.clock.worldNow(), at, to: at } });
    await w.seconds(0.2);
    const shot = async (p, weight) => { const met = giant(p).struckBySpell(giant(p).bodyWorld(shellPoint(e.r, e.y, e.a)), weight); await w.seconds(0.2); return [met, fight(host).act]; };
    expect(await shot(host, 0)).toEqual([true, 'volley']);
    expect(await shot(friend, 0.99)).toEqual([true, 'stand']);
  });

  it('a friend who stands on its back is seen to stand there, while it bucks and while it walks', async () => {
    const { host, friend } = w, spot = { x: 0, y: 14.1, z: 10 };
    await play(friend, [], 0);
    await w.seconds(8);
    const at = { x: 0, z: 0, yaw: 0 };
    for (const [act, len, to] of [['buck', 2.5, at], ['walk', 3, { x: 8, z: -6, yaw: 1.2 }]]) {
      host.store.setState({ giantFight: { ...fight(host), n: fight(host).n + 7, act, len, from: host.game.clock.worldNow(), at, to, crystal: 1 } });
      let worst = 0;
      await w.seconds(len - 0.1, () => {
        // As the last frame drew them, on the giant of that frame.
        const f = host.friends()[0], q = giant(host).bodyWorld(spot);
        if (fight(friend).act === act && giant(friend).into() > 0.2) worst = Math.max(worst, Math.hypot(f.x - q.x, f.y - EYE - q.y, f.z - q.z));
        for (const p of w.both) giant(p).step(1 / 30);
        friend.page.camera.position.set(...Object.values(giant(friend).bodyWorld(spot)).map((v, i) => v + (i === 1 ? EYE : 0)));
      });
      expect(worst, `metres off where they stand, while it does this: ${act}`).toBeLessThan(0.35);
    }
  });

  it('a friendly battle, in which nobody is hurt, is no shield from it', async () => {
    const { host, friend } = w;
    stand(friend, giant(friend).chestAt());
    stand(host, { x: 0, y: 16.5, z: 3 });
    await w.seconds(0.6);
    friend.act('duel.ask');
    await w.seconds(0.5);
    expect(host.S().duel?.phase, 'SETUP: they may battle while it sleeps').toBe('ask');
    giant(friend).use();
    await w.seconds(1);
    expect(w.both.map((p) => p.S().duel)).toEqual([null, null]);
    friend.act('duel.ask');
    await w.seconds(0.5);
    expect(w.both.map((p) => p.S().duel)).toEqual([null, null]);
  });

  it('the last spade of sand on the map\'s X wakes it, for whoever digs; till then there is no chest', async () => {
    const { host, friend } = w;
    host.store.setState({ missions: { ...BEFORE, maps: { ...DUG, done: false } } });
    await w.seconds(0.5);
    stand(friend, giant(friend).chestAt());
    await w.seconds(1);
    expect(giant(friend).offer()).toBeNull();
    expect(friend.S().missionHere).toBe('maps');
    for (let i = 0; i < 3; i++) {
      expect(fight(host), `after ${i} spades`).toBeNull();
      friend.game.methods.GameMethods.mission.use();
      await w.seconds(1.1);
    }
    expect(host.S().missions.maps).toMatchObject({ dig: true, done: true });
    expect(w.both.map((p) => fight(p)?.act)).toEqual(['rise', 'rise']);
    expect(record(friend).woke).toBe(true);
    expect(friend.S().missionHere).toBe('giant');
  });
  it('till the dragon has fallen the X hides only the pirates\' own chest, and one woken before its time sleeps on', async () => {
    const { host, friend } = w;
    host.store.setState({ bossTier: 0, bossDefeated: false, missions: { ...BEFORE, maps: { ...DUG, done: false }, giant: { ...NEW, woke: true, broken: 2 } } });
    await w.seconds(0.5);
    stand(friend, giant(friend).chestAt());
    await w.seconds(1);
    const use = () => friend.game.methods.GameMethods.mission.use(), coins = friend.S().coins;
    for (let i = 0; i < 3; i++) { use(); await w.seconds(1.1); }
    expect(friend.mission('maps').goal()).toBe('mission.maps.go.chest');
    await w.seconds(1);
    use();
    await w.seconds(1);
    expect(host.S().missions.maps.done).toBe(true);
    expect(friend.S().coins).toBeGreaterThan(coins);
    use();
    friend.act('giant.wake', {});
    await w.seconds(1);
    expect([...w.both.map(fight), friend.S().missionHere, giant(friend).mark()]).toEqual([null, null, 'maps', null]);
    host.store.setState({ bossTier: 1, bossDefeated: true });
    await w.seconds(1);
    expect(friend.S().missionHere).toBe('giant');
    use();
    await w.seconds(1);
    expect(w.both.map((p) => [fight(p)?.act, fight(p)?.crystal]), 'as it was left').toEqual([['rise', 2], ['rise', 2]]);
  });
  it('a friend\'s older page always says that its last spade wakes the giant: before its time it finds the chest', async () => {
    const { host, friend } = w;
    host.store.setState({ bossTier: 0, bossDefeated: false, missions: { ...BEFORE, maps: { ...DUG, done: false, digs: 2, island: true }, giant: NEW } });
    await w.seconds(0.5);
    stand(friend, giant(friend).chestAt());
    await w.seconds(1);
    friend.act('missions.maps', { event: 'dig', arg: 'giant' });
    await w.seconds(1);
    expect([fight(host), host.S().missions.maps]).toEqual([null, expect.objectContaining({ dig: true, done: false })]);
  });
  it('a giant that an older host woke early is a fight on a friend\'s screen too', async () => {
    const { host, friend } = w;
    stand(friend, giant(friend).chestAt());
    await w.seconds(0.6);
    giant(friend).use();
    await w.seconds(1);
    expect(fight(friend)?.act).toBe('rise');
    host.store.setState({ bossTier: 0, bossDefeated: false });
    await w.seconds(1);
    expect(friend.S().missionHere).toBe('giant');
  });
  it('nobody wakes it, strikes it or takes its treasure from the Hearth', async () => {
    const { host, friend } = w;
    friend.act('giant.wake', {});
    for (const event of ['woke', 'broke', 'treasure', 'done', 'open']) friend.act('missions.giant', { event, arg: 0 });
    await w.seconds(1);
    expect(fight(host)).toBeNull();
    expect(record(host).open ?? false).toBe(false);
    expect(record(host).done ?? false).toBe(false);
  });
});
