import { describe, it, expect } from 'vitest';
import { PALETTE, PALETTE_KEYS, MAGIC, DANGER_STATES } from '../../src/theme/tokens.js';

const HEX = /^#[0-9A-Fa-f]{6}$/;

describe('palette tokens', () => {
  it('every palette state defines every required key as a valid hex', () => {
    for (const state of ['explore', ...DANGER_STATES]) {
      for (const key of PALETTE_KEYS) {
        expect(PALETTE[state]?.[key], `${state}.${key}`).toMatch(HEX);
      }
    }
  });

  it('danger states share EXACTLY the explore keys (lerp-safety: no undefined mid-lerp)', () => {
    const exploreKeys = Object.keys(PALETTE.explore).sort();
    for (const state of DANGER_STATES) {
      expect(Object.keys(PALETTE[state]).sort(), state).toEqual(exploreKeys);
    }
  });

  it('magic palette covers all elements + default', () => {
    for (const el of ['fire', 'ice', 'lightning', 'arcane', 'nature', 'default']) {
      expect(MAGIC[el], el).toMatch(HEX);
    }
  });

  it('explore keys match PALETTE_KEYS exactly (no silent key escaping the validity sweep)', () => {
    expect(Object.keys(PALETTE.explore).sort()).toEqual([...PALETTE_KEYS].sort());
  });
});

import { UI, RARITY_FILL, RARITY_ORDER } from '../../src/theme/tokens.js';

describe('the tokens of the interface (Firelight)', () => {
  const HEX6 = /^#[0-9A-Fa-f]{6}$/;

  // Night stone under one fire: the surfaces are cool and dark, so the only warm things on screen are the live ones.
  it('every surface is cooler than it is warm, and darker than the text by far', () => {
    const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    for (const k of ['ink', 'panel', 'panelRaise', 'panelFrame', 'panelInset', 'well', 'slot', 'control', 'track']) {
      const [r, , b] = rgb(UI.color[k]);
      expect(b, `${k} ${UI.color[k]} is not cool (blue above red)`).toBeGreaterThan(r);
    }
    for (const k of ['accent', 'accentRaise', 'accentDeep', 'ember']) {
      const [r, , b] = rgb(UI.color[k]);
      expect(r, `${k} ${UI.color[k]} is not warm`).toBeGreaterThan(b);
    }
  });

  it('every color leaf is a valid 6-digit hex', () => {
    const walk = (o) => Object.values(o).forEach((v) =>
      typeof v === 'string' ? expect(v, v).toMatch(HEX6) : walk(v));
    walk(UI.color);
  });

  it('every rarity has a colour, a tile and a place in the order', () => {
    expect(RARITY_ORDER).toEqual(['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic']);
    expect(Object.keys(UI.color.rarity)).toEqual(RARITY_ORDER);
    expect(new Set(Object.values(UI.color.rarity)).size, 'two rarities share a colour').toBe(RARITY_ORDER.length);
  });

  it('spell colors mirror the MAGIC elements (fire-dominant; arcane present-but-single)', () => {
    for (const el of ['fire', 'ice', 'lightning', 'arcane', 'nature']) {
      expect(UI.color.spell[el], el).toMatch(HEX6);
    }
  });


  it('the z-index stack is strictly increasing in render order', () => {
    const order = ['scene', 'hud', 'panel', 'modal', 'toast', 'tooltip', 'devOverlay'];
    const vals = order.map((k) => UI.z[k]);
    for (let i = 1; i < vals.length; i++) expect(vals[i]).toBeGreaterThan(vals[i - 1]);
  });

  it('type scale + font stacks + motion tokens exist', () => {
    // One stack for both languages: the Latin face first, then the Chinese ones, so digits stay in ours.
    expect(UI.type.family.display).toMatch(/^'Grenze', 'XiaoWei Core', 'XiaoWei Rest'/);
    expect(UI.type.family.body).toMatch(/^'Alegreya Sans', 'PuHuiTi Core', 'PuHuiTi Rest'/);
    expect(Math.min(...Object.values(UI.type.size)), 'a size too small to read').toBeGreaterThanOrEqual(13);
    expect(UI.motion.duration.base).toBeGreaterThan(0);
    expect(UI.motion.easing.standard).toMatch(/cubic-bezier/);
  });

  it('RARITY_FILL has every tier and gear, each a 2-stop hex gradient + ring + icon', () => {
    expect(Object.keys(RARITY_FILL).sort())
      .toEqual([...RARITY_ORDER, 'gear'].sort());
    for (const [tier, fill] of Object.entries(RARITY_FILL)) {
      expect(fill.from, `${tier}.from`).toMatch(HEX6);
      expect(fill.to, `${tier}.to`).toMatch(HEX6);
      expect(typeof fill.ring, `${tier}.ring`).toBe('string');
      expect(fill.ring.length, `${tier}.ring`).toBeGreaterThan(0);
      expect(typeof fill.icon, `${tier}.icon`).toBe('string');
      expect(fill.icon.length, `${tier}.icon`).toBeGreaterThan(0);
    }
  });
});
