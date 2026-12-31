// A friend on another's shoulders (src/net/carry.ts, src/player/borne.ts), over the real link: taken up, walked with, set down, thrown at a monster, and never held.
import { UP_M } from '../../src/net/carry.ts';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { twoPlayers } from '../_support/twoPlayers.js';
import { makeTravel } from '../../src/travel/travel.ts';

const travel = makeTravel, open = (_, up) => up;

describe('two who carry each other', async () => {
  const w = await twoPlayers({ world: { gameTime: 100, isDay: true } }), { host, friend } = w, borne = {};
  for (const p of w.both) { borne[p.name] = await p.page.load('/src/player/borne.ts'); borne[p.name].lendShoulders(); }
  afterAll(() => w.end());
  const hands = (p) => p.game.methods.GameMethods.shoulders, has = (p) => p.S().carries;
  const stand = async () => {
    for (const p of w.both) for (const e of [...p.game.ecs.mobsQuery.entities]) p.game.ecs.ecs.remove(e);
    host.go({ x: 0, z: 0 }); friend.go({ x: 0, z: -1.5 });
    await w.seconds(0.4);
    host.look({ x: 0, y: host.page.camera.position.y, z: -9 }); friend.look({ x: 0, y: host.page.camera.position.y, z: 9 });
  };
  beforeEach(async () => { host.store.setState({ carries: null }); await w.seconds(3.2); await stand(); });

  it('either takes the other up, both pages know it, and the one below is shown them on their shoulders wherever they go', async () => {
    for (const [up, down] of [[host, friend], [friend, host]]) {
      await stand();
      expect(hands(up).offer()).toMatchObject({ line: 'coop.carry.up' });
      expect(hands(up).use()).toBe(true);
      expect(await w.until(() => w.both.every((p) => has(p)?.[up.at().id] === down.at().id)), `${up.name} took ${down.name} up`).toBe(true);
      expect(hands(up).walk()).toBeLessThan(1);
      expect(hands(down).offer()).toEqual({ line: 'coop.carry.off' });
      up.go({ x: 6, z: 3 });
      await w.seconds(0.1);
      const seen = up.friends().find((f) => f.id === down.at().id), eyes = up.page.camera.position;
      expect(Math.hypot(seen.x - 6, seen.z - 3), 'they come along at once').toBeLessThan(0.3);
      expect(seen.y - eyes.y).toBeCloseTo(UP_M, 1);
      // Their own page takes them there.
      const { x, y, z } = borne[down.name].borneTrip(down.page.body.nextTranslation(), 1 / 60, () => false, travel(), false, open).vel;
      expect(Number.isFinite(x + y + z)).toBe(true);
      expect(hands(up).use(), 'and down again').toBe(true);
      expect(await w.until(() => w.both.every((p) => has(p) === null))).toBe(true);
      await w.seconds(3.2);
    }
  });

  it('a blow throws them where the thrower looks, and they strike whom they meet', async () => {
    hands(host).use();
    expect(await w.until(() => has(host)?.[0] === friend.at().id && has(friend))).toBe(true);
    const thrown = [];
    friend.game.bus.on('hurled', (who, way, by) => thrown.push([who, way, by]));
    host.spawn('zombie', 0, -8, { health: 5000, maxHealth: 5000 });
    await w.seconds(0.5);
    const foe = host.mobs()[0];
    expect(hands(host).throws()).toBe(true);
    expect(await w.until(() => thrown.length > 0)).toBe(true);
    expect([thrown[0][0], thrown[0][2], thrown[0][1][2] < -1000, thrown[0][1][1] > 0]).toEqual([friend.at().id, 0, true, true]);
    expect(hands(host).throws(), 'nobody is up there any more').toBe(false);
    const at = friend.mob(foe.id).position;
    friend.go({ x: at.x, z: at.z });
    borne.friend.borneTrip(friend.page.body.nextTranslation(), 1 / 60, () => false, travel(), false, open);
    expect(await w.until(() => (host.mob(foe.id)?.health ?? 0) < 5000), 'the one they were thrown at is hurt').toBe(true);
  });

  it('whoever falls is held no longer', async () => {
    hands(host).use();
    expect(await w.until(() => has(friend)?.[0] === friend.at().id)).toBe(true);
    friend.store.setState({ isAlive: false, playerHealth: 0 });
    expect(await w.until(() => w.both.every((p) => has(p) === null))).toBe(true);
    friend.store.setState({ isAlive: true, playerHealth: 100 });
  });

  it('nobody is taken from the wheel, a saddle or a wall, and a friend who is let go is not offered again at once', async () => {
    const reach = () => hands(host).offer();
    expect(reach()).toMatchObject({ line: 'coop.carry.up' });
    host.store.setState({ helm: friend.at().id });
    expect(reach()).toBeNull();
    host.store.setState({ helm: -1 });
    host.friends()[0].ways.ride = [0, 100, 0];
    expect(reach()).toBeNull();
    delete host.friends()[0].ways.ride;
    hands(host).use();
    expect(await w.until(() => has(host) && has(friend))).toBe(true);
    hands(host).use();
    expect(await w.until(() => w.both.every((p) => has(p) === null))).toBe(true);
    await stand();
    expect(reach(), 'not in the first seconds').toBeNull();
    await w.seconds(3.2);
    await stand();
    expect(reach()).toMatchObject({ line: 'coop.carry.up' });
  });

  it('under a low roof they duck to the height of the one below, whom the roof lets through', async () => {
    hands(host).use();
    expect(await w.until(() => has(friend)?.[0] === friend.at().id)).toBe(true);
    const at = { ...friend.page.body.nextTranslation() }, y = (room) => borne.friend.borneTrip(at, 1, () => false, travel(), false, room).vel.y;
    expect(y(open) - y(() => 1.1)).toBeCloseTo(UP_M - 0.05, 1);
    expect(y(open) - y(() => 0.2), 'and never below').toBeCloseTo(UP_M, 1);
  });

  it('the jump key is asked for only while somebody has them up: it is the kite\'s else', () => {
    let asked = 0;
    expect(borne.friend.borneTrip({ x: 0, y: 1, z: 0 }, 1 / 60, () => { asked += 1; return true; }, travel(), false, open)).toBeNull();
    expect(asked).toBe(0);
  });

  it('who is up there gets off by a jump, and is left alone by the one they jumped from', async () => {
    hands(host).use();
    expect(await w.until(() => has(friend)?.[0] === friend.at().id)).toBe(true);
    expect(borne.friend.borneTrip(friend.page.body.nextTranslation(), 1 / 60, () => true, travel(), false, open)).toBeNull();
    expect(await w.until(() => w.both.every((p) => has(p) === null))).toBe(true);
    await stand();
    await w.seconds(3.2);
    await stand();
    expect(hands(host).offer(), 'longer than a set-down').toBeNull();
    expect(hands(friend).offer(), 'who may take the other up all the same').toMatchObject({ line: 'coop.carry.up' });
  });
});
