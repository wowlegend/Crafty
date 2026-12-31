// Each battle relic through the real monsters, events and store; where relics come from and where one goes.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { ecs, mobsQuery } from '../ecs/world';
import { GameMethods } from '../GameMethods';
import { useGameStore } from '../store/useGameStore';
import { EVENTS, emit } from '../game/eventBus.js';
import { getItemSlot } from '../game/equipment.js';
import { ALL_RELICS, glassDealt, glassTaken, isGift, relicByName, wornPower } from '../game/relics.js';
import { bossCombat, BOSS_TARGET_ID, resetBossCombat } from '../game/bossCombat.ts';
import { isFrozen } from '../game/frost.js';
import { worldNow } from '../game/worldClock.js';
import { relicEffectText } from '../ui/relicText.js';
import { company } from '../net/company.ts';
import { t } from '../i18n/i18n.js';
import '../ui/crates/armsStrings.js';
import { resetArms, stepArms } from './armsWorld.js';
import { bringsRelic, pickRelic, resetRelics, SPARE_COINS, startRelics, stepRelics, takeRelic } from './relicPowers.ts';

let id = 0;
let stop;
const s = () => useGameStore.getState();
const stand = (x, z, health = 100) => ecs.add({ id: ++id, isMob: true, type: 'zombie', health, maxHealth: health, position: new THREE.Vector3(x, 1, z) });
const wear = (relic, tier = 1) => useGameStore.setState({ equipment: { ...s().equipment, relic }, relicTiers: { [relic]: tier } });
const hurt = () => mobsQuery.entities.filter((e) => e.health < e.maxHealth).map((e) => e.id).sort((a, b) => a - b);
const kill = (e) => { e.health = 0; e.dyingUntil = 1; emit(EVENTS.mobKill, e.type, e.position.toArray(), 'player', e); };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['performance', 'Date'] });
  resetArms();
  resetRelics();
  useGameStore.setState(useGameStore.getInitialState(), true);
  useGameStore.setState({ isAlive: true, playerRigidBodyRef: { current: { translation: () => ({ x: 0, y: 1, z: 0 }) } } });
  GameMethods.damageMob = (mobId, d) => { const e = mobsQuery.entities.find((m) => m.id === mobId); if (!e) return null; e.health -= d; return e; };
  GameMethods.spawnLootDrop = vi.fn();
  stop = startRelics();
});
afterEach(() => {
  stop();
  for (const e of [...mobsQuery.entities]) ecs.remove(e);
  delete GameMethods.damageMob;
  delete GameMethods.spawnLootDrop;
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('what a battle relic does', () => {
  it('the Storm Anklet: a dodge strikes the nearest, as many as its tier says', () => {
    const [near] = [stand(0, 2), stand(0, 3), stand(0, 4), stand(0, 5), stand(0, 30)];
    emit(EVENTS.verbUsed, 'dodge');
    expect(hurt()).toEqual([]);
    wear('Storm Anklet');
    emit(EVENTS.verbUsed, 'dodge');
    expect(hurt()).toEqual([near.id, near.id + 1, near.id + 2]);
  });

  it('the Last Word: one kill bursts, and a pack brought low goes off in a chain', () => {
    wear('Last Word');
    const first = stand(0, 3), whole = stand(1, 5, 400);
    kill(first);
    vi.advanceTimersByTime(400);
    stepArms(0.016, { x: 0, y: 1, z: 0 });
    expect(whole.maxHealth - whole.health).toBe(40);
  });

  it('the Blood Cup: a kill heals', () => {
    wear('Blood Cup', 2);
    useGameStore.setState({ playerHealth: 10, maxHealth: 100 });
    kill(stand(0, 3));
    expect(s().playerHealth).toBe(21);
  });

  it('the Winter Heart: a perfect dodge freezes what is near, and an ordinary one nothing', () => {
    wear('Winter Heart');
    const near = stand(0, 3), away = stand(0, 20);
    emit(EVENTS.verbUsed, 'dodge');
    expect(isFrozen(near, worldNow())).toBe(false);
    emit(EVENTS.verbUsed, 'perfectDodge');
    expect(isFrozen(near, worldNow())).toBe(true);
    expect(isFrozen(away, worldNow())).toBe(false);
  });

  it('the Glass Fang: more dealt, more taken', () => {
    expect([glassDealt(s()), glassTaken(s())]).toEqual([1, 1]);
    wear('Glass Fang', 3);
    expect([glassDealt(s()), glassTaken(s())]).toEqual([2, 1.5]);
  });

  it('the Thorn Heart: the monster that struck takes it back, and no other', () => {
    wear('Thorn Heart');
    const it_ = stand(0, 2), other = stand(1, 2);
    emit(EVENTS.playerHurt, `mob:${it_.id}`, 12);
    emit(EVENTS.playerHurt, 'fall', 12);
    expect([it_.health, other.health]).toEqual([76, 100]);
    for (const key of ['slam', 'lob', 'fire', 'wave']) emit(EVENTS.playerHurt, `${key}:${it_.id}${key === 'fire' ? ':1' : ''}`, 5);
    expect([it_.health, other.health], 'its stomp, what it throws, the fire of that and a guardian\'s wave').toEqual([36, 100]);
    const { damageMob } = GameMethods;
    GameMethods.damageMob = vi.fn();
    emit(EVENTS.playerHurt, 'Shadow Dragon Bite', 12);
    expect(GameMethods.damageMob, 'no dragon fights').not.toHaveBeenCalled();
    bossCombat.active = true;
    for (const key of ['Shadow Dragon Bite', 'breath 1', 'Dragon Fireball impact']) emit(EVENTS.playerHurt, key, 12);
    expect(GameMethods.damageMob.mock.calls.map(([to, n]) => [to, n])).toEqual(Array(3).fill([BOSS_TARGET_ID, 24]));
    bossCombat.active = false;
    GameMethods.damageMob = damageMob;
  });

  it('Gravecleaver: every kill of the player\'s heals, whatever made it, and an ally\'s does not', () => {
    useGameStore.setState({ playerHealth: 10, maxHealth: 100, equipment: { ...s().equipment, weapon: 'Gravecleaver' } });
    kill(stand(0, 3));
    expect(s().playerHealth).toBe(18);
    const e = stand(0, 3);
    emit(EVENTS.mobKill, e.type, e.position.toArray(), 'ally', e);
    expect(s().playerHealth).toBe(18);
  });

  it('the Ghost Blades: they cut what stands where they pass, once a pass', () => {
    wear('Ghost Blades');
    const near = stand(0, 2.2, 1000), away = stand(0, 9);
    let cuts = 0, was = near.health;
    for (let i = 0; i < 130; i++) { vi.advanceTimersByTime(16); stepRelics(0.016); if (near.health < was) { cuts++; was = near.health; } }
    expect(cuts).toBeGreaterThanOrEqual(2);
    expect(cuts).toBeLessThanOrEqual(6);
    expect(away.health).toBe(100);
  });

  it('the Ghost Blades: each cuts the dragon beside them once a turn, and none does while it flies', () => {
    wear('Ghost Blades');
    const cut = vi.fn();
    GameMethods.damageMob = cut;
    const turns = (y) => {
      cut.mockClear();
      Object.assign(bossCombat, { active: true, health: 500 });
      for (const at of [bossCombat.position, ...bossCombat.hitPoints]) Object.assign(at, { x: 0, y, z: 2.5 });
      for (let i = 0; i < 250; i++) { vi.advanceTimersByTime(16); stepRelics(0.016); } // two turns
      return cut.mock.calls.map(([who]) => who);
    };
    expect(turns(12)).toEqual([]);
    expect(turns(1)).toEqual([BOSS_TARGET_ID, BOSS_TARGET_ID, BOSS_TARGET_ID, BOSS_TARGET_ID]);
    resetBossCombat(bossCombat);
  });
});

describe('where relics come from and go', () => {
  it('every relic goes in the slot, and says what it does, by the number it does it with at its tier', () => {
    for (const [name, relic] of Object.entries(ALL_RELICS)) {
      expect(getItemSlot(name)).toBe('relic');
      expect(relicEffectText(t, name, 1), name).toMatch(/ /);
      relic.n?.forEach((n, i) => expect(relicEffectText(t, name, i + 1).match(/[\d.]*\d/g), `${name} at tier ${i + 1}`).toEqual([String(n)]));
    }
  });

  it('the sixteenth kill brings the first one whatever the luck, and a captain always does', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    for (let i = 0; i < 15; i++) kill(stand(0, 3));
    expect(GameMethods.spawnLootDrop).not.toHaveBeenCalled();
    kill(stand(0, 3));
    expect(GameMethods.spawnLootDrop).toHaveBeenCalledTimes(1);
    expect(relicByName(GameMethods.spawnLootDrop.mock.calls[0][0])).toBeTruthy();
    expect(bringsRelic('zombie', { elite: 'captain' }, 1, true, 0.99)).toBe(true);
    expect(bringsRelic('zombie', {}, 34, true, 0.99)).toBe(false);
  });

  it('the first comes by the sixteenth kill of all their sittings together, and is not owed to who has one', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const brings = (kills, more) => {
      resetRelics(); // the game loads
      GameMethods.spawnLootDrop.mockClear();
      useGameStore.setState({ questState: { stats: { kills } }, ...more });
      for (let i = 0; i < 3; i++) kill(stand(0, 3));
      return GameMethods.spawnLootDrop.mock.calls.length;
    };
    expect([brings(4), brings(14), brings(500)], 'one, wherever it lies').toEqual([0, 1, 1]);
    expect(brings(500, { chests: new Map([['5,10,5', { inventory: { 'Blood Cup': 1 } }]]) })).toBe(0);
  });

  it('they get each once before any comes again, and the snare\'s only once they have one', () => {
    const names = Object.keys(ALL_RELICS).filter((n) => n !== 'Snare Knot' && !isGift(n)); // a lord's gift is its own to leave
    for (let i = 0; i < names.length; i++) takeRelic(pickRelic(s(), 0.5));
    for (const n of names) expect(s().equipment.relic === n || s().inventory.blocks[n] === 1, n).toBe(true);
    useGameStore.setState({ binds: 2 });
    expect(pickRelic(s(), 0.5)).toBe('Snare Knot');
  });

  it('the first goes on, a second of it makes it stronger, and past the last tier it is coins', () => {
    takeRelic('Blood Cup');
    expect(s().equipment.relic).toBe('Blood Cup');
    takeRelic('Blood Cup');
    takeRelic('Blood Cup');
    expect(s().relicTiers['Blood Cup']).toBe(3);
    const coins = s().coins;
    takeRelic('Blood Cup');
    expect(s().coins).toBe(coins + SPARE_COINS);
    takeRelic('Echo Bell');
    expect(s().equipment.relic).toBe('Blood Cup');
    expect(s().inventory.blocks['Echo Bell']).toBe(1);
  });

  it('one that lies in a friend\'s chest is not this player\'s, and one in their own is', () => {
    useGameStore.setState({ chests: new Map([['5,10,5', { inventory: { 'Blood Cup': 1 } }]]) });
    company.friends = 1;
    takeRelic('Blood Cup');
    company.friends = 0;
    expect([s().equipment.relic, s().relicTiers['Blood Cup']]).toEqual(['Blood Cup', undefined]);
    useGameStore.setState({ equipment: { ...s().equipment, relic: null } });
    takeRelic('Blood Cup');
    expect([s().equipment.relic, s().relicTiers['Blood Cup']]).toEqual([null, 2]);
  });

  it('has a second place once all five lanterns were lit in one go: both work, neither twice', () => {
    takeRelic('Blood Cup'); takeRelic('Echo Bell');
    expect([s().equipment.relic2, s().inventory.blocks['Echo Bell']], 'not open yet').toEqual([undefined, 1]);
    useGameStore.setState({ roadPaid: { day: 20818, lit: 5, most: 5 } });
    s().equipItem('relic', 'Echo Bell');
    expect([s().equipment.relic, s().equipment.relic2, s().inventory.blocks['Echo Bell'] ?? 0]).toEqual(['Blood Cup', 'Echo Bell', 0]);
    expect([wornPower(s(), 'blood') > 0, wornPower(s(), 'echo') > 0]).toEqual([true, true]);
    takeRelic('Echo Bell');
    expect(s().relicTiers['Echo Bell'], 'a second of one makes it stronger, wherever it is worn').toBe(2);
    takeRelic('Glass Fang');
    expect([s().equipment.relic, s().equipment.relic2, s().inventory.blocks['Glass Fang']], 'both taken').toEqual(['Blood Cup', 'Echo Bell', 1]);
    s().equipItem('relic', 'Glass Fang');
    expect([s().equipment.relic, s().inventory.blocks['Blood Cup']]).toEqual(['Glass Fang', 1]);
    s().unequipItem('relic2');
    expect([s().equipment.relic2, s().inventory.blocks['Echo Bell'], wornPower(s(), 'echo')]).toEqual([null, 1, 0]);
  });
});
