// @vitest-environment jsdom
//
// WHAT A BLOOD MOON PAYS, through the real kill path, the real pickups and the real store: every coin and crate comes out
// of a monster the player had a hand in, each lord's crate reaches the bag whatever happens to it, and a night spent
// hiding pays nothing. The frames are stepped by hand, as in pools-with-lifetimes-gates.
import { EAGER } from '../../src/night/crateHops.ts';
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
import { spillCoins, dropCrate, layOut } from '../../src/night/spoils.ts';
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
import { BREAKS_AT, CRATE, EMPTY_CRATES, shownAfter } from '../../src/game/crates.js';
import { CRATE_RARITIES, CRATE_WEAPONS, weaponByName } from '../../src/game/weapons.ts';
import { asides } from '../../src/powers/stage.ts';
import { NOTE } from '../../src/powers/notes.ts';
import { crateNear, friendCrate, strikeCrates } from '../../src/night/crateBreak.ts';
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

  it('a lord is announced, then drops one crate that lands with a thud and waits for the player\'s own blows', () => {
    const lord = monster('bloodlord', [6, 0], 'moss_brute');
    expect([keys(), voices]).toEqual([['notice.blood.lord'], ['lordRoar']]);
    strike(lord);
    expect(keys()).toContain('notice.blood.lordFell');
    expect(lying()).toHaveLength(1);
    run(1.3);
    expect(voices.filter((v) => v === 'crateThud')).toHaveLength(1);
    const far = Math.hypot(lying()[0].position.x, lying()[0].position.z);
    run(8);
    expect(lying(), 'the crate did not wait for a blow').toHaveLength(1);
    const at = lying()[0].position;
    expect(at.y).toBe(GROUND);
    expect(Math.hypot(at.x, at.z), 'left lying, it hops to its player').toBeLessThan(Math.min(far, EAGER.nearM + 0.01));
    stand(at.x, at.z);
    run(0.2);
    expect([lying().length, bagged(), S().cratesOut], 'it was picked up by walking over it').toEqual([1, 0, 1]);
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
    stand(130, 0); // near enough to strike it themselves, their pet leaves it to them (systems/CombatSystem.tsx)
    strike(wounded, 999, 'ally'); // their pet ends what they fought
    stand(0, 0);
    expect(paid(), 'a pet\'s last blow took the lord\'s crate from the player').toEqual([1, 1]);
    // A friend's kill beside the player arrives as the player's (net/mobSync.ts whose), on a mob another browser runs.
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

describe('a crate is broken open by blows', () => {
  /** A crate that lies before the player and holds a weapon of `rarity`; and one blow at it. */
  const lies = (rarity) => { useGameStore.setState({ crates: { ...EMPTY_CRATES, gift: false, owed: rarity === 'mythic' || rarity === 'legendary' ? [rarity] : [] } }); dice = vi.spyOn(Math, 'random').mockReturnValue({ common: 0.1, uncommon: 0.6, rare: 0.85 }[rarity] ?? 0.1); act(() => dropCrate([1.5, GROUND, 0])); run(2.2); const [c] = lying(); stand(c.position.x - 1, c.position.z); return c; };
  const blow = () => { act(() => strikeCrates(camera.position.x, camera.position.z, Math.PI / 2)); run(0.3); };
  const owned = () => Object.entries(S().inventory.blocks).filter(([k, n]) => n > 0 && weaponByName(k)).map(([k]) => k);
  let dice;
  afterEach(() => dice?.mockRestore());

  it.each(CRATE_RARITIES)('one that holds a %s thing gives at its own blow, never shows more than is in it, and tells once', (rarity) => {
    const told = [], off = on(EVENTS.crateBroke, (h) => { told.push(h); }), c = lies(rarity);
    for (let n = 1; n < BREAKS_AT[rarity]; n++) {
      blow();
      expect(c.strike.burstAt).toBeUndefined();
      expect(CRATE_RARITIES.indexOf(shownAfter(n)), 'its light promised more').toBeLessThanOrEqual(CRATE_RARITIES.indexOf(rarity));
      expect([owned().length, S().cratesOut], 'it is theirs from the first blow').toEqual([1, 0]);
    }
    expect(told).toEqual([]);
    blow();
    expect(c.strike.burstAt).toBeGreaterThan(0);
    run(4);
    expect([told.length, told[0].weapon.rarity, lying().length, bagged()]).toEqual([1, rarity, 0, 0]);
    expect(owned()).toEqual([told[0].weapon.name]);
    off();
  });

  it('it waits while somebody is after the player, and for a blade that looks the other way', () => {
    lies('common');
    const foe = monster(null, [6, 0], 'zombie', { isAggro: true }); blow();
    expect([crateNear(true), crateNear() === lying()[0]], 'the prompt holds its tongue, and a press there digs no hole').toEqual([null, true]);
    act(() => { foe.health = 0; useGameStore.setState({ fightSize: 1 }); }); // the music's fight goes on for seconds
    act(() => { strikeCrates(camera.position.x, camera.position.z, -Math.PI / 2); });
    expect([lying()[0].strike, S().cratesOut]).toEqual([undefined, 1]);
    blow();
    expect(lying()[0].strike?.n, 'the last one has fallen').toBe(1);
  });

  it('one friend\'s are three at the most, and what is too much light of theirs goes without', () => {
    for (let i = 0; i < 9; i++) { act(() => friendCrate(7, { x: i * 3, y: GROUND, z: 9 }, 0, 5, CRATE_WEAPONS[0])); run(0.1); }
    act(() => friendCrate(8, { x: 0, y: GROUND, z: 5 }, 0, 1, CRATE_WEAPONS[0]));
    expect([7, 8].map((of) => lying().filter((e) => e.of === of).length)).toEqual([3, 1]);
    expect(lying().filter((e) => e.of === 7 && !e.strike.dim).length, 'three flashes in a fifth of a second').toBe(1);
  });

  it('left half broken it holds nothing any more, and what was in it is told', () => {
    const told = [], off = on(EVENTS.crateBroke, (h) => { told.push(h.weapon.name); });
    lies('mythic'); blow(); blow();
    stand(400, 0); run(0.2);
    expect([lying().length, bagged(), S().cratesOut, told]).toEqual([0, 0, 0, owned()]);
    off();
  });

  it('a friend sees it break, with what was in it, and can neither strike nor win it', () => {
    asides.open = true; asides.list.length = 0;
    const c = lies('rare');
    for (let n = 0; n < BREAKS_AT.rare; n++) blow();
    const notes = asides.list.filter((a) => a[0] === NOTE.crate), name = c.strike.won.weapon.name;
    asides.open = false; asides.list.length = 0;
    expect(notes.map((a) => a[5])).toEqual([1, 2, 3]);
    run(4);
    // The same on the friend's page.
    const had = owned().length;
    for (const a of notes) { act(() => friendCrate(7, { x: a[1], y: a[2], z: a[3] }, a[4], a[5], CRATE_WEAPONS[a[6]])); run(0.3); }
    expect([lying().length, lying()[0].strike.won.weapon.name, lying()[0].strike.burstAt > 0]).toEqual([1, name, true]);
    act(() => friendCrate(8, { x: 1.4, y: GROUND, z: 0.5 }, 0, 1, CRATE_WEAPONS[0]));
    blow();
    expect(lying().find((e) => e.of === 8).strike.n, 'somebody struck a friend\'s crate').toBe(1);
    run(5);
    expect([lying().length, bagged(), owned().length]).toEqual([1, 0, had]);
    run(30);
    expect(lying()).toEqual([]);
  });

  it('the bag\'s come down before the player, no more than ten at once, and one sweep has all it reaches', () => {
    useGameStore.setState((s) => ({ inventory: { ...s.inventory, blocks: { ...s.inventory.blocks, [CRATE]: 12 } }, gameCamera: Object.assign(camera, { matrixWorld: new THREE.Matrix4() }) }));
    act(() => { expect(layOut()).toBe(10); });
    expect([bagged(), S().cratesOut, lying().length]).toEqual([2, 10, 10]);
    run(1.6);
    act(() => strikeCrates(0, 0, Math.PI));
    expect(lying().filter((c) => c.strike).length).toBeGreaterThan(2);
    expect(new Set(lying().map((c) => `${c.position.x.toFixed(1)} ${c.position.z.toFixed(1)}`)).size, 'two in one place').toBe(10);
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
    act(() => spawnLootDrop(CRATE, 0, [3, GROUND, 0])); // night/firstFight.ts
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
