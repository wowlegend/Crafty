// The lords in the running world: somebody is always coming, what a win pays and leaves, what a loss brings back, and what the Hearth's flame decides.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { ecs, mobsQuery } from '../../ecs/world.ts';
import type { Mob } from '../../ecs/entity.ts';
import { GameMethods } from '../../GameMethods.ts';
import { EVENTS, on } from '../../game/eventBus.ts';
import { useGameStore } from '../../store/useGameStore.jsx';
import { mobEntity } from '../../game/mobTypes.ts';
import { registerCreatureTypes } from '../../game/creatures.ts';
import { setActive } from '../../input/inputState.ts';
import { snareTakes } from '../../game/allegiance.ts';
import { createMobSync } from '../../net/mobSync.ts';
import type { PackedMob } from '../../net/messages.ts';
import type { Player } from '../../net/players.ts';
import { SETS, SET_OF_BODY } from '../../game/sets.ts';
import { book, comingIn, giftOf, installLords, moment } from './run.ts';
import { forgetFight, lampsUp, lordsUp } from './fight.ts';
import type { BodyId, Nature } from './rules.ts';
import type { NightLord } from '../siegeRun.ts';

registerCreatureTypes();
const s = () => useGameStore.getState();
const might = { hit: 1, hold: 1 };
let id = 7000, night: NightLord;
const door = { adopt: vi.fn(), lose: vi.fn() };
const go = (ms: number) => vi.advanceTimersByTime(ms);
/** It comes, `x` metres from the player's feet. */
function comes(x = 8): Mob {
  const kind = night.who(s().nightCount)!, e = ecs.add({ ...mobEntity(kind, ++id, new THREE.Vector3(60 + x, 51.5, 0), 0), siegeRole: 'captain', ...night.tag() } as never) as Mob;
  night.stand(e, s().nightCount, might);
  go(600);
  return e;
}

// One page has one night (night/night.ts), so there is one for all of these.
beforeEach(() => {
  vi.useFakeTimers();
  go(5000);
  useGameStore.setState(useGameStore.getInitialState(), true);
  useGameStore.setState({ worldSeed: 11, isAlive: true, gameStarted: true, isDay: true, nightCount: 0, gameTime: 100, hearthLit: true, hearthFlame: 1, playerHealth: 100, playerPosition: { x: 60, y: 52.5, z: 0 }, getMobFloor: () => 51,
    addNotification: vi.fn(), addCoins: vi.fn(), grantXP: vi.fn(), damagePlayer: vi.fn() } as never);
  GameMethods.spawnLootDrop = vi.fn(); GameMethods.takeRelic = vi.fn() as never;
  forgetFight();
  door.lose.mockClear();
  Object.assign(moment, { lord: null, end: '', at: -Infinity });
  setActive(true);
  night = installLords();
  night.bind(door);
  go(1000);
});
afterEach(() => { vi.clearAllTimers(); for (const e of [...mobsQuery.entities]) ecs.remove(e); vi.useRealTimers(); });
const falls = () => useGameStore.setState({ isDay: false, nightCount: s().nightCount + 1, gameTime: 700 });

describe('who comes', () => {
  it('is settled at once, and on the first day the fire shows nobody yet', () => {
    expect(book().coming).toMatchObject({ night: 1, beat: 0 });
    expect(comingIn(s())).toBeNull();
    falls();
    expect(comingIn(s())).toEqual(book().coming);
    expect(night.who(1)).toBe(book().coming!.type);
    expect(night.who(2)).toBeNull();
  });

  it('comes up on open ground in sight of the player, and where there is none comes as the rest do', () => {
    const at = night.where!({ x: 60, z: 0 })!;
    expect(Math.hypot(at.x - 60, at.z)).toBeCloseTo(13);
    GameMethods.wallBetween = (_a, b) => (b.x > 55 ? 1 : null); // a wall on every side but the west
    expect(night.where!({ x: 60, z: 0 })!.x).toBeLessThan(55);
    GameMethods.wallBetween = () => 1;
    expect(night.where!({ x: 60, z: 0 })).toBeNull();
    delete GameMethods.wallBetween;
  });

  it('is told once as the dusk nears', () => {
    useGameStore.setState({ gameTime: 560 });
    go(4000);
    expect(s().addNotification).toHaveBeenCalledTimes(1);
  });
});

describe('beaten', () => {
  it('it leaves its stone, one gift of its own nature and coins, and the next is settled', () => {
    falls();
    const was = book().coming!, e = comes();
    expect(e.health).toBeGreaterThan(1000);
    e.health = 0; e.dyingUntil = 1;
    const paid: string[] = [], deaf = on(EVENTS.tookPart, (boss) => { paid.push(boss); });
    expect(night.fell(e)).toBe(true);
    ecs.remove(e);
    go(600);
    deaf();
    expect(paid, 'a wonder for whoever was there').toEqual(['lord']);
    expect(book().marks).toEqual([{ name: was.name, natures: was.natures, night: 1, beat: 0 }]);
    expect(GameMethods.takeRelic).toHaveBeenCalledTimes(1);
    expect(GameMethods.takeRelic).toHaveBeenCalledWith(giftOf(was.natures[0]));
    expect(s().addCoins).toHaveBeenCalled();
    // A piece of what it was falls out of it, and bears its name.
    const [piece] = vi.mocked(GameMethods.spawnLootDrop!).mock.calls[0];
    expect(piece).toBe(SETS[SET_OF_BODY[was.type]][0]);
    expect(s().trophies).toEqual({ [piece]: [...was.name, 1] });
    expect(book().coming).toMatchObject({ night: 2, beat: 0 });
    expect(moment.end).toBe('won');
  });

  it('leaves a weapon as strong as the step of the dark that was picked, and none without one', () => {
    for (const step of [0, 6]) {
      const drop = GameMethods.dropCrate = vi.fn();
      useGameStore.setState({ dark: { step, open: 6, held: [] } });
      falls();
      const e = comes();
      e.health = 0; e.dyingUntil = 1;
      night.fell(e);
      ecs.remove(e);
      go(600);
      if (step) expect(drop).toHaveBeenCalledExactlyOnceWith(expect.anything(), expect.any(Number), 'lord', { least: 'rare', plus: 6 }); else expect(drop).not.toHaveBeenCalled();
      useGameStore.setState({ isDay: true });
      go(1000);
    }
    delete GameMethods.dropCrate;
  });

  it('one that is in two is not beaten till both are', () => {
    useGameStore.setState({ lords: { coming: { ...book().coming!, natures: ['many'], type: 'spider' }, marks: [], tally: {} } });
    falls();
    const e = comes(), half = comes(9);
    e.health = 0;
    expect(night.fell(e)).toBe(false);
    half.health = 0;
    expect(night.fell(half)).toBe(true);
  });
});

describe('when it wins', () => {
  it('by the player\'s fall: the night ends, and it comes back with one nature more and its deed remembered', () => {
    falls();
    const was = book().coming!;
    comes();
    useGameStore.setState({ isAlive: false });
    go(600);
    expect(door.lose).toHaveBeenCalledTimes(1);
    expect(book().marks).toEqual([]);
    expect(book().coming).toMatchObject({ name: was.name, type: was.type, night: 2, beat: 1, how: 'fell' });
    expect(book().coming!.natures.length).toBe(was.natures.length + 1);
    go(2000);
    expect(moment.end).toBe('lost');
  });

  it('by the Hearth\'s flame gone out', () => {
    falls();
    comes();
    useGameStore.setState({ hearthFlame: 0 });
    go(13_000);
    expect(book().coming).toMatchObject({ beat: 1, how: 'fire' });
  });

  it('but the fire gone out takes it from nobody who is at blows with it', () => {
    falls();
    const e = comes(), night1 = book().coming!.night;
    useGameStore.setState({ hearthFlame: 0 });
    for (let i = 0; i < 6; i++) { e.health -= 1; go(5000); expect(door.lose, 'it was gone in the middle of the fight').not.toHaveBeenCalled(); }
    e.health = 0;
    night.fell(e); ecs.remove(e);
    go(600);
    expect(book().marks.at(-1)).toMatchObject({ night: night1 });
    expect(s().dark.held, 'a night with the fire out is not one that was held').toEqual([]);
  });

  it('beating it then pays twice', () => {
    const lord = { ...book().coming!, natures: ['stone', 'digging'] as const, beat: 1, how: 'fell' as const, type: 'geodolith' as const };
    useGameStore.setState({ lords: { coming: lord, marks: [], tally: {} } as never });
    falls();
    const e = comes();
    e.health = 0;
    night.fell(e); ecs.remove(e);
    go(600);
    expect(GameMethods.takeRelic).toHaveBeenCalledTimes(2);
    expect(vi.mocked(GameMethods.spawnLootDrop!).mock.calls.map(([i]) => i)).toEqual(SETS.pale.slice(0, 2));
  });
});

/** One of these on a night of its own, with the door that stands what it brings (systems/spawnMob.ts). */
const oneOf = (natures: Nature[], type: BodyId) => {
  useGameStore.setState({ lords: { coming: { ...book().coming!, natures, type }, marks: [], tally: {} },
    spawnMob: ((x: number, z: number, kind: string, _y: null, o: { tag: object; onAdd?: (m: Mob) => void }) => { const m = ecs.add({ ...mobEntity(kind, ++id, new THREE.Vector3(x, 51.5, z), 0), ...o.tag } as never) as Mob; o.onAdd?.(m); return m.id; }) as never });
  falls();
  return comes();
};

it('one that has drunk and falls in two takes nothing from the fire by it, and what either half drinks then it pays for', () => {
  const e = oneOf(['many', 'thirsting'], 'spider');
  go(1000);
  e.missionSips = 1; go(500);
  expect(s().hearthFlame).toBe(0.75);
  e.missionPart = 1; e.missionHalves = 1; go(1000); // as fight.ts splits leaves it
  const [, half] = lordsUp();
  expect(half).toMatchObject({ missionHalves: 0, missionSips: 0 }); // a friend's page may count on in what is there
  expect(s().hearthFlame).toBe(0.75);
  half.missionSips = 1; go(500);
  expect(s().hearthFlame).toBe(0.5);
  e.health = 0; ecs.remove(e);
  half.missionSips = 2; go(500);
  expect(s().hearthFlame).toBe(0.25);
});

describe('the Tethered\'s dark lamps', () => {
  const tethered = () => oneOf(['tethered'], 'pyrehorn');

  it('are not heard to go out before there is one, and then each is', () => {
    const play = vi.fn(), out = () => play.mock.calls.filter(([name]) => name === 'lampOut').length;
    useGameStore.setState({ playSpatialSound: play });
    const e = tethered(); go(2000);
    expect([out(), e.missionLamps]).toEqual([0, 3]);
    ecs.remove(lampsUp()[0]); go(300);
    expect([out(), e.missionLamps]).toEqual([1, 2]);
  });

  it('are told to a friend, who has to put them out as well', () => {
    tethered(); go(2000);
    const told: PackedMob[] = [], who = (n: number) => ({ id: n, x: 60, y: 52.5, z: n, alive: true }) as Player;
    createMobSync({ host: true, self: () => 0, send: (_to, msg) => { if (msg.t === 'mob') told.push(msg.m); }, friends: () => [who(1)], everyone: () => [who(0), who(1)], mends: () => false }).roll();
    expect(told.map((m) => (m.f as Partial<Mob>).missionLamp).filter(Boolean)).toEqual([1, 2, 3]);
  });

  it('are three again when it comes a second time in a night, though it was lost with no fall', () => {
    const e = tethered(); go(2000);
    ecs.remove(e); go(1000);
    comes(); go(2000);
    expect(lampsUp()).toHaveLength(3);
  });

  it('are nobody\'s to bind, however dim', () => {
    tethered(); go(2000);
    const [lamp] = lampsUp();
    lamp.health = 1;
    expect(snareTakes(lamp)).toBe(false);
  });
});
