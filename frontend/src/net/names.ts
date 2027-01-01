// names.js — what a friend is called, and which colour is theirs.
//
// A name is two indexes, [adjective, noun], into the lists of data/heroNames.ts. No player ever types one and no text crosses the
// network, so a stranger's browser can put nothing on a child's screen that is not written here. Every one of the 576
// pairs has to be harmless in both languages: check a new word against the whole other list before adding it.

import { isInt } from './messages.ts';
import type { NamePair } from './messages.ts';
import { ADJECTIVES, cleanName, nameText, NOUNS, type Words } from '../data/heroNames.ts';

export { cleanName, nameText };

/**
 * The player colours, strongest contrast first, so the first few friends in are the easiest to tell apart. Every pair
 * stays apart for a player with protanopia, deuteranopia or tritanopia (names.test.js measures it): the eight differ in
 * lightness as well as hue.
 */
export const COLOURS: readonly string[] = Object.freeze([
  '#2458B8', // royal blue, the title hero's robe a shade deeper
  '#F07A2E', // ember
  '#22A088', // jade
  '#F7CF4A', // gold
  '#A878F0', // arcane violet
  '#A8204E', // crimson
  '#6CCBF0', // ice
  '#F6EFE2', // cream
]);

/** A friend's colour as a hex string, from an index into COLOURS or a colour already in it; blue for anything else. */
export function colourHex(value: unknown): string {
  if (isInt(value)) return COLOURS[value] ?? COLOURS[0];
  return COLOURS.find((c) => c === value) ?? COLOURS[0];
}

/** A player as they are named wherever they are shown: one that a program plays says so. */
export const whoText = (who: { name: unknown; agent?: boolean }, locale = 'en') => (who.agent ? `${nameText(who.name, locale)} (AI)` : nameText(who.name, locale));

/** The same where there is little room, on a map: "Otter". Their colour tells two of a kind apart. */
export const shortText = (who: { name: unknown; agent?: boolean }, locale = 'en') => `${NOUNS[cleanName(who.name)[1]][locale === 'zh-CN' ? 1 : 0]}${who.agent ? ' (AI)' : ''}`;

/** A name pair drawn with `rng`, which returns 0 to 1 as Math.random does. */
export function randomName(rng = Math.random): NamePair {
  const pick = (list: Words) => Math.min(list.length - 1, Math.max(0, Math.floor(rng() * list.length) || 0));
  return [pick(ADJECTIVES), pick(NOUNS)];
}
