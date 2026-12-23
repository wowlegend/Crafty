import { describe, it, expect } from 'vitest';
import { legendCrest } from './legendCrests.js';
import { BEAST_ELEMENTS } from './beastForms.ts';
import { CREATURE_DEFS } from '../game/creatureRoster.js';

describe('a bound legendary\'s colour on the beast form', () => {
  it('each form burns in its own element\'s legendary\'s colour, only once it is bound', () => {
    for (const el of BEAST_ELEMENTS) {
      const legend = CREATURE_DEFS.find((d) => d.legend && d.el === el);
      expect(legendCrest(el, []), `${el}: a colour with nothing bound`).toBeNull();
      expect(legendCrest(el, CREATURE_DEFS.filter((d) => d.id !== legend.id).map((d) => d.id)), `${el}: another creature's bind gave it`).toBeNull();
      expect(Object.values(legend.pal).map((c) => c.toLowerCase()), `${el}: not ${legend.id}'s colour`).toContain(legendCrest(el, [legend.id]));
    }
  });
});
