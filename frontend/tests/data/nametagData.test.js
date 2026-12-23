import { describe, it, expect } from 'vitest';
import { nametagFor } from '../../src/game/nametagData.js';
import { VERB_BASE } from '../../src/game/verbMods.js';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { NIGHT_STRINGS, mergeStrings } from '../../src/night/nightStrings.js';

mergeStrings(NIGHT_STRINGS); // the blood moon's names come with the night's chunk

describe('nametagFor', () => {
  it('hostile mob -> name + health bar + danger color, only within range', () => {
    const tag = nametagFor({ type: 'zombie', health: 30, maxHealth: 60, passive: false, isAlly: false }, 20);
    expect(tag.text).toBeTruthy();
    expect(tag.showBar).toBe(true);
    expect(tag.hpFrac).toBeCloseTo(0.5);
    expect(tag.visible).toBe(true);
  });
  it('says what the blood moon brought: a Blood Husk, a Blood Lord, in the player\'s language', () => {
    const named = (extra) => nametagFor({ type: 'zombie', health: 30, maxHealth: 60, passive: false, ...extra }, 20).text;
    const all = () => [named(), named({ elite: 'ember' }), named({ elite: 'blood' }), named({ elite: 'bloodlord' }), named({ elite: 'blood', type: 'moss_brute' })];
    expect(all()).toEqual(['Husk', 'Husk', 'Blood Husk', 'Blood Lord', 'Blood Moss Brute']);
    useGameStore.setState({ locale: 'zh-CN' });
    expect(all()).toEqual(['尸傀', '尸傀', '血月尸傀', '血月领主', '血月苔藓蛮兽']);
    useGameStore.setState({ locale: 'en' });
    expect(all()[2]).toBe('Blood Husk');
  });
  it('beyond the LOD range -> not visible', () => {
    expect(nametagFor({ type: 'zombie', health: 30, maxHealth: 60, passive: false }, 999).visible).toBe(false);
  });
  it('NPC / passive -> name only (no health bar)', () => {
    const tag = nametagFor({ type: 'villager', health: 120, maxHealth: 120, passive: true, npcName: 'Bram the Trader' }, 10);
    expect(tag.showBar).toBe(false);
    expect(tag.text).toBe('Bram the Trader');
  });
  it('a hub NPC with a glyph -> the glyph is prepended to the floating nametag (M-AMBIENT.2 interactable cue)', () => {
    const tag = nametagFor({ type: 'villager', health: 200, maxHealth: 200, passive: true, npcName: 'Bram the Trader', glyph: '?' }, 10);
    expect(tag.text).toMatch(/^\?\s+Bram the Trader$/);
  });
  it('bound ally -> jade color, friendly read', () => {
    expect(nametagFor({ type: 'zombie', health: 50, maxHealth: 60, isAlly: true }, 10).color).toMatch(/3DFFB0|jade/i);
  });
  it('weakened hostile (<=30% HP) -> snareable jade tell (ported from the removed plane HealthBar)', () => {
    const tag = nametagFor({ type: 'zombie', health: 15, maxHealth: 60, passive: false, isAlly: false }, 10); // 0.25
    expect(tag.showBar).toBe(true);
    expect(tag.color).toBe('#3DFFB0');
  });
  it('healthy hostile -> white, not jade', () => {
    expect(nametagFor({ type: 'zombie', health: 60, maxHealth: 60, passive: false }, 10).color).toBe('#F2F2F2');
  });
});

// Communion (DECISIONS 2026-10-28 W1-H item 6) raises the share of health a hostile binds at; the jade tell follows it.
describe('nametagFor follows the snare\'s health threshold', () => {
  const at = (health) => nametagFor({ type: 'zombie', health, maxHealth: 100, passive: false, isAlly: false }, 10, 0.5);
  it('marks a hostile at or under the threshold jade, and one over it not', () => {
    expect(at(50).color).toBe('#3DFFB0');
    expect(at(40).color).toBe('#3DFFB0');
    expect(at(51).color).not.toBe('#3DFFB0');
    expect(nametagFor({ type: 'zombie', health: 40, maxHealth: 100, passive: false }, 10).color, 'the default threshold moved').not.toBe('#3DFFB0');
    // With no threshold passed, the tell sits at the snare's own base threshold, wherever that is tuned.
    const base = VERB_BASE.snareHpFrac * 1000;
    expect(nametagFor({ type: 'zombie', health: base, maxHealth: 1000, passive: false }, 10).color, 'the default is not the snare\'s base threshold').toBe('#3DFFB0');
    expect(nametagFor({ type: 'zombie', health: base + 1, maxHealth: 1000, passive: false }, 10).color).not.toBe('#3DFFB0');
  });
});
