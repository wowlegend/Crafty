import { beforeEach, describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { waveOf } from './rules.ts';
import { makeRift, type Stage } from './run.ts';
import { useGameStore } from '../../store/useGameStore.jsx';
import { setFriends } from '../../net/players.ts';
import { act } from '../../net/role.ts';
import { pictures } from '../../arms/armsWorld.ts';
import { GameMethods } from '../../GameMethods.ts';

const mobs: { id: number; position: { x: number; y: number; z: number } }[] = [];
let t = 1000, id = 0;
const card = () => useGameStore.getState().missionCard;
const run = makeRift({ getState: useGameStore.getState, setState: useGameStore.setState, sites: () => ({ rift: { x: 0, z: 0, floor: 98, turn: 0 } }), mobs: () => mobs, remove: (e: never) => mobs.splice(mobs.indexOf(e), 1), now: () => t } as never);
const pass = (ms: number) => { for (let k = 0; k < ms; k += 250) { t += 250; run.tick(); } };
/** Fell whatever comes until the wave that is on has fallen. */
const fight = () => { for (let i = 0; i < 400 && run.record().run?.phase === 'fight'; i++) { pass(250); mobs.length = 0; } };
const stage = { camera: null, world: {}, body: null, dt: 0.016 } as unknown as Stage;

beforeEach(() => {
  mobs.length = 0;
  useGameStore.setState({
    missions: {}, isAlive: true, missionHere: 'rift', missionCard: null, playerPosition: { x: 0, y: 99.8, z: 8 },
    spawnMob: (x: number, z: number, type: string, y: number) => { const e = { id: ++id, mission: 'rift', health: 50, maxHealth: 50, type, position: { x, y: y + 0.5, z } }; mobs.push(e); return e.id; },
  } as never);
  setFriends([]);
  run.reset();
});

describe('the card at the end of a run', () => {
  it('names the wave the screen said they were in, and a record by the wave beaten', () => {
    run.use();
    pass(3000);
    expect(run.view()?.wave).toBe(1);
    run.catches('mob:1');
    expect(card()).toMatchObject({ id: 'mission.rift.card.fell', vars: { wave: 1, best: 0 } });
    run.reset();
    run.use();
    fight(); pass(500);
    act('missions.rift.ready');
    pass(4000);
    expect(run.view()?.wave).toBe(2);
    run.catches('mob:1');
    expect(card()).toMatchObject({ id: 'mission.rift.card.best', vars: { wave: 1, best: 1 } });
  });
});

it('waits for a friend who took a power in the middle of the fight to choose again once the wave has fallen', () => {
  const friend = { id: 2, self: false, x: 3, y: 99.8, z: 8, alive: true };
  run.use();
  fight(); pass(500);
  act('missions.rift.ready');
  pass(3000);
  expect(run.record().run).toMatchObject({ wave: 2, phase: 'fight' });
  setFriends([friend]);
  pass(1000);
  act('missions.rift.ready', null, friend); // the stone that stands there for whoever comes late
  fight(); pass(500);
  act('missions.rift.ready');
  pass(4000);
  expect(run.record().run).toMatchObject({ wave: 2, phase: 'rest' });
  act('missions.rift.ready', null, friend);
  pass(3000);
  expect(run.record().run).toMatchObject({ wave: 3, phase: 'fight' });
});

it('counts all of a wave as left from the moment it is called', () => {
  run.use();
  fight(); pass(500);
  act('missions.rift.ready');
  const counts = new Set<number>(), all = waveOf(2).foes.length;
  for (let i = 0; i < 20; i++) { pass(250); if (run.view()?.phase === 'fight') counts.add(run.view()!.left); }
  expect([mobs.length > 0, ...counts]).toEqual([true, all]);
});

it('shows a monster coming out of the rock once, however many came before and after it', () => {
  GameMethods.damageMob = (() => null) as never;
  run.use();
  pass(3000);
  pictures.length = 0;
  run.frame(stage);
  const up = [...mobs];
  expect([up.length > 0, pictures.length]).toEqual([true, up.length * 2]);
  for (let i = 0; i < 201; i++) { mobs.push({ ...up[0], id: 10_000 + i }); run.frame(stage); mobs.pop(); }
  pictures.length = 0;
  run.tick();
  run.frame(stage);
  expect(pictures.length).toBe(0);
});

it('keeps the run of whoever flies over the island and out past its rim, and ends that of whoever goes over the edge', () => {
  const at = (x: number, h: number) => { useGameStore.setState({ playerPosition: { x, y: 98 + h, z: 0 } }); pass(1500); return run.view()?.wave ?? null; };
  run.use();
  pass(3000);
  expect([at(0, 43), at(31, 12), at(12, 1.7)]).toEqual([1, 1, 1]);
  expect([at(31, -4), card()?.id]).toEqual([null, 'mission.rift.card.left']);
});

it('begins a run at a blow that meets the burning heart, and not at one struck past it', () => {
  const at = new Vector3(0, 99.8, 4);
  expect([run.swing(at, new Vector3(0, 0, 1)), run.record().run]).toEqual([false, null]);
  expect(run.swing(at, new Vector3(0, 0, -1))).toBe(true);
  expect(run.record().run).toMatchObject({ wave: 1 });
});

it('is as strong as those who are up there, wherever the host is: a mean one\'s health, and a beginner\'s blows', () => {
  const weigh = (host: { level: number; z: number }, friend: number) => {
    const made: { health: number; damage: number }[] = [];
    useGameStore.setState({ level: host.level, maxHealth: 150 + host.level * 20, missions: {}, playerPosition: { x: 0, y: 99.8, z: host.z }, spawnMob: ((_x: number, _z: number, _type: string, _y: number, { tag }: { tag: { health: number; damage: number } }) => { made.push(tag); return ++id; }) } as never);
    run.reset();
    setFriends([{ id: 2, self: false, x: 3, y: 99.8, z: 8, alive: true, level: friend }]);
    act('missions.rift.wake', null, { id: 2, x: 3, y: 99.8, z: 8 });
    pass(2000);
    return { health: made[0].health, damage: made[0].damage };
  };
  const away = weigh({ level: 25, z: 500 }, 3), both = weigh({ level: 25, z: 8 }, 3);
  expect(away).toEqual(weigh({ level: 1, z: 500 }, 3));
  expect(both.damage).toBe(away.damage);
  expect(both.health).toBeGreaterThan(away.health * 1.5);
  useGameStore.setState({ level: 1 });
});

it('gives a power to whoever runs into the stone they look at, and none to one who looks another way, or runs on as the wave falls and the stones rise', () => {
  const RUN_MPS = 14;
  /** Straight on at a run, from the middle of the lip's side to past the stone before them. */
  const looks = (z: number) => useGameStore.setState({ gameCamera: { matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, z, 0, 0, 0, 0, 1] } } } as never);
  const through = () => { for (let z = 14; z > 2; z -= RUN_MPS / 60) { t += 1000 / 60; useGameStore.setState({ playerPosition: { x: 0, y: 99.8, z } }); run.frame({ ...stage, dt: 1 / 60 }); } };
  run.use();
  useGameStore.setState({ playerPosition: { x: 0, y: 99.8, z: 14 } });
  fight();
  expect(run.offers().map((o) => [Math.round(o.x), Math.round(o.z)])).toContainEqual([0, 8]);
  through();
  expect(run.offers()).toHaveLength(3);
  t += 1000;
  looks(-1);
  through();
  expect(run.offers()).toHaveLength(3);
  looks(1);
  through();
  expect([run.offers().length, Object.keys(run.view()!.boons).length]).toEqual([0, 1]);
  useGameStore.setState({ gameCamera: null } as never);
});

it('fells whoever a friend throws off the edge while the host is at home, so that the wave can end', () => {
  const felled: unknown[] = [];
  GameMethods.damageMob = ((e: unknown) => { felled.push(e); return null; }) as never;
  useGameStore.setState({ playerPosition: { x: 0, y: 30, z: 500 } } as never);
  setFriends([{ id: 2, self: false, x: 3, y: 99.8, z: 8, alive: true }]);
  act('missions.rift.wake', null, { id: 2, x: 3, y: 99.8, z: 8 });
  pass(3000);
  mobs[0].position = { x: 31, y: 97, z: 0 };
  run.frame(stage);
  expect(felled).toEqual([mobs[0].id]);
});

it('sets a great one that went over the edge back on the rock, where it can be fought', () => {
  const felled: unknown[] = [];
  GameMethods.damageMob = ((e: unknown) => { felled.push(e); return null; }) as never;
  act('missions.rift.wake', null, { id: 1, x: 3, y: 99.8, z: 8 });
  pass(3000);
  const great = mobs[0], at = { x: 31, y: 70, z: 0, set(x: number, y: number, z: number) { Object.assign(at, { x, y, z }); } };
  Object.assign(great, { missionBoss: true, position: at });
  run.frame(stage);
  expect([felled.length, Math.hypot(at.x, at.z) < 22, at.y > 95]).toEqual([0, true, true]);
});
