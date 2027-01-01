// The last shape of a creature under its player, in the running store: offered beside it and by no other, carried along, and set down.
import { afterEach, expect, it, vi } from 'vitest';
import { advance } from '../game/clock.ts';
import { actNear, talkToNearest } from '../input/talk.ts';
import { GameMethods } from '../GameMethods.ts';
import { EYE_HEIGHT_M } from '../combat/swingOrigin.ts';
import { alliesQuery, ecs } from '../ecs/world.ts';
import { CREATURES, registerCreatureTypes } from '../game/creatures.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { adoptCreature } from '../world/squadPersistence.ts';
import { makeMissions } from '../missions/missions.ts';
import { sitesHere } from '../missions/ward.ts';
import { climbOffer, climbOn } from './creatureRide.ts';
import { MOUNTS, RIDDEN, carries } from './mounts.ts';
import { petOffer, touchPet } from './petBrain.ts';
import { dismount, rideNow, riding } from './ride.ts';

registerCreatureTypes();
/** The talk key and what its button says, as the game asks for them. */
const talk = makeMissions({ getState: useGameStore.getState, setState: useGameStore.setState, methods: {}, sites: sitesHere, mobs: () => [], remove() {}, now: () => 0, deny() {} } as never).door;
advance(1, 1, false, 1); // the clock stands still: on a slow machine they have stood by it long enough to pat it first
const eye = { x: 0, y: 52 + 0.9 + EYE_HEIGHT_M, z: 0 }, camera = { position: eye, matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] } };
useGameStore.setState({ isAlive: true, playerPosition: eye, gameCamera: camera, fightSize: 0, coach: null, shipState: null, playSpatialSound: vi.fn(), addNotification: vi.fn(), treasureChestsList: [] } as never);
/** The world's clock goes by hand here: who stands by a beast for half a second is offered a pat first, and a busy machine took that long between two lines. */
let wall = 1e6;
const waits = (ms: number) => { for (let i = 0; i < ms; i += 50) { wall += 50; advance(wall, wall, false, 1); } };
waits(50);
const beside = (type: string) => adoptCreature(useGameStore, { type }, { x: 0, y: 52.5, z: -1.8 })!;
afterEach(() => { dismount(); for (const a of [...alliesQuery.entities]) ecs.remove(a); useGameStore.setState({ fightSize: 0 }); });

it('the last shape and the great ones carry, but for the one that is all rings; a young one does not', () => {
  for (const c of Object.values(CREATURES)) expect(carries(c.id), c.id).toBe((c.legend || !c.evolvesTo) && c.id !== 'orrery');
  expect([...RIDDEN].sort()).toEqual(Object.keys(MOUNTS).sort());
  beside('rimelet');
  expect(climbOffer()).toBe(null);
});

it('it goes under its rider, and the same key sets them down', () => {
  const lynx = beside('glacimane');
  useGameStore.setState({ fightSize: 1 });
  expect(climbOffer()).toBe(null); // no saddle in the middle of a fight
  useGameStore.setState({ fightSize: 0 });
  expect(talk.offer!()).toBe('act.climb');
  expect(talk.use!()).toBe(true);
  expect(riding()).toBe('glacimane');
  expect(climbOffer()).toBe(null);
  eye.x = 7;
  lynx.carries!(camera as never);
  expect(Math.hypot(lynx.position.x - 7, lynx.position.z)).toBeCloseTo(Math.abs(MOUNTS.glacimane.back), 3);
  expect(lynx.position.y).toBeCloseTo(52.5 - rideNow().eye, 3);
  expect(petOffer()).toBe('act.dismount');
  expect(touchPet()).toBe(true);
  expect([riding(), lynx.carries]).toEqual([null, null]);
  eye.x = 0;
});

it('one that leaves the squad leaves nobody in the air', () => {
  const deer = beside('astralope');
  climbOn();
  ecs.remove(deer);
  expect(riding()).toBe(null);
});

it('once they stand by it, it is patted first, and the same key then takes them up; after that it carries them at once', () => {
  const S = useGameStore.getState;
  GameMethods.mission = talk as never;
  waits(50);
  eye.x = 3; // a step ago they stood elsewhere
  const newt = adoptCreature(useGameStore, { type: 'calderox' }, { x: 3, y: 52.5, z: -2.2 })!;
  newt.givenName = 'Smudge';
  expect(actNear(S())?.act, 'whoever has only just come to it means to ride').toBe('climb');
  waits(600);
  expect(actNear(S())).toMatchObject({ act: 'mate', line: 'act.mate', called: 'Smudge' });
  expect([talkToNearest(S()), riding(), (newt.happyUntil ?? 0) > wall - 1e6]).toEqual(['mission', null, true]);
  expect(actNear(S())?.act).toBe('climb');
  expect([talkToNearest(S()), riding()]).toEqual(['mission', 'calderox']);
  dismount();
  newt.position.set(3, 52.5, -2.2);
  waits(120_000);
  expect(actNear(S())?.act).toBe('climb');
  eye.x = 0;
  GameMethods.mission = undefined as never;
});

it('a neighbour they look at is who they mean, whatever stands nearer to one side', () => {
  const mara = ecs.add({ id: 9001, type: 'villager', isMob: true, health: 10, role: 'smith', position: { x: 0, y: 52.5, z: -3 } } as never), newt = beside('calderox');
  for (const far of [1.2, 1.7, 2.2]) for (const deg of [5, 15, 30, 43]) {
    newt.position.set(Math.sin(deg * Math.PI / 180) * far, 52.5, -Math.cos(deg * Math.PI / 180) * far);
    expect(climbOffer(), `${far} m off, ${deg} degrees`).toBe(null);
  }
  ecs.remove(mara);
});
