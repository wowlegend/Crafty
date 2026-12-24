// names.js — what a friend is called, and which colour is theirs.
//
// A name is two indexes, [adjective, noun], into the lists below. No player ever types one and no text crosses the
// network, so a stranger's browser can put nothing on a child's screen that is not written here. Every one of the 576
// pairs has to be harmless in both languages: check a new word against the whole other list before adding it.

import { isInt } from './messages.ts';
import type { NamePair } from './messages.ts';

type Words = readonly (readonly [en: string, zh: string])[];
const ADJECTIVES: Words = [
  ['Brave', '勇敢'], ['Merry', '快活'], ['Swift', '飞快'], ['Gentle', '温和'], ['Lucky', '幸运'], ['Clever', '聪明'],
  ['Sunny', '阳光'], ['Bright', '明朗'], ['Jolly', '开朗'], ['Kind', '善良'], ['Noble', '高贵'], ['Quiet', '安静'],
  ['Bold', '豪迈'], ['Golden', '金色'], ['Amber', '琥珀色'], ['Mighty', '强壮'], ['Nimble', '灵巧'], ['Starry', '璀璨'],
  ['Loyal', '忠诚'], ['Curious', '好奇'], ['Snowy', '雪白'], ['Daring', '无畏'], ['Cheery', '欢乐'], ['Patient', '耐心'],
];

const NOUNS: Words = [
  ['Fox', '狐狸'], ['Otter', '水獭'], ['Badger', '小獾'], ['Hare', '野兔'], ['Owl', '猫头鹰'], ['Robin', '知更鸟'],
  ['Falcon', '猎鹰'], ['Lynx', '猞猁'], ['Heron', '苍鹭'], ['Deer', '小鹿'], ['Puffin', '海鹦'], ['Dolphin', '海豚'],
  ['Penguin', '企鹅'], ['Hedgehog', '刺猬'], ['Squirrel', '松鼠'], ['Koala', '考拉'], ['Ranger', '游侠'], ['Knight', '骑士'],
  ['Voyager', '旅人'], ['Explorer', '探险家'], ['Wizard', '魔法师'], ['Captain', '船长'], ['Sailor', '水手'], ['Baker', '面包师'],
];

const column = (list: Words, i: 0 | 1) => Object.freeze(list.map((w) => w[i]));
/** The words by locale, for a picker: NAME_WORDS.en.adjectives[pair[0]], NAME_WORDS.en.nouns[pair[1]]. */
export const NAME_WORDS = Object.freeze({
  en: Object.freeze({ adjectives: column(ADJECTIVES, 0), nouns: column(NOUNS, 0) }),
  'zh-CN': Object.freeze({ adjectives: column(ADJECTIVES, 1), nouns: column(NOUNS, 1) }),
});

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

const isIndex = (v: unknown, list: Words) => isInt(v) && v >= 0 && v < list.length;

/** `value` as a name pair: a fresh [adjective, noun] with both in range, or [0, 0] for anything else. */
export function cleanName(value: unknown): NamePair {
  return Array.isArray(value) && value.length === 2 && isIndex(value[0], ADJECTIVES) && isIndex(value[1], NOUNS)
    ? [value[0], value[1]] : [0, 0];
}

/** The name as shown: "Brave Otter", or "勇敢的水獭" where `locale` is zh-CN. */
export function nameText(value: unknown, locale = 'en'): string {
  const [a, b] = cleanName(value);
  return locale === 'zh-CN' ? `${ADJECTIVES[a][1]}的${NOUNS[b][1]}` : `${ADJECTIVES[a][0]} ${NOUNS[b][0]}`;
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
