// "Hold the night" with a friend (src/vigil/run.ts), over the real link: both carry, throw and feed one fire, the dark bites each on their own page, and
// the number is the same on both.
import { describe, expect, it } from 'vitest';
import { twoPlayers } from '../_support/twoPlayers.js';
import { FRESH, lays, RINGS } from '../../src/game/vigil.ts';

const FIRE = { x: 0.5, z: -3.9 }, DAY = 60, NIGHT = 660;
const log = { x: 5, y: 51.85, z: 4 };
const start = (more = {}, world = {}) => twoPlayers({ night: true, world: { vigil: { ...lays(FRESH, 'log', log), ...more }, questSpine: { index: 3 }, gameTime: DAY, isDay: true, hearthFlame: 1, ...world } });
const both = (w, read) => w.both.map((p) => read(p.S()));

describe('two who hold the night', () => {
  it('one picks the log up, throws it into the fire, and the fire grows on both pages', async () => {
    const w = await start({ fed: 1 });
    const { host, friend } = w, door = (p) => p.game.methods.GameMethods.vigil;
    expect(await w.until(() => door(host) && door(friend)), 'its own part came with the night').toBe(true);
    expect(both(w, (s) => s.vigil.loads.length)).toEqual([1, 1]);
    friend.go({ x: 5, z: 5 });
    await w.seconds(0.5);
    expect(door(friend).offer()).toBe('vigil.act.take');
    expect(door(friend).use()).toBe(true);
    expect(await w.until(() => friend.S().vigil.loads[0]?.by === friend.at().id && host.S().vigil.loads[0].by === friend.at().id)).toBe(true);
    host.go({ x: 5, z: 5 });
    await w.seconds(0.3);
    expect(door(host).offer(), 'what a friend has in hand is no longer there to take').toBeNull();
    // Eight metres off, and looking at the fire.
    friend.go({ x: 0.5, z: 5 }).look({ ...FIRE, y: 52 });
    await w.seconds(0.4);
    expect(door(friend).throws(), 'a blow with full hands is a throw').toBe(true);
    expect(await w.until(() => both(w, (s) => s.vigil.loads.length === 0 && s.vigil.step === 0 && s.vigil.fed === 2).every(Boolean)), JSON.stringify(both(w, (s) => s.vigil))).toBe(true);
    expect(door(friend).throws(), 'and an empty hand is a fist again').toBe(false);
    w.end();
  });

  it('the dark past the light bites the one who is in it, and nobody else; a star in the hand keeps it off, for a friend beside it too', async () => {
    const w = await start({ held: 1, star: 1, loads: [{ id: 1, kind: 'star', x: RINGS[0] + 14, y: 60, z: 0, by: null, n: 0 }] });
    const { host, friend } = w, far = { x: RINGS[0] + 14, z: 0 };
    host.store.setState({ vigil: { ...host.S().vigil, loads: [{ ...host.S().vigil.loads[0], y: host.page.ground.top(far.x, far.z) + 0.35 }] } });
    await w.seconds(6); // nobody is hurt as they arrive
    friend.go(far);
    await w.seconds(2);
    expect(friend.S().playerHealth, 'a breath is free').toBe(friend.S().maxHealth);
    await w.seconds(4);
    expect(friend.S().playerHealth).toBeLessThan(friend.S().maxHealth);
    expect(host.S().playerHealth).toBe(host.S().maxHealth);
    friend.game.methods.GameMethods.vigil.use();
    host.go({ x: far.x + 2, z: 0 });
    expect(await w.until(() => friend.S().vigil.loads[0]?.by === friend.at().id)).toBe(true);
    const had = friend.S().playerHealth;
    await w.seconds(6);
    expect(friend.S().playerHealth).toBeGreaterThanOrEqual(had);
    expect(host.S().playerHealth).toBe(host.S().maxHealth);
    w.end();
  });

  it('a star whose bearer leaves lies where they stood, and not out where it fell', async () => {
    const out = RINGS[0] + 14, w = await start({ held: 1, star: 1, next: 2, loads: [{ id: 1, kind: 'star', x: out, y: 60, z: 0, by: null, n: 0 }] }), { host, friend } = w, star = () => host.S().vigil.loads[0];
    host.store.setState({ vigil: { ...host.S().vigil, loads: [{ ...star(), y: host.page.ground.top(out, 0) + 0.35 }] } });
    friend.go({ x: out, z: 0 });
    await w.seconds(0.5);
    friend.game.methods.GameMethods.vigil.use();
    expect(await w.until(() => star().by === friend.at().id)).toBe(true);
    for (let i = 1; i <= 10; i++) { friend.go({ x: out - i * 4, z: 0 }); await w.seconds(0.3); }
    await w.seconds(1.5);
    friend.game.session.leaveWorld();
    expect(await w.until(() => star().by === null, 20)).toBe(true);
    expect(Math.abs(star().x - (out - 40))).toBeLessThan(4);
    w.end();
  });

  it('a fire that burns at dawn is a night held on both pages, and one that goes out falls back to the mark, with that night before them again', async () => {
    const w = await start({ held: 6, best: 6, step: 2, mark: { held: 5, step: 1 } }, { nightCount: 6, gameTime: 6 * 1200 + 590 });
    const { host } = w;
    expect(await w.until(() => !host.S().isDay && host.S().siege, 20), 'the night came').toBe(true);
    expect(host.S().nightCount).toBe(7);
    host.S().startDawnRush();
    expect(await w.until(() => both(w, (s) => s.isDay && s.vigil.held === 7).every(Boolean), 30), JSON.stringify(both(w, (s) => [s.isDay, s.vigil]))).toBe(true);
    host.S().setGameTime(host.S().nightCount * 1200 + 590);
    expect(await w.until(() => !host.S().isDay && host.S().siege, 20)).toBe(true);
    host.store.setState({ hearthFlame: 0 });
    await w.seconds(0.5);
    expect(both(w, (s) => s.vigil.out)).toEqual([7, 7]);
    expect(await w.until(() => both(w, (s) => s.isDay && s.vigil.out === null).every(Boolean), 30)).toBe(true);
    await w.seconds(1.5);
    expect(both(w, (s) => [s.vigil.held, s.vigil.best, s.vigil.step, s.nightCount, s.hearthFlame])).toEqual([[5, 7, 1, 5, 1], [5, 7, 1, 5, 1]]);
    // And somebody comes the next night: a book that spoke of night 9 would leave three without a lord.
    expect(host.S().lords.coming.night).toBe(6);
    w.end();
  });

  it('the lord that is beaten leaves its ember, and the fire loses nothing for it', async () => {
    const w = await start({ held: 2, best: 2 }, { nightCount: 2, gameTime: 2 * 1200 + 590 });
    const { host } = w;
    expect(await w.until(() => !host.S().isDay && host.S().siege, 20)).toBe(true);
    host.store.setState({ playerHealth: 1e6, maxHealth: 1e6 });
    let lord = null;
    for (let i = 0; i < 1500 && !lord && host.S().siege && !host.S().siege.broken; i++) {
      host.store.setState({ hearthFlame: 0.5 });
      await w.seconds(0.2);
      for (const e of host.mobs()) { if (e.missionLord || e.siegeRole === 'captain') lord = e; else host.hit(e, 1e6); }
    }
    expect(lord, 'the lord of the night').toBeTruthy();
    for (let i = 0; i < 200 && lord.health > 0; i++) { host.store.setState({ hearthFlame: 0.5 }); host.hit(lord, 1e6); await w.seconds(0.3); } // in plates: some twenty seconds, however hard the blow
    await w.seconds(1);
    expect(both(w, (s) => s.vigil.loads.filter((o) => o.kind === 'heart').length)).toEqual([1, 1]);
    expect(host.S().hearthFlame).toBeGreaterThan(0.4);
    w.end();
  });

  it('nobody but who fell in the night costs the fire anything, however often they say that they rose', async () => {
    const w = await start({}, { gameTime: NIGHT, isDay: false, nightCount: 1 });
    await w.seconds(0.5);
    for (let i = 0; i < 5; i++) { w.friend.act('vigil.rose'); await w.seconds(0.2); }
    expect(w.host.S().hearthFlame).toBe(1);
    w.end();
  });

  it('the fire calls back who fell in the night, and pays a quarter for each', async () => {
    const w = await start({}, { gameTime: NIGHT, isDay: false, nightCount: 1 });
    const { host, friend } = w;
    await w.seconds(1);
    friend.store.setState({ isAlive: false, playerHealth: 0 });
    await w.seconds(1);
    friend.S().respawn(false);
    await w.seconds(1);
    expect(both(w, (s) => s.hearthFlame)).toEqual([0.75, 0.75]);
    host.store.setState({ isAlive: false, playerHealth: 0 });
    await w.seconds(0.2);
    host.S().respawn(true); // by a friend's hand
    await w.seconds(1);
    expect(host.S().hearthFlame, 'a friend\'s help costs it nothing').toBe(0.75);
    w.end();
  });

  it('by night the fire burns down and the dark comes closer, on both pages, and a log gives back a quarter of it', async () => {
    const w = await start({ held: 5, best: 5, step: 1 }, { gameTime: NIGHT, isDay: false, nightCount: 6 });
    const { host, friend } = w;
    expect(await w.until(() => host.S().hearthFlame <= 0.5, 90), 'nobody feeds it').toBe(true);
    expect(await w.until(() => friend.S().hearthFlame === 0.5, 3)).toBe(true);
    host.go({ x: 5, z: 5 });
    await w.seconds(0.5);
    const id = host.S().vigil.loads[0].id;
    host.act('vigil.take', { id });
    expect(await w.until(() => host.S().vigil.loads[0]?.by === 0, 3)).toBe(true);
    const was = host.S().hearthFlame;
    host.go({ x: 1.5, z: -2 });
    expect(await w.until(() => host.S().vigil.fed === 1, 6), 'it ate the log').toBe(true);
    expect(host.S().hearthFlame).toBe(was + 0.25);
    w.end();
  });
});
