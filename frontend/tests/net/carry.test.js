// A friend on another's shoulders (src/net/carry.ts, src/player/borne.ts), over the real link: taken up, walked with, set down, thrown at a monster, and never held.
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { twoPlayers } from '../_support/twoPlayers.js';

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
      expect(seen.y - eyes.y).toBeGreaterThan(0.8);
      // Their own page takes them there.
      const { x, y, z } = borne[down.name].borneTrip(down.page.body.nextTranslation(), 1 / 60, false).vel;
      expect(Number.isFinite(x + y + z)).toBe(true);
      expect(hands(up).use(), 'and down again').toBe(true);
      expect(await w.until(() => w.both.every((p) => has(p) === null))).toBe(true);
      await w.seconds(3.2);
    }
  });

  it('who is up there gets off by a jump, and cannot be taken up again at once', async () => {
    hands(host).use();
    expect(await w.until(() => has(friend)?.[0] === friend.at().id)).toBe(true);
    expect(borne.friend.borneTrip(friend.page.body.nextTranslation(), 1 / 60, true)).toBeNull();
    expect(await w.until(() => w.both.every((p) => has(p) === null))).toBe(true);
    await stand();
    hands(host).use();
    await w.seconds(0.6);
    expect(has(host)).toBeNull();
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
    borne.friend.borneTrip(friend.page.body.nextTranslation(), 1 / 60, false);
    expect(await w.until(() => (host.mob(foe.id)?.health ?? 0) < 5000), 'the one they were thrown at is hurt').toBe(true);
  });

  it('whoever falls is held no longer', async () => {
    hands(host).use();
    expect(await w.until(() => has(friend)?.[0] === friend.at().id)).toBe(true);
    friend.store.setState({ isAlive: false, playerHealth: 0 });
    expect(await w.until(() => w.both.every((p) => has(p) === null))).toBe(true);
    friend.store.setState({ isAlive: true, playerHealth: 100 });
  });
});
