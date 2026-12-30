// The three rules on a field of monsters, with a world that only counts: what a player would tell a friend about them.
import { beforeEach, expect, it } from 'vitest';
import * as THREE from 'three';
import type { Mob } from '../ecs/entity.ts';
import { freezeMob } from '../game/frost.ts';
import { pressPoise } from '../game/poise.ts';
import { burning, burst, charged, hanging, iced, lit, sizeOf, smoulder, struck, touch, wet, type World } from './states.ts';

let now = 0;
let due: { at: number; act: () => void }[] = [];
let mobs: Mob[] = [];
let log: string[] = [];
let flung: Mob[] = [];
const husk = (x: number, z = 0, over: Partial<Mob> = {}) => {
  const e = { id: mobs.length + 1, type: 'zombie', position: new THREE.Vector3(x, 0, z), health: 100, maxHealth: 100, ...over } as Mob;
  mobs.push(e);
  return e;
};
const world: World = {
  now: () => now,
  blow: () => 40,
  near: ({ position: at, id }, r) => mobs.filter((m) => m.id !== id && m.health > 0 && Math.hypot(m.position.x - at.x, m.position.z - at.z) <= r)
    .sort((a, b) => Math.hypot(a.position.x - at.x, a.position.z - at.z) - Math.hypot(b.position.x - at.x, b.position.z - at.z)),
  hurt: (e, damage) => { e.health -= damage; },
  later: (ms, act) => { due.push({ at: now + ms, act }); },
  show: (what) => { log.push(what); },
  lift: () => true,
  fling: (e) => { flung.push(e); },
  ground: () => {},
};
const pass = (ms: number) => {
  const end = now + ms;
  for (let next = due.filter((d) => d.at <= end).sort((a, b) => a.at - b.at)[0]; next; next = due.filter((d) => d.at <= end).sort((a, b) => a.at - b.at)[0]) {
    due.splice(due.indexOf(next), 1);
    now = next.at;
    next.act();
  }
  now = end;
};
const seen = (what: string) => log.filter((l) => l === what).length;
beforeEach(() => { now = 1000; due = []; mobs = []; log = []; flung = []; });

it('ice on a guardian or whoever leads breaks for a share of its health, whatever froze it', () => {
  for (const [who, most] of [[{ health: 1200, maxHealth: 1200, mission: 'bell', warden: true }, 0.4], [{ health: 900, maxHealth: 900, elite: 'captain' }, 0.5], [{ health: 1000, maxHealth: 1000, elite: 'bloodlord' }, 0.4]] as const) {
    const e = husk(0, 0, who as Partial<Mob>);
    freezeMob(Object.assign(e, { isHostile: true }), now, 5000, true);
    expect(iced(e, now), 'SETUP: it froze').toBe(true);
    burst(e, world, { x: 0, z: 1 });
    expect(e.health).toBeGreaterThan(e.maxHealth! * (1 - most));
    expect(e.health).toBeLessThan(e.maxHealth!);
  }
});

it('fire lights, storm charges, and the two in one body blow up everything near', () => {
  const a = husk(0), b = husk(3), far = husk(20);
  expect(touch(a, 'fire', world)).toBe('lit');
  expect(burning(a, now)).toBe(true);
  expect(touch(a, 'storm', world)).toBe('blast');
  expect(b.health).toBeLessThan(60);
  expect(far.health).toBe(100);
  expect(lit(a, now)).toBe(false);
});

it('frost, fire, storm in a row works on dry land: freeze, burst into water, electrocute', () => {
  const a = husk(0, 0, { health: 1000, maxHealth: 100 }), b = husk(3), c = husk(9);
  touch(a, 'frost', world, 'player', 0.6);
  expect(iced(a, now)).toBe(false);
  touch(a, 'frost', world, 'player', 0.6);
  expect(iced(a, now)).toBe(true);
  expect(touch(a, 'fire', world)).toBe('thaw');
  pass(300);
  expect(iced(a, now)).toBe(false);
  expect(wet(a, now)).toBe(true);
  for (const m of [b, c]) touch(m, 'water', world);
  const was = c.health;
  expect(touch(a, 'storm', world)).toBe('run');
  pass(600);
  expect(c.health).toBeLessThan(was);
  expect(wet(a, now)).toBe(true); // and again
});

it('nothing but Everfrost holds a mighty one: a cataclysm, a relic or a stamp slows it and cracks its balance, and not again at once', () => {
  const boss = Object.assign(husk(0, 0, { elite: 'captain', maxHealth: 900, health: 900 }), { isHostile: true });
  expect(freezeMob(boss, now, 4000)).toBe(true);
  expect([iced(boss, now), boss.spellSlowMult, boss.crackedUntil! > now]).toEqual([false, 0.45, true]);
  pass(4000);
  expect(freezeMob(boss, now, 4000)).toBe(false);
  expect(freezeMob(boss, now, 4000, true) && iced(boss, now)).toBe(true);
});

it('what is wet freezes at once and does not burn', () => {
  const a = husk(0);
  touch(a, 'water', world);
  expect(touch(a, 'fire', world)).toBe('steam');
  expect(burning(a, now)).toBe(false);
  touch(a, 'water', world);
  expect(touch(a, 'frost', world, 'player', 0.2)).toBe('ice');
  expect(iced(a, now)).toBe(true);
});

it('a wet pack under a stream of fire steams once each, and then burns', () => {
  const pack = [0, 1.5, 3].map((x) => husk(x, 0, { health: 5000 }));
  for (const m of pack) touch(m, 'water', world);
  for (let i = 0; i < 27; i++) { for (const m of pack) touch(m, 'fire', world, 'player', 0.4); pass(110); }
  expect(seen('steam')).toBe(3);
  expect(pack.every((m) => burning(m, now))).toBe(true);
});

it('a break uses up what it bursts, reaches what is near, and sets off the next one that holds the same', () => {
  const row = [0, 6, 12, 18].map((x) => husk(x, 0, { health: 5000 }));
  for (const m of row) touch(m, 'storm', world);
  expect(burst(row[0], world, { x: 1, z: 0 })).toEqual(['burst:storm']);
  pass(1000);
  expect(seen('burst:storm')).toBe(4);
  expect(row.every((m) => !charged(m, now))).toBe(true);
  expect(burst(row[0], world, { x: 1, z: 0 })).toEqual([]);
});

it('grown by blows it reaches farther', () => {
  const small = husk(0), edge = husk(4.8);
  touch(small, 'fire', world);
  burst(small, world, { x: 1, z: 0 });
  pass(300);
  expect(edge.health).toBe(100);
  const big = husk(0.1);
  touch(big, 'fire', world);
  for (let i = 0; i < 5; i++) { struck(big, world); pass(120); }
  expect(sizeOf(big)).toBe(3);
  burst(big, world, { x: 1, z: 0 });
  pass(300);
  expect(edge.health).toBeLessThan(100);
});

it('ice holds a charge: one break gives shards and lightning', () => {
  const a = husk(0), b = husk(3);
  touch(a, 'storm', world);
  touch(a, 'frost', world); touch(a, 'frost', world);
  expect(burst(a, world, { x: 1, z: 0 })).toEqual(['burst:frost', 'burst:storm']);
  pass(400);
  expect(b.health).toBeLessThan(60);
});

it('what hangs, hangs burning, and a break sends it off', () => {
  const a = husk(0);
  touch(a, 'fire', world);
  touch(a, 'void', world);
  expect(hanging(a, now) && burning(a, now)).toBe(true);
  burst(a, world, { x: 0, z: 1 });
  expect(flung).toEqual([a]);
});

it('no state holds a mighty one, and ice and hanging cannot be kept up on anyone', () => {
  const boss = husk(0, 0, { mission: 'bell', warden: true, maxHealth: 900, health: 900 });
  for (let i = 0; i < 12; i++) touch(boss, 'frost', world);
  expect(iced(boss, now)).toBe(false);
  burst(boss, world, { x: 1, z: 0 });
  pass(300);
  expect(boss.health).toBeGreaterThan(700);
  const a = husk(10, 0, { maxHealth: 1400, health: 1400 }); // a late night's Husk is a Husk
  touch(a, 'frost', world);
  expect(iced(a, now)).toBe(true);
  pass(3300);
  expect(iced(a, now)).toBe(false);
  touch(a, 'frost', world); touch(a, 'void', world);
  expect(iced(a, now) || hanging(a, now)).toBe(false);
});

it('an Emberhusk is a fire that walks: storm blows it up, frost puts it out', () => {
  const a = husk(0, 0, { type: 'emberhusk' });
  expect(touch(a, 'storm', world)).toBe('blast');
  const b = husk(30, 0, { type: 'emberhusk' });
  expect(touch(b, 'frost', world)).toBe('steam');
  expect(burning(b, now)).toBe(false);
  expect(touch(b, 'frost', world, 'player', 0.1)).toBe('ice');
});

it('a mighty one cracked by ice reels at the next heavy, though nothing had struck it for a while', () => {
  const boss = husk(0, 0, { elite: 'captain', maxHealth: 900, health: 900 });
  for (let i = 0; i < 5; i++) touch(boss, 'frost', world);
  pass(3000);
  burst(boss, world, { x: 1, z: 0 });
  expect(pressPoise(boss, 40, now)).toBe('broke');
});

it('an Emberhusk does not burn its own pack to death, and a body on fire lights whom it brushes', () => {
  const ember = husk(0, 0, { type: 'emberhusk' }), mate = husk(1), lit = husk(30), near = husk(31);
  touch(lit, 'fire', world);
  for (let i = 0; i < 20; i++) { smoulder(ember, world, 0.2); smoulder(lit, world, 0.2); pass(200); }
  expect([burning(mate, now), mate.health]).toEqual([false, 100]);
  expect(burning(near, now)).toBe(true);
});

it('one that catches from a friend\'s fire is wounded here, for the friend\'s own screen counts only what they lit', () => {
  const lit = husk(0), near = husk(1);
  touch(lit, 'fire', world, 'friend');
  for (let i = 0; i < 20; i++) { for (const e of [lit, near]) smoulder(e, world, 0.2); pass(200); }
  expect([lit.health, burning(near, now)]).toEqual([100, true]);
  expect(near.health).toBeLessThan(100);
});

it('the player\'s fire on one the world had lit makes it theirs, so the kill is too', () => {
  const by: string[] = [], told: World = { ...world, hurt: (_e, _d, how) => { by.push(how.by); } };
  const e = husk(0);
  touch(e, 'fire', told, 'world');
  smoulder(e, told, 0.2);
  touch(e, 'fire', told, 'player');
  smoulder(e, told, 0.2);
  expect(by).toEqual(['world', 'player']);
});

it('what burns lights whom it brushes against, and with a friend in the world only where it is run', () => {
  const a = husk(0), b = husk(1);
  touch(a, 'fire', world);
  touch(b, 'storm', world);
  const before = b.health;
  a.remote = true;
  for (let i = 0; i < 15; i++) { smoulder(a, world, 0.2); pass(200); }
  expect([charged(b, now), b.health]).toEqual([true, before]);
  a.remote = undefined;
  for (let i = 0; i < 15; i++) { smoulder(a, world, 0.2); pass(200); }
  expect(seen('blast')).toBe(1);
});
