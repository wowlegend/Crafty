// legendCrests.js — a bound legendary's mark on its element's beast form: what burns in the beast burns in that legendary's
// colour (game/creatureRoster.js palettes). It rides the creature chunk (creatures/creatureChunk.js publishes legendCrest on
// the store), since only a world with the roster loaded can bind one; render/BeastBody.tsx draws it.
import type { Element } from './beastForms.ts';

const LEGENDS: Readonly<Record<Element, { legend: string; colour: string }>> = {
  fire: { legend: 'ashwhale', colour: '#ffd27a' },
  ice: { legend: 'aurorel', colour: '#7cf2c4' },
  lightning: { legend: 'thunderstilt', colour: '#fff7cf' },
  arcane: { legend: 'orrery', colour: '#8fd0ff' },
};

/** The colour `element`'s form burns with when `bound` (the Field Guide's bound ids) holds its legendary, else null. */
export function legendCrest(element: Element, bound: readonly string[] | null | undefined) {
  const c = LEGENDS[element];
  return c && Array.isArray(bound) && bound.includes(c.legend) ? c.colour : null;
}
