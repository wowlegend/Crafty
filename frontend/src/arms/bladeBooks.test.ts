// The player's own blade and the powers (powers/moments.ts): one swing is one blow for them, from the moment its edge goes live until
// it has gone through everyone.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import type { Mob } from '../ecs/entity.ts';
import { ecs, mobsQuery } from '../ecs/world.ts';
import type { Move } from '../fight/types.ts';
import { GameMethods } from '../GameMethods.ts';
import { mobEntity } from '../game/mobTypes.ts';
import { worldNow } from '../game/worldClock.ts';
import * as moments from '../powers/moments.ts';
import { clearStage } from '../powers/stage.ts';
import { burning } from '../powers/states.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { marks } from '../fight/numbers.ts';
import { bossCombat } from '../game/bossCombat.ts';
import { company } from '../net/company.ts';
import { pictures } from './armsWorld.ts';
import { damageBy } from './bladeBooks.ts';

const body = { current: { translation: () => ({ x: 0, y: 1, z: 0 }) } };
const books = damageBy(body as never, (_d: unknown, r: number) => r);
const way = { x: 0, y: 0, z: -1 };
const heavy = { clip: 'charged', held: 1, live: [[100, 200]], edge: [0, 1], path: [[0, 0, 1, 0, 1, 0, 0], [300, 0, 1, 0, -1, 0, 0]], blow: { least: 'stagger', damage: 2, dir: way } } as unknown as Move;
const light = { clip: 'light1', live: [[100, 200]], edge: [0, 1], path: [[0, 0, 1, 0, 1, 0, 0], [300, 0, 1, 0, -1, 0, 0]], blow: { damage: 1, dir: way } } as unknown as Move;
let calls: string[] = [];
let id = 0;
const husk = (z: number): Mob => ecs.add(mobEntity('zombie', ++id, new THREE.Vector3(0, 1, z)));

beforeEach(() => {
  calls = [];
  useGameStore.setState({ playerRigidBodyRef: body as never, gameCamera: { getWorldDirection: (v: THREE.Vector3) => v.set(0, 0, -1), position: new THREE.Vector3(0, 1.6, 0), rotation: { y: 0 } } as never, bossActive: false });
  GameMethods.damageMob = ((mob: number, damage: number) => { const e = mobsQuery.entities.find((m) => m.id === mob); if (e) e.health -= damage; return e ?? null; }) as never;
  GameMethods.powers = { ...moments, body: () => null,
    done: (landed: boolean) => { calls.push(`done ${landed}`); moments.done(landed); } } as never;
});
afterEach(() => { for (const e of [...mobsQuery.entities]) ecs.remove(e); clearStage(); delete GameMethods.damageMob; delete GameMethods.powers; });

it('a heavy breaks what a body holds, on each one the blade goes through', () => {
  const both = [husk(-1.5), husk(-2)];
  for (const e of both) { e.health = e.maxHealth = 1e4; e.burnUntil = worldNow() + 5000; }
  expect(books.swung(heavy)).toBe(false);
  for (const e of both) books.hurt(e, 1, { ...heavy.blow, dir: way } as never, heavy);
  expect(both.map((e) => burning(e, worldNow()))).toEqual([false, false]);
  expect(calls).toEqual([]);
  books.over();
  expect(calls).toEqual(['done true']);
});

it('a swing that meets nobody is over too, and says so once', () => {
  books.swung(light);
  books.over();
  books.over();
  expect(calls).toEqual(['done false']);
});

it('a blow that slides off a guardian\'s crust has met something', () => {
  GameMethods.damageMob = (() => null) as never;
  const e = Object.assign(husk(-1.5), { crusted: true });
  books.swung(heavy);
  expect(books.hurt(e, 1, { ...heavy.blow, dir: way } as never, heavy)).toBe('immune');
  books.over();
  expect(calls).toEqual(['done true']);
});

it('a blow that a rune takes for its own goes through nobody besides', () => {
  GameMethods.powers = { down: () => true, body: () => null, done: () => calls.push('done') } as never;
  expect(books.swung(heavy)).toBe(true);
  books.over();
  expect(calls).toEqual([]);
});

it('kills whom it leaves nothing, on a friend\'s page too, where the last of it is their host\'s to take', () => {
  GameMethods.damageMob = ((mob: number, damage: number) => { const e = mobsQuery.entities.find((m) => m.id === mob)!; e.health = Math.max(e.remote ? 1 : 0, e.health - damage); return e; }) as never;
  const answers = [false, true].map((remote) => [1e4, 1.5].map((health) => {
    const e = Object.assign(husk(-1.5), { health, maxHealth: 1e4, remote });
    books.swung(light);
    const answer = books.hurt(e, 1, { ...light.blow, dir: way } as never, light);
    books.over();
    return answer;
  }));
  expect(answers).toEqual([[null, 'killed'], [null, 'killed']]);
});

it('the Echo Bell rings a heavy again once, however many it meets, and no light blow', () => {
  vi.useFakeTimers({ toFake: ['setTimeout'] });
  const { equipment } = useGameStore.getState(), both = [husk(-1.5), husk(-2)], rung: number[] = [];
  useGameStore.setState({ equipment: { ...equipment, weapon: 'Militia Sword', relic: 'Echo Bell' } } as never);
  for (const move of [light, heavy]) {
    pictures.length = 0;
    books.swung(move);
    for (const e of both) books.hurt(e, 1, { ...move.blow, dir: way } as never, move);
    books.over();
    vi.advanceTimersByTime(500);
    rung.push(pictures.filter((p) => p.kind === 'quake').length);
  }
  useGameStore.setState({ equipment }); pictures.length = 0;
  vi.useRealTimers();
  expect(rung).toEqual([0, 1]);
});

it('what the blade takes off the dragon is shown, on a friend\'s page too, where its health is not counted', () => {
  const shown: number[] = [];
  Object.assign(bossCombat, { active: true, health: 500 });
  for (const role of ['solo', 'guest'] as const) {
    company.role = role; marks.length = 0;
    useGameStore.setState({ bossActive: true, bossHealth: 500, getBossPosition: () => [0, 1, -2], damageBoss: (n: number) => { if (role === 'solo') useGameStore.setState({ bossHealth: 500 - n / 9 }); } } as never);
    books.swung(light);
    books.dragon(1, light.blow as never, light);
    shown.push(marks.filter((m) => m.of === bossCombat && m.amount > 0).length);
  }
  company.role = 'solo'; marks.length = 0;
  Object.assign(bossCombat, { active: false, health: 0 });
  useGameStore.setState({ bossActive: false, bossHealth: 0, damageBoss: null, getBossPosition: null } as never);
  expect(shown).toEqual([1, 1]);
});
