// What a blow does to a monster that a server runs, beyond the health it takes (src/open/wild.ts): it wakes, its shield breaks for everybody, it comes in two,
// it lies there to be caught. And its menders and storms do their part with nobody's page to do it for them.
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { openWorld } from '../_support/openWorld.js';

let w, day;
beforeAll(async () => { w = await openWorld(['ann', 'bob']); day = w.server.S().gameTime; }, 120_000);
afterAll(() => w?.end());

/** Ann and Bob side by side with the land bare round them. */
beforeEach(async () => {
  w.ann.go({ x: 60, z: 60 }); w.bob.go({ x: 64, z: 60 });
  w.server.store.setState({ gameTime: day, isDay: true });
  await w.seconds(1);
  w.server.clear();
});
const by = async (type, tag, x = 66, z = 61) => { const id = w.server.spawn(type, x, z, { isAggro: true, maxHealth: 400, health: 400, ...tag }); await w.seconds(1); return id; };

it('one that lies asleep by day is up when it is shot, and comes', async () => {
  const { ann, server } = w, { dozes } = await ann.page.load('/src/game/wildLife.ts'), now = ann.game.clock.worldNow;
  const slept = [];
  for (let i = 0; i < 12; i++) {
    const id = server.spawn('zombie', 66 + (i % 4), 66 + Math.floor(i / 4), { natural: true, maxHealth: 4000, health: 4000 }), e = server.mob(id);
    if (dozes(e, now() / 1000, now(), false)) slept.push(id); else e.health = 0; // one that is up would wake the rest
  }
  expect(slept.length, 'SETUP: some sleep').toBeGreaterThan(3);
  await w.seconds(1.5);
  expect(slept.filter((id) => server.mob(id).isAggro), 'nobody woke them').toEqual([]);
  for (const id of slept) ann.hit(id, 30);
  await w.seconds(3);
  expect(slept.filter((id) => !server.mob(id).isAggro)).toEqual([]);
});

it('a shield that one player breaks is broken for all', async () => {
  const { ann, bob, server } = w, id = await by('zombie', { trait: 'ward' });
  expect([ann.mob(id).trait, bob.mob(id).trait]).toEqual(['ward', 'ward']);
  ann.hit(id, 12); // rings on it
  await w.seconds(0.6);
  expect(server.mob(id).trait).toBe('ward');
  const mob = ann.mob(id), me = ann.at();
  mob.rotation = Math.atan2(me.x - mob.position.x, me.z - mob.position.z);
  ann.hit(id, 150);
  await w.seconds(0.6);
  expect([server.mob(id).trait, ann.mob(id).trait, bob.mob(id).trait]).toEqual([null, null, null]);
});

it('one that splits stands up as two when it falls', async () => {
  const { ann, bob, server } = w, id = await by('zombie', { affix: 'split' });
  ann.hit(id, 900);
  await w.seconds(1.5);
  const two = server.mobs().filter((e) => e.halfOf && e.health > 0);
  expect([server.mob(id), two.length, two.every((e) => bob.mob(e.id) && e.maxHealth === 128)]).toEqual([undefined, 2, true]);
  for (const e of two) ann.hit(e.id, 900);
  await w.seconds(1.5);
  expect(server.mobs().filter((e) => e.halfOf && e.health > 0), 'and not again').toEqual([]);
});

it('a hound that somebody never had lies beaten, and is theirs to bind', async () => {
  const { ann, server } = w, id = await by('duskhound');
  ann.store.setState({ binds: 2 });
  ann.hit(id, 900);
  await w.seconds(1);
  expect([server.mob(id)?.health, ann.mob(id)?.beatenUntil > ann.game.clock.worldNow()]).toEqual([1, true]);
  expect(ann.game.methods.GameMethods.captureMob(id)).toBeTruthy();
  await w.seconds(1);
  expect([server.mob(id), ann.game.ecs.alliesQuery.entities.length, ann.page.notices.some(([said]) => said === 'coop.brokeFree')]).toEqual([undefined, 1, false]);
  for (const a of [...ann.game.ecs.alliesQuery.entities]) ann.game.ecs.ecs.remove(a);
});

it('a mender mends, and a storm answers where whoever struck it stands', async () => {
  const { ann, bob, server } = w, hurt = await by('zombie', { health: 100 }), mender = await by('skeleton', { trait: 'mend' }, 68, 62);
  await w.seconds(3);
  expect(server.mob(hurt).health).toBeGreaterThan(150);
  ann.hit(mender, 900);
  const { hazards } = await bob.page.load('/src/game/mobHazards.ts'), storm = await by('zombie', { affix: 'storm', damage: 10 });
  server.mob(storm).health = server.mob(storm).maxHealth = 40_000;
  hazards.length = 0;
  let rings = 0; // on the ground, on a page that struck nobody
  for (let i = 0; i < 14; i++) {
    ann.hit(storm, 10);
    await w.seconds(3.8);
    const own = hazards.filter((h) => h.owner === storm && h.kind === 'slam' && h.damage === 13);
    rings += own.length;
    hazards.length = 0;
  }
  expect(rings, 'as often as she strikes it, however long').toBe(14);
});

it('one that the server does not give is taken back from home too, where it went when the squad was full', async () => {
  const { ann, server } = w, id = await by('zombie'), { goesHome } = await ann.page.load('/src/world/squadChoices.ts'), home = ann.S().home.length;
  ann.page.notices.length = 0;
  expect(goesHome(ann.store, ann.game.methods.GameMethods.captureMob(id))).toBe(true);
  expect(ann.S().home.length).toBe(home + 1);
  await w.seconds(1);
  expect([ann.S().home.length, !!server.mob(id), !!ann.mob(id), ann.page.notices.map(([said]) => said)]).toEqual([home, true, true, ['coop.brokeFree']]);
});
