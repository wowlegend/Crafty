// The owl's secret as play goes through it: asleep by day, a mouse that runs each time a player comes near by night, a chest
// that comes up where it went to ground, and a prize given once.
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { seedClimate, surfaceBlockAt } from '../../world/climate.ts';
import { newBook, owe } from '../../powers/book.ts';
import { HOME, OPEN, mouseAt, hidesOf } from './owl.ts';
import { makeSecrets } from './secrets.ts';
import { statuesNear } from './statues.ts';

const net = vi.hoisted(() => ({ leads: true, at: { id: 0, x: 0, y: 0, z: 0 } }));
vi.mock('../../net/role.ts', () => {
  const does: Record<string, (args: unknown, by: unknown) => void> = {};
  return { leadsWorld: () => net.leads, onAct: (name: string, fn: () => void) => { does[name] = fn; }, act: (name: string, args: unknown) => { does[name](args, net.at); return true; } };
});
vi.mock('../../net/players.ts', () => ({ me: () => net.at, players: () => [net.at], anyPlayerWithin: (x: number, z: number, r: number) => Math.hypot(net.at.x - x, net.at.z - z) <= r }));

const owls = () => statuesNear({ x: 0, z: 0 }, 1500, ['owl']);
let state: any, clock: number, said: string[], secrets: ReturnType<typeof makeSecrets>;
beforeAll(() => { seedClimate(12345); });
beforeEach(() => {
  clock = 5000; said = []; net.leads = true;
  state = { missions: {}, isDay: true, gameTime: 100, level: 1, runeBook: newBook(), coins: 0, addNotification: (k: string) => said.push(k), addCoins: (n: number) => { state.coins += n; } };
  secrets = makeSecrets({ getState: () => state, setState: (p) => { const was = state.missions; Object.assign(state, p); if (state.missions !== was) secrets.changed(); }, now: () => clock });
});
const run = (ms: number) => { for (const end = clock + ms; clock < end; clock += 250) secrets.tick(); };
const mine = (key: string) => secrets.near().find((o) => o.key === key)!;
const stand = (p: { x: number; z: number }) => Object.assign(net.at, { x: p.x, z: p.z });

it('sleeps by day, and by night leads a player to a rune in three runs', () => {
  const [owl] = owls(), [a, b, c] = hidesOf(owl);
  stand(owl); run(1000); stand(a); run(3000);
  expect([secrets.found(owl.key), said]).toEqual([0, ['secret.owl.asleep']]);
  state.isDay = false; run(500);
  expect(secrets.found(owl.key)).toBe(1);
  run(8000);
  expect(secrets.found(owl.key)).toBe(1); // it has run, and nobody has followed it
  stand(b); run(500); expect(secrets.found(owl.key)).toBe(2);
  // On its way it cannot be startled again.
  stand(secrets.mouse(mine(owl.key))); run(250); expect(secrets.found(owl.key)).toBe(2);
  stand(c); run(6000); expect(secrets.found(owl.key)).toBe(HOME);
  stand(mine(owl.key).burrow); run(1000);
  expect(secrets.offer()).toBe('act.chest');
  expect(secrets.use()).toBe(true);
  expect([secrets.found(owl.key), state.runeBook.owed, secrets.offer()]).toEqual([OPEN, ['spell'], null]);
  expect(said.filter((k) => k === 'secret.owl.rune')).toHaveLength(1);
});

it('gives a rune once in a world, and coins at every owl after', () => {
  const [one, two] = owls();
  state.missions = { secrets: { [one.key]: OPEN, [two.key]: HOME } }; secrets.reset();
  stand(two); run(250); stand(mine(two.key).burrow);
  expect(secrets.use()).toBe(true);
  expect([secrets.found(two.key), state.runeBook.owed, state.coins > 0]).toEqual([OPEN + 1, [], true]);
});

it('hides the mouse on dry, near level ground at every owl, the same places each time', () => {
  for (const owl of owls()) {
    const hides = hidesOf(owl);
    expect(hidesOf(owl)).toEqual(hides);
    for (const p of hides) {
      const g = surfaceBlockAt(p.x, p.z);
      expect([g.isWater, Math.abs(g.groundY - owl.y) < 4]).toEqual([false, true]);
    }
    // It never runs through the owl.
    for (const n of [1, 2, 3]) for (let ms = 0; ms < 4000; ms += 100) {
      const m = mouseAt(hides, { x: owl.x + Math.sin(owl.yaw) * 6.5, z: owl.z + Math.cos(owl.yaw) * 6.5 }, n, ms);
      expect(Math.hypot(m.x - (owl.x - Math.sin(owl.yaw) * 4.4), m.z - (owl.z - Math.cos(owl.yaw) * 4.4))).toBeGreaterThan(3);
    }
  }
});

it('owes a rune to someone who has no place open yet', () => {
  expect([owe(newBook(), 1).owed, owe(newBook(), 9).owed]).toEqual([['spell'], ['any']]);
});
