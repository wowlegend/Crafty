// @vitest-environment jsdom
//
// WHAT A BLOOD MOON PAYS, through the real kill path, the real pickups and the real store: every coin and crate comes out
// of a monster the player had a hand in, each lord's crate reaches the bag whatever happens to it, and a night spent
// hiding pays nothing. The frames are stepped by hand, as in pools-with-lifetimes-gates.
import { describe, it, expect, vi, beforeEach, afterEach, onTestFinished } from 'vitest';
import React from 'react';
import { render, renderHook, act, cleanup } from '@testing-library/react';

const frames = new Set();
const camera = { position: { x: 0, y: 0, z: 0 } };
vi.mock('@react-three/fiber', async (importOriginal) => {
  const real = await importOriginal();
  const R = await import('react');
  return {
    ...real,
    useFrame: (cb) => {
      const ref = R.useRef(cb);
      ref.current = cb;
      R.useEffect(() => {
        const run = (...a) => ref.current(...a);
        frames.add(run);
        return () => { frames.delete(run); };
      }, []);
    },
    useThree: () => ({ camera }),
  };
});
const heard = vi.hoisted(() => ({ coins: 0, pickups: 0, horns: [] }));
vi.mock('../../src/audio/SoundManager', () => ({
  useGameSounds: () => ({ playHit() {}, playPickup() { heard.pickups += 1; }, playWisp() {}, playCoin() { heard.coins += 1; },
    playSiegeHorn() { heard.horns.push('siege'); }, playBloodHorn() { heard.horns.push('blood'); } }),
}));
let clock = 1000;
vi.spyOn(performance, 'now').mockImplementation(() => clock);

import * as THREE from 'three';
import { CombatSystem } from '../../src/systems/CombatSystem.jsx';
import { XPOrbSystem } from '../../src/systems/XPOrbSystem.jsx';
import { LootSystem } from '../../src/systems/LootSystem.jsx';
import { spawnLootDrop } from '../../src/systems/_npcShared.js';
import { spillCoins, dropCrate } from '../../src/night/spoils.ts';
import { ecs, lootDropsQuery, mobsQuery } from '../../src/ecs/world.ts';
import { GameMethods } from '../../src/GameMethods.js';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { EVENTS, emit, on } from '../../src/game/eventBus.js';
import DayNightAudio from '../../src/ui/DayNightAudio.jsx';
import { startBloodPay } from '../../src/night/bloodPay.ts';
import { useSurvivalMode } from '../../src/world/survivalSystem.js';
import { killCoins } from '../../src/game/killCoins.js';
import { tallyOf } from '../../src/night/tally.ts';
import { startDawnPayoff } from '../../src/night/dawnPayoff.js';
import { CRATE } from '../../src/game/crates.js';
import { FIRST_BLOOD_NIGHT } from '../../src/game/bloodMoon.js';
import { PICKUP_CULL_RANGE, PICKUP_LIFETIME_S } from '../../src/game/xpOrbStepper.js';
import { buildSaveData } from '../../src/game/saveSchema.js';

const GROUND = 30;
const coinsQuery = ecs.with('isXPOrb', 'coin');
const S = () => useGameStore.getState();
const bagged = () => S().inventory.blocks[CRATE] || 0;
const lying = () => lootDropsQuery.entities.filter((e) => e.crate);
let said, voices, stop, nextId;

const stand = (x, z) => { Object.assign(camera.position, { x, y: GROUND + 1.7, z }); useGameStore.setState({ playerPosition: { x, y: GROUND + 1, z } }); };
const run = (seconds) => act(() => {
  for (let f = 0; f < seconds * 60; f++) { clock += 1000 / 60; for (const cb of [...frames]) cb({}, 1 / 60); }
});
const monster = (elite, at = [3, 0], type = 'zombie', extra = {}) => ecs.add({
  isMob: true, id: nextId++, type, elite, health: 100, maxHealth: 100, passive: false, position: new THREE.Vector3(at[0], GROUND + 0.5, at[1]), ...extra,
});
const strike = (mob, damage = 999, source = 'player') => act(() => { GameMethods.damageMob(mob.id, damage, 'physical', source); });
const keys = () => said.map(([k]) => k);

beforeEach(() => {
  useGameStore.setState(useGameStore.getInitialState(), true);
  for (const e of [...ecs.entities]) ecs.remove(e);
  said = []; voices = []; nextId = 5e6; heard.coins = 0; heard.pickups = 0;
  GameMethods.grantXP = () => {};
  useGameStore.setState({
    worldSeed: 7, nightCount: FIRST_BLOOD_NIGHT, isDay: false, gameCamera: camera,
    getMobGroundLevel: () => GROUND, getMobFloor: () => GROUND,
    addNotification: (key, type, opts) => { said.push([key, opts?.vars]); },
    playSpatialSound: (name) => { voices.push(name); },
  });
  stand(0, 0);
  render(<><CombatSystem /><XPOrbSystem /><LootSystem /></>);
  stop = startBloodPay({
    on, added: (cb) => mobsQuery.onEntityAdded.subscribe(cb), getState: useGameStore.getState, setState: useGameStore.setState,
    spill: spillCoins, dropCrate, play: (v) => voices.push(v),
  });
});
afterEach(() => { stop(); cleanup(); });

describe('beating the blood moon\'s monsters', () => {
  it('spills a blood husk\'s coins on the ground, and every one of them lands in the purse', () => {
    strike(monster('blood'));
    const purse = killCoins('zombie', 'blood');
    expect(S().coins, 'the coins were paid before they were picked up').toBe(0);
    expect(coinsQuery.entities.length).toBeGreaterThan(1);
    run(4);
    expect([S().coins, coinsQuery.entities.length]).toEqual([purse, 0]);
    expect(heard.coins, 'the coins landed in silence').toBeGreaterThan(0);
    expect(tallyOf(S())).toEqual({ night: FIRST_BLOOD_NIGHT, felled: 1, coins: purse, crates: 0 });
    expect(bagged() + lying().length, 'a follower dropped a crate').toBe(0);
  });

  it('a lord is announced, then drops one crate that lands with a thud, waits, and goes in the bag when walked over', () => {
    const lord = monster('bloodlord', [6, 0], 'moss_brute');
    expect([keys(), voices]).toEqual([['notice.blood.lord'], ['lordRoar']]);
    strike(lord);
    expect(keys()).toContain('notice.blood.lordFell');
    expect(lying()).toHaveLength(1);
    run(3);
    expect(voices.filter((v) => v === 'crateThud')).toHaveLength(1);
    expect(lying(), 'the crate did not wait to be walked over').toHaveLength(1);
    const at = lying()[0].position;
    expect(at.y).toBe(GROUND);
    stand(at.x, at.z);
    run(0.2);
    expect([lying().length, bagged(), S().cratesOut]).toEqual([0, 1, 0]);
    expect(keys().at(-1)).toBe('notice.blood.crate');
    expect(tallyOf(S())).toMatchObject({ felled: 1, crates: 1, coins: killCoins('moss_brute', 'bloodlord') });
  });

  it('pays who took part and no one else', () => {
    const paid = () => [tallyOf(S()).felled, S().cratesOut + bagged()];
    strike(monster('bloodlord', [30, 0]), 999, 'ally'); // a pet's kill the player never touched
    strike(monster('bloodlord', [30, 0]), 999, 'hazard');
    act(() => { const far = monster('bloodlord', [90, 0], 'zombie', { remote: true }); far.health = 0; GameMethods.killMob(far, 'friend'); });
    expect(paid(), 'a kill the player had no hand in paid them').toEqual([0, 0]);
    const wounded = monster('bloodlord', [30, 0]);
    strike(wounded, 40);
    strike(wounded, 999, 'ally'); // their pet ends what they fought
    expect(paid(), 'a pet\'s last blow took the lord\'s crate from the player').toEqual([1, 1]);
    // A friend's kill beside the player arrives as the player's (net/mobSync.js whose), on a mob another browser runs.
    act(() => { const shared = monster('bloodlord', [10, 0], 'zombie', { remote: true }); shared.health = 0; GameMethods.killMob(shared, 'player'); });
    expect(paid(), 'a friend beside the player was not paid for the kill').toEqual([2, 2]);
  });

  it('an ordinary monster drops its few coins too, and counts for nothing here', () => {
    strike(monster(null));
    expect(S().coins, 'paid before they were picked up').toBe(0);
    run(4);
    expect([S().coins, coinsQuery.entities.length, tallyOf(S()).felled]).toEqual([killCoins('zombie'), 0, 0]);
  });
});

describe('a lord\'s crate is never lost', () => {
  const beatALord = (at = [20, 0]) => { strike(monster('bloodlord', at)); expect(lying(), 'SETUP: no crate dropped').toHaveLength(1); };

  it('to a pool full of other drops', () => {
    beatALord();
    act(() => { for (let i = 0; i < 60; i++) spawnLootDrop('Bone', 0, [25, GROUND, i % 7]); });
    run(3);
    expect(bagged() + lying().length).toBe(1);
    expect(S().cratesOut).toBe(lying().length);
  });

  it('to a death that puts the player across the map, or to being left where it lies past the dawn', () => {
    beatALord();
    run(2);
    act(() => { useGameStore.setState({ isAlive: false }); });
    stand(PICKUP_CULL_RANGE + 200, 0);
    run(0.1);
    expect([lying().length, bagged()]).toEqual([0, 1]);
    stand(0, 0);
    beatALord();
    act(() => { useGameStore.setState({ isDay: true }); });
    run(PICKUP_LIFETIME_S + 2);
    expect([lying().length, bagged(), S().cratesOut]).toEqual([0, 2, 0]);
  });

  it('to closing the page while it lies there: the save has it in the bag, once', () => {
    beatALord();
    const saved = () => buildSaveData(S(), { position: { x: 0, y: 40, z: 0 } });
    const won = { night: FIRST_BLOOD_NIGHT, felled: 1, coins: killCoins('zombie', 'bloodlord'), crates: 1 };
    expect(saved().player_data.inventory.blocks[CRATE]).toBe(1);
    expect(saved().progression.bloodTally).toEqual(won);
    act(() => S().loadWorldData(saved()));
    expect([bagged(), S().cratesOut, tallyOf(S())]).toEqual([1, 0, won]);
  });

  it('to the brute\'s crate of the first fight, an ordinary pickup beside it', () => {
    beatALord();
    act(() => spawnLootDrop(CRATE, 0, [3, GROUND, 0])); // night/firstFight.js
    run(3);
    expect([lying().length, bagged(), S().cratesOut]).toEqual([1, 1, 1]);
  });

  it('to a wall: it drops down the near side and can be walked to', () => {
    // A wall 4 m high from x = 21 on; the lord dies against it and the crate is thrown at it.
    useGameStore.setState({ getMobFloor: (x) => (x > 21 ? GROUND + 4 : GROUND) });
    beatALord();
    run(3);
    const at = lying()[0].position;
    expect(at.y).toBe(GROUND);
    expect(at.x).toBeLessThanOrEqual(21);
  });

  it.each([['thrown at a house', 20, false], ['of one who was knocked into it', 23, false], ['of one who fell in the lodge\'s hall, which is open to monsters', 23, true]])('to a house: a crate %s lies beside it', (_how, from, hall) => {
    const inHouse = (x: number, z: number) => x > 21 && x < 26 && Math.abs(z) < 3;
    if (hall) { GameMethods.wallBetween = (a) => (inHouse(a.x, a.z) ? 0 : null); onTestFinished(() => { delete (GameMethods as Partial<typeof GameMethods>).wallBetween; }); }
    // The land runs on under a house; only a blow is told of its walls (world/groundIndex.ts).
    useGameStore.setState({ getMobFloor: (x, z, _feet, clearance, reach) => (!hall && clearance === 0 && reach === 0 && inHouse(x, z) ? Infinity : GROUND) });
    beatALord([from, 0]);
    run(3);
    const at = lying()[0].position;
    expect([inHouse(at.x, at.z), at.y]).toEqual([false, GROUND]);
    expect(Math.hypot(at.x - from, at.z)).toBeLessThan(6);
  });

  it('that a house goes up over lies beside it from then on', () => {
    beatALord([23, 0]);
    run(3);
    const was = { ...lying()[0].position };
    useGameStore.setState({ getMobFloor: (x, z, _feet, clearance, reach) => (clearance === 0 && reach === 0 && x > was.x - 2 && x < was.x + 2 ? Infinity : GROUND) });
    run(0.2);
    const at = lying()[0].position;
    expect([Math.abs(at.x - was.x) >= 2, at.y]).toEqual([true, GROUND]);
  });
});

describe('its nightfall', () => {
  it('has a line and a horn of its own, and the next night the siege\'s', () => {
    render(<DayNightAudio />);
    renderHook(() => useSurvivalMode(true));
    useGameStore.setState({ bloodViews: {} }); // the night's chunk is in
    heard.horns.length = 0;
    act(() => { for (const n of [FIRST_BLOOD_NIGHT, FIRST_BLOOD_NIGHT + 1]) emit(EVENTS.nightfall, n, 600); });
    expect(heard.horns).toEqual(['blood', 'siege']);
    expect(said).toEqual([['notice.blood.night', { n: FIRST_BLOOD_NIGHT }], ['notice.siege.ferocious', { n: FIRST_BLOOD_NIGHT + 1 }]]);
  });
});

describe('the morning after', () => {
  const dawn = () => {
    const h = renderHook(({ isDay }) => useSurvivalMode(isDay), { initialProps: { isDay: false } });
    const after = [];
    const off = startDawnPayoff({ store: useGameStore, mobs: () => [], later: (fn) => after.push(fn) });
    said.length = 0;
    act(() => { useGameStore.setState({ isDay: true }); emit(EVENTS.dawn, S().nightCount, 0); });
    h.rerender({ isDay: true });
    act(() => { for (const fn of after) fn(); });
    off();
  };

  it('pays no coins for hiding, and says where they were', () => {
    dawn();
    expect(S().coins).toBe(0);
    expect(keys().slice(-2)).toEqual(['notice.blood.reward', 'notice.blood.dawnNone']);
  });

  it('counts back what the player won, and the next night starts a new count', () => {
    for (let i = 0; i < 3; i++) strike(monster('blood', [3, i]));
    strike(monster('bloodlord', [3, 5]));
    const { coins } = tallyOf(S());
    run(5);
    dawn();
    expect(S().coins, 'the dawn paid something of its own').toBe(coins);
    expect(said.at(-1)).toEqual(['notice.blood.dawn', { felled: 4, coins, crates: { key: 'blood.crates.one', vars: { n: 1 } } }]);
    useGameStore.setState({ nightCount: FIRST_BLOOD_NIGHT + 1, isDay: false });
    expect(tallyOf(S())).toMatchObject({ felled: 0, coins: 0, crates: 0 });
  });
});
