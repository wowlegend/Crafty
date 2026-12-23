import { describe, it, expect } from 'vitest';
import { nametagFor } from '../../src/game/nametagData.js';
import { SNARE_HP_FRAC } from '../../src/game/soulbind.js';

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

it('the jade tell sits at the snare\'s own threshold', () => {
  const at = (health) => nametagFor({ type: 'zombie', health, maxHealth: 1000, passive: false }, 10).color, base = SNARE_HP_FRAC * 1000;
  expect(at(base)).toBe('#3DFFB0');
  expect(at(base + 1)).not.toBe('#3DFFB0');
});
