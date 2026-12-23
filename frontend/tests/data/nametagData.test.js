import { describe, it, expect } from 'vitest';
import { nametagFor } from '../../src/game/nametagData.js';
import { VERB_BASE } from '../../src/game/verbMods.js';

describe('nametagFor', () => {
  it('a common hostile wears a bar once it is hurt, and no name; one that is somebody wears both from the start', () => {
    const tag = nametagFor({ type: 'zombie', health: 30, maxHealth: 60, passive: false, isAlly: false }, 20);
    expect([tag.visible, tag.text, tag.showBar]).toEqual([true, '', true]);
    expect(tag.hpFrac).toBeCloseTo(0.5);
    expect(nametagFor({ type: 'zombie', health: 60, maxHealth: 60, passive: false }, 20).visible).toBe(false);
    const elite = nametagFor({ type: 'zombie', health: 60, maxHealth: 60, passive: false, elite: 'champion' }, 20);
    expect([elite.visible, elite.showBar]).toEqual([true, true]);
    expect(elite.text).toBeTruthy();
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
