import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useGameStore } from '../store/useGameStore.jsx';
import { blightHeartSite } from '../world/blightHeart.js';
import { climateNoise } from '../world/climate.ts';
import { wreckIn, type Wreck } from '../world/wrecks.ts';
import { chestOf } from '../world/wreckHere.ts';
import { setNetRole } from '../net/role.ts';
import { LED_ACTS } from '../net/shared.ts';
import { clearPlayerPoint, setPlayerPoint } from '../game/playerPoint.ts';
import { makeMissions } from './missions.ts';
import { sitesHere } from './ward.ts';
import { actNear, talkToNearest } from '../input/talk.ts';
import { GameMethods } from '../GameMethods.ts';
import { pet, resetPet } from '../pets/petBrain.ts';
import { riding } from '../pets/ride.ts';

const { getState, setState } = useGameStore;
const told = () => (getState().missions?.rematch as { told?: boolean } | undefined)?.told === true;

const missions = makeMissions({ getState, setState, methods: GameMethods, deny() {}, sites: sitesHere, mobs: () => [], remove() {}, now: () => 0 });

describe('the slain dragon\'s stone', () => {
  beforeEach(() => {
    const lair = blightHeartSite();
    setState({ missions: {}, gameWon: true, bossDefeated: true, bossTier: 1, bossActive: false, dragonCalled: false, dragonDying: true,
      endingPending: false, getMobGroundLevel: () => 20, gameCamera: null, playerPosition: { x: lair.x, y: 21, z: lair.z } });
  });
  afterEach(() => setState(useGameStore.getInitialState(), true));

  it('stands, and is spoken of, only once the dragon has died and VICTORY has been seen', () => {
    missions.tick();
    expect(missions.door.stones()).toEqual([]);
    expect(told()).toBe(false);
    setState({ dragonDying: false, endingPending: true });
    missions.tick();
    expect(told()).toBe(false);
    setState({ endingPending: false });
    missions.tick();
    expect(missions.door.stones().map((s) => s.id)).toEqual(['dragon']);
    expect(told()).toBe(true);
  });

  it('is what Talk says and does beside it, the pup at heel or not; a rider is set down first', () => {
    GameMethods.mission = missions.door;
    setState({ dragonDying: false, pup: { stage: 3, name: 'Bolt', kills: 0 } as never });
    missions.tick();
    const { at } = missions.door.stones()[0];
    const eye = { x: at.x + 1, y: at.y + 1.7, z: at.z }, camera = { position: eye, getWorldDirection: (v: { set(x: number, y: number, z: number): unknown }) => v.set(1, 0, 0), matrixWorld: { elements: [0, 0, 0, 0, 0, 0, 0, 0, -1, 0, 0] } };
    setState({ playerPosition: eye, gameCamera: camera as never });
    Object.assign(pet, { placed: true, stage: 3, x: at.x + 3, y: at.y, z: at.z });
    const offered = () => { missions.tick(); return actNear(getState())?.line; };
    expect(offered()).toBe('rematch.ask');
    setState({ callStone: null });
    expect([talkToNearest(getState()), riding()]).toEqual(['mission', 'pup']);
    expect(offered()).toBe('act.dismount');
    talkToNearest(getState());
    expect([riding(), getState().dragonCalled]).toEqual([null, false]);
    expect(offered()).toBe('rematch.ask');
    talkToNearest(getState());
    expect(getState().dragonCalled).toBe(true);
    resetPet();
    delete GameMethods.mission;
  });
});

it('in a world of strangers, whose leader hears nothing of missions, a sunken ship\'s chest is opened all the same: it is each player\'s own', () => {
  let w: Wreck | null = null;
  for (let i = -4; i < 4 && !w; i++) for (let j = -4; j < 4 && !w; j++) w = wreckIn(i, j, climateNoise());
  const c = chestOf(w!), was = getState().coins;
  setState({ missions: {}, travelGear: {}, isAlive: true, gameCamera: null, playerPosition: { x: c.x, y: c.y + 1, z: c.z } });
  setPlayerPoint({ x: c.x, y: c.y + 0.5, z: c.z });
  setNetRole('guest', () => true, new Set(LED_ACTS));
  try {
    for (let k = 0; k < 60; k++) missions.tick();
    expect([missions.door.offer(), missions.door.use(), missions.door.offer(), getState().coins > was]).toEqual(['act.deeps', true, null, true]);
  } finally { setNetRole('solo'); clearPlayerPoint(); setState(useGameStore.getInitialState(), true); }
});
