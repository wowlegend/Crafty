// Strangers in a world a server leads (src/open/): what a page may say to it, and what it answers.
import { afterAll, beforeAll, expect, it } from 'vitest';
import { openWorld } from '../_support/openWorld.js';

let w;
beforeAll(async () => { w = await openWorld(['ann', 'bob']); }, 120_000);
afterAll(() => w?.end());

it('forty monsters alight under a stream of blows is no more than a page may say', async () => {
  const { ann, server } = w, { smoulder } = ann.game.states, { lightUp, world } = ann.game.powers, now = () => ann.game.clock.worldNow();
  ann.go({ x: 70, z: 70 });
  await w.seconds(1);
  server.clear();
  for (let i = 0; i < 40; i++) server.spawn('zombie', 70 + Math.cos(i) * (5 + i % 6), 70 + Math.sin(i) * (5 + i % 6), { isAggro: true, maxHealth: 5000, health: 5000 });
  await w.seconds(1.2);
  const { mobsQuery } = ann.game.ecs, alight = () => mobsQuery.entities.filter((e) => (e.burnUntil ?? 0) > now());
  // Her spells are told as often as they ever are.
  ann.game.methods.GameMethods.powers = { body: () => null, tells: () => ({ o: [70, 20, 70], a: [[1, 2, 3]] }), tellAgain() {}, shows() {}, forget() {}, bears: (n) => n };
  const said = w.told(ann), from = server.mobs().reduce((n, e) => n + e.health, 0);
  said.most = 0;

  let tick = 0, stream = 0;
  await w.seconds(4, () => {
    tick += 1 / 30; stream += 1 / 30;
    if (stream >= 0.11) { stream = 0; for (const e of ann.mobs()) { lightUp(e, 'fire', 'player', 3); ann.game.methods.GameMethods.damageMob(e.id, 5, 'fireball', 'player'); } }
    if (tick >= 0.2) { tick -= 0.2; for (const e of alight()) smoulder(e, world, 0.2); }
  });
  delete ann.game.methods.GameMethods.powers;
  expect({ alight: alight().length > 35, burnt: server.mobs().reduce((n, e) => n + e.health, 0) < from - 2000, status: ann.coop().status }).toEqual({ alight: true, burnt: true, status: 'playing' });
  expect(said.most).toBeLessThanOrEqual(40);
});
