import { describe, it, expect } from 'vitest';
import { beastAvatarParts, BEAST_AVATAR_ELEMENTS, legendCrest, CREST_LEGEND } from './beastAvatarParts.js';
import { CREATURE_DEFS } from '../game/creatureRoster.js';

// S2-B1-M7b: the beast avatar's box-construction is pure data -> the per-form silhouettes (the
// content-variety / grayscale test) are unit-checkable; BeastAvatar.jsx renders them + the glow layers.

describe('beastAvatarParts', () => {
  it('covers the 4 beast elements; unknown -> null', () => {
    expect(BEAST_AVATAR_ELEMENTS.sort()).toEqual(['arcane', 'fire', 'ice', 'lightning']);
    expect(beastAvatarParts('mythic')).toBeNull();
    expect(beastAvatarParts(null)).toBeNull();
  });

  it('every form has a color, a near-white core tint, >=1 box, a core, and a positive aura', () => {
    for (const el of BEAST_AVATAR_ELEMENTS) {
      const p = beastAvatarParts(el);
      expect(p.bodyColor).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(p.glowColor).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(p.coreColor).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(p.boxes.length).toBeGreaterThanOrEqual(1);
      expect(p.aura).toBeGreaterThan(0);
      expect(p.core.radius).toBeGreaterThan(0);
      for (const b of p.boxes) {
        expect(b.pos).toHaveLength(3);
        expect(b.size).toHaveLength(3);
        expect(b.size.every((s) => s > 0)).toBe(true); // no zero/negative box dims
        expect(b.rot).toHaveLength(3);
      }
    }
  });

  it('the 4 silhouettes are genuinely DISTINCT in mass (height + footprint), not recolors (sampler-trap)', () => {
    const sig = (el) => {
      const p = beastAvatarParts(el);
      const maxW = Math.max(...p.boxes.map((b) => b.size[0]));
      const maxD = Math.max(...p.boxes.map((b) => b.size[2]));
      return `${p.height}|${maxW.toFixed(2)}|${maxD.toFixed(2)}`;
    };
    const sigs = BEAST_AVATAR_ELEMENTS.map(sig);
    expect(new Set(sigs).size).toBe(BEAST_AVATAR_ELEMENTS.length);
    // and the design intent: bull widest, golem/hawk tallest, comet shortest+thin
    const h = Object.fromEntries(BEAST_AVATAR_ELEMENTS.map((el) => [el, beastAvatarParts(el).height]));
    expect(h.ice).toBe(Math.min(...Object.values(h))); // the bull brute is the LOWEST, heaviest-grounded mass
    expect(h.fire).toBe(Math.max(...Object.values(h))); // the reared DRAGON towers tallest
  });

  it('each form wears its own element\'s legendary\'s crest, in that legendary\'s colours, only once it is bound', () => {
    for (const el of BEAST_AVATAR_ELEMENTS) {
      const legend = CREATURE_DEFS.find((d) => d.legend && d.el === el);
      expect(CREST_LEGEND[el], `${el}: the crest is not its element's legendary's`).toBe(legend.id);
      expect(legendCrest(el, []), `${el}: a crest with nothing bound`).toBeNull();
      expect(legendCrest(el, CREATURE_DEFS.filter((d) => d.id !== legend.id).map((d) => d.id)), `${el}: another creature's bind gave the crest`).toBeNull();
      const crest = legendCrest(el, [legend.id]);
      expect(crest.length, `${el}: an empty crest`).toBeGreaterThan(2);
      const palette = Object.values(legend.pal).map((c) => c.toLowerCase());
      expect(crest.map((b) => b.color).filter((c) => !palette.includes(c)), `${el}: a crest colour is not ${legend.id}'s`).toEqual([]);
      const { height } = beastAvatarParts(el);
      expect(crest.filter((b) => b.pos[1] < 0.5 || b.pos[1] > height + 0.3).map((b) => b.pos), `${el}: a crest box is off the form's body`).toEqual([]);
    }
  });
});

