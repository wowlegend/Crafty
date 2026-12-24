import { beforeEach, describe, expect, it } from 'vitest';
import { waveOf } from './rules.ts';
import { makeRift } from './run.ts';
import { useGameStore } from '../../store/useGameStore.jsx';
import { setFriends } from '../../net/players.ts';
import { act } from '../../net/role.ts';

const mobs: { id: number; position: { x: number; y: number; z: number } }[] = [];
let t = 1000, id = 0;
const card = () => useGameStore.getState().missionCard;
const run = makeRift({ getState: useGameStore.getState, setState: useGameStore.setState, sites: () => ({ rift: { x: 0, z: 0, floor: 98, turn: 0 } }), mobs: () => mobs, remove: (e: never) => mobs.splice(mobs.indexOf(e), 1), now: () => t } as never);
const pass = (ms: number) => { for (let k = 0; k < ms; k += 250) { t += 250; run.tick(); } };
/** Fell whatever comes until the wave that is on has fallen. */
const fight = () => { for (let i = 0; i < 400 && run.record().run?.phase === 'fight'; i++) { pass(250); mobs.length = 0; } };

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
    run.catches();
    expect(card()).toMatchObject({ id: 'mission.rift.card.fell', vars: { wave: 1, best: 0 } });
    run.reset();
    run.use();
    fight(); pass(500);
    act('missions.rift.ready');
    pass(4000);
    expect(run.view()?.wave).toBe(2);
    run.catches();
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
