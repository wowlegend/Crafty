import { describe, it, expect, beforeEach } from 'vitest';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { xpForLevel, levelAttributes } from '../../src/game/progression.js';
import { newBook } from '../../src/powers/book.ts';

const reset = () => useGameStore.setState({
  level: 1, currentXP: 0, totalXP: 0,
  equipment: { head: null, chest: null, boots: null, weapon: null, offhand: null, relic: null },
  runeBook: newBook(),
  playerHealth: 50, maxHealth: 150, mana: 50, maxMana: 120,
});

// A level gives what powers/book.ts says, and its stats come from the level itself (game/progression.js levelAttributes).
describe('store grantXP / level-up', () => {
  beforeEach(reset);

  it('adds XP below the threshold without leveling', () => {
    useGameStore.getState().grantXP(50, 'test');
    const s = useGameStore.getState();
    expect(s.level).toBe(1); expect(s.currentXP).toBe(50); expect(s.totalXP).toBe(50);
  });
  it('levels up at the threshold, carries overflow, and gives the level\'s element and its choice', () => {
    useGameStore.getState().grantXP(xpForLevel(1) + 30, 'test'); // 100 + 30
    const s = useGameStore.getState();
    expect(s.level).toBe(2); expect(s.currentXP).toBe(30); expect(s.totalXP).toBe(130);
    expect(s.runeBook).toMatchObject({ open: ['fire', 'frost'], owed: ['spell'] });
  });
  it('gives every level of a multi-level grant', () => {
    useGameStore.getState().grantXP(xpForLevel(1) + xpForLevel(2) + xpForLevel(3) + 10, 'big');
    const s = useGameStore.getState();
    expect(s.level).toBe(4); expect(s.currentXP).toBe(10);
    expect(s.runeBook).toMatchObject({ open: ['fire', 'frost', 'storm'], owed: ['spell', 'heavy', 'dodge'] });
  });
  it('raises maxHealth and maxMana from the level\'s own stats and heals to the new max on level-up', () => {
    useGameStore.getState().grantXP(xpForLevel(1), 'ding'); // -> level 2
    const s = useGameStore.getState();
    const own = levelAttributes(2);
    expect(own.strength, 'level 2 strength').toBe(12);
    expect(s.maxHealth).toBe(100 + 10 + own.strength * 5); // 170
    expect(s.maxMana).toBe(100 + 5 + own.intellect * 2); // 129
    expect(s.playerHealth).toBe(s.maxHealth);
    expect(s.getEffectiveAttributes()).toEqual(own);
  });
  it('a level that comes to the dead leaves their health bar empty until they rise', () => {
    const S = useGameStore.getState;
    S().setMana(0);
    useGameStore.setState({ isAlive: false, playerHealth: 0 });
    S().grantXP(xpForLevel(1));
    expect({ level: S().level, health: S().playerHealth, mana: S().mana }).toEqual({ level: 2, health: 0, mana: 0 });
    S().respawn();
    expect(S().playerHealth).toBe(S().maxHealth);
  });

  it('gear folds on top of the level\'s own stats', () => {
    useGameStore.setState({ level: 3, equipment: { head: null, chest: null, boots: null, weapon: 'Iron Sword', offhand: null, relic: null } });
    const eff = useGameStore.getState().getEffectiveAttributes();
    expect(eff.strength).toBe(levelAttributes(3).strength + 8);
    expect(eff.agility).toBe(levelAttributes(3).agility + 4);
  });
  it('getPlayerLevel()/getPlayerXP() reflect the store fields', () => {
    useGameStore.getState().grantXP(120, 'x');
    expect(useGameStore.getState().getPlayerLevel()).toBe(2);
    const xp = useGameStore.getState().getPlayerXP();
    expect(xp.level).toBe(2); expect(xp.current).toBe(20); expect(xp.total).toBe(120);
  });
});

describe('a save from before the powers', () => {
  beforeEach(() => useGameStore.setState({ terrainWorker: null, playerRigidBodyRef: null }));
  it('turns every rank and point it held into a choice of runes, those of talents long gone too', () => {
    useGameStore.getState().loadWorldData({
      progression: { level: 1, talentPoints: 1, unlockedTalents: { frost_shield: 2, voidhand_grasp: 1 } },
      world_data: { blocks: [] }, player_data: { inventory: { blocks: {} }, stats: {} }, game_state: {},
    });
    const s = useGameStore.getState();
    expect(s.binds).toBe(0);
    expect(s.runeBook.owed).toHaveLength(4);
    expect(s.runeBook.open).toEqual(['fire', 'frost', 'storm', 'void']);
  });
});
