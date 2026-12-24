// @vitest-environment jsdom
// What a hero has, and what a level, a death, a press on a slot or a chest does to it.
import { describe, it, expect, beforeEach } from 'vitest';
import { useGameStore } from '../../src/store/useGameStore.tsx';
import { xpForLevel, levelAttributes } from '../../src/game/progression.ts';
import { ALL_RELICS, wornAdds } from '../../src/game/relics.ts';
import { SNARE_ARC } from '../../src/game/soulbind.ts';
import { getItemSlot } from '../../src/game/equipment.ts';
import { readWorld, getActiveWorldId } from '../../src/game/worldSaves.js';

const g = () => useGameStore.getState();
const has = () => g().inventory.blocks;
const carry = (blocks, extra = {}) => useGameStore.setState({ inventory: { blocks, tools: {}, magic: {} }, ...extra });

beforeEach(() => useGameStore.setState(useGameStore.getInitialState(), true));

describe('a level', () => {
  it('comes with its XP; what is over counts for the next', () => {
    g().grantXP(xpForLevel(1) - 1, 'test');
    expect(g().level).toBe(1);
    g().grantXP(31, 'test');
    expect([g().level, g().currentXP, g().totalXP]).toEqual([2, 30, xpForLevel(1) + 30]);
    expect(g().runeBook).toMatchObject({ open: ['fire', 'frost'], owed: ['spell'] });
  });

  it('three at once give what each of them gives', () => {
    g().grantXP(xpForLevel(1) + xpForLevel(2) + xpForLevel(3), 'test');
    expect(g().level).toBe(4);
    expect(g().runeBook).toMatchObject({ open: ['fire', 'frost', 'storm'], owed: ['spell', 'heavy', 'dodge'] });
  });

  it('raises the health and the mana there is, and fills them; what is worn comes on top', () => {
    const was = [g().maxHealth, g().maxMana];
    useGameStore.setState({ playerHealth: 1, mana: 1 });
    g().grantXP(xpForLevel(1), 'test');
    expect([g().maxHealth > was[0], g().maxMana > was[1], g().playerHealth, g().mana]).toEqual([true, true, g().maxHealth, g().maxMana]);
    carry({ 'Iron Sword': 1 }, { equipment: { ...g().equipment, weapon: null } });
    expect(g().getEffectiveAttributes()).toEqual(levelAttributes(2));
    g().equipItem('weapon', 'Iron Sword');
    expect(g().getEffectiveAttributes().strength).toBeGreaterThan(levelAttributes(2).strength);
  });

  it('a save from before the powers has every rank and point it held turned into a choice of runes, those of talents long gone too', () => {
    useGameStore.setState({ terrainWorker: null, playerRigidBodyRef: null });
    g().loadWorldData({
      progression: { level: 1, talentPoints: 1, unlockedTalents: { frost_shield: 2, voidhand_grasp: 1 } },
      world_data: { blocks: [] }, player_data: { inventory: { blocks: {} }, stats: {} }, game_state: {},
    });
    expect([g().binds, g().runeBook.owed.length, g().runeBook.open]).toEqual([0, 4, ['fire', 'frost', 'storm', 'void']]);
  });
});

it('a death takes nothing but the moment: respawning fills health and mana, and all the hero has is as it was', () => {
  const kept = {
    level: 7, currentXP: 42, totalXP: 1337, binds: 2, coins: 250,
    equipment: { head: 'Iron Helmet', chest: null, boots: null, weapon: 'Diamond Sword', offhand: 'Iron Shield', relic: 'Ember Fang' },
    inventory: { blocks: { grass: 64, 'Iron Sword': 1, Emerald: 5, Lodestone: 1 }, tools: { pickaxe: 1 }, magic: {} },
  };
  useGameStore.setState({ ...structuredClone(kept), maxHealth: 200, playerHealth: 30, maxMana: 150, mana: 12, isAlive: true, _spawnTime: 0, damageLockouts: {}, isPlayerInvincible: () => false });
  g().damagePlayer(9999, 'test');
  expect([g().playerHealth, g().isAlive]).toEqual([0, false]);
  g().respawn();
  expect(g()).toMatchObject({ ...kept, isAlive: true, playerHealth: g().maxHealth, mana: g().maxMana });
});

describe('a relic', () => {
  it('goes to its one slot and gives its verb what it says, once a tier; the one before it comes back to the bag', () => {
    carry(Object.fromEntries(Object.keys(ALL_RELICS).map((name) => [name, 1])));
    for (const name of Object.keys(ALL_RELICS)) expect(getItemSlot(name), name).toBe('relic');
    g().equipItem('relic', 'Ember Fang');
    expect([has()['Ember Fang'], wornAdds(g(), 'roarSec'), wornAdds(g(), 'snareArc')]).toEqual([0, 4, 0]);
    const stats = [g().getEffectiveAttributes(), g().maxHealth, g().maxMana];
    g().equipItem('relic', 'Snare Knot');
    expect([has()['Ember Fang'], g().equipment.relic, wornAdds(g(), 'roarSec'), wornAdds(g(), 'snareArc')]).toEqual([1, 'Snare Knot', 0, SNARE_ARC]);
    g().unequipItem('relic');
    expect([has()['Snare Knot'], g().equipment.relic, wornAdds(g(), 'snareArc')]).toEqual([1, null, 0]);
    expect([g().getEffectiveAttributes(), g().maxHealth, g().maxMana], 'a relic moved a stat').toEqual(stats);
  });

  it('counts no more than its tiers, whatever a save says of them', () => {
    const adds = (tier) => wornAdds({ equipment: { relic: 'Ember Fang' }, relicTiers: { 'Ember Fang': tier } }, 'roarSec');
    expect([1, 2, 3, 99, 'x'].map(adds)).toEqual([4, 8, 12, 12, 4]);
    expect([wornAdds({ equipment: { relic: 'toString' } }, 'roarSec'), wornAdds({}, 'roarSec')]).toEqual([0, 0]);
  });
});

describe('nothing is lost or made', () => {
  it('in the bag, which never owes', () => {
    carry({ stone: 2 });
    g().addToInventory('stone', 3);
    expect(has().stone).toBe(5);
    g().removeFromInventory('stone', 9);
    expect(has().stone).toBe(0);
  });

  it('between the bag and a chest, which takes no more than there is', () => {
    carry({ iron: 4 }, { chests: new Map([['0,0,0', { inventory: {} }]]) });
    for (const n of [3, 5]) {
      g().transferItem('0,0,0', 'iron', n, 'to_chest');
      expect([has().iron, g().chests.get('0,0,0').inventory.iron]).toEqual([1, 3]);
    }
  });

  it('between the bag and the hand, the plain sword of a save from before the Forge too', () => {
    carry({ 'Diamond Sword': 1 }, { equipment: { ...g().equipment, weapon: null } });
    g().equipItem('weapon', 'Diamond Sword');
    expect(has()['Diamond Sword']).toBe(0);
    g().unequipItem('weapon');
    expect([has()['Diamond Sword'], g().equipment.weapon]).toEqual([1, null]);
    useGameStore.setState((s) => ({ inventory: { blocks: { 'Stone Sword': 1 }, tools: { sword: 0 }, magic: {} }, equipment: { ...s.equipment, weapon: 'sword' } }));
    g().unequipItem('weapon');
    expect(has().sword).toBe(1);
    g().equipItem('weapon', 'sword');
    g().equipItem('weapon', 'Stone Sword');
    expect(has()).toEqual({ sword: 1, 'Stone Sword': 0 });
  });
});

it('the world is written to its own place, with where the hero stands and what they wear', () => {
  localStorage.clear();
  carry({ 'Snare Knot': 1 }, { level: 7 });
  g().equipItem('relic', 'Snare Knot');
  g().saveActiveWorld({ x: 1, y: 2, z: 3 });
  const disk = readWorld(getActiveWorldId());
  expect([disk.progression.level, disk.progression.equipment.relic, disk.player_data.position]).toEqual([7, 'Snare Knot', { x: 1, y: 2, z: 3 }]);
});
