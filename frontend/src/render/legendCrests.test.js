import { describe, it, expect } from 'vitest';
import { legendCrest, CREST_LEGEND } from './legendCrests.js';
import { beastAvatarParts, BEAST_AVATAR_ELEMENTS } from './beastAvatarParts.js';
import { CREATURE_DEFS } from '../game/creatureRoster.js';

describe('a bound legendary\'s crest on the beast form', () => {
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
