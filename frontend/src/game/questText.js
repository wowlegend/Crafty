// questText.js — what a quest says, in a locale. A hunt (a quest with a `mobType`) names its creature by the locale's
// `mob.<type>.<form>` noun, with the count in the plural form the locale's rules pick. In English that noun is
// MOB_TYPES[type].displayName, the word on the creature's nametag; every other locale's nouns are written by hand in
// src/i18n/strings.js and the nametag shows the English word in every locale, so they can differ from it. Its title is
// `quest.<id>.title`.
// Every other quest is authored in English where it is defined, and translated by its id (i18n/names.js). A hunt's text is built from its id and mob key alone, never
// from the words a save carried, so a hunt saved under an older name reads the current one.
// Pure: `t(key, vars)` translates in `locale`, the caller's pairing (useT() and the store's locale, or i18n's tIn).
import { MOB_TYPES } from './mobTypes.js';
import { STRINGS } from '../i18n/strings.js';
import { named } from '../i18n/names.js';

/** The plural form `count` takes in `locale`: 'one' or 'other' (a locale's other categories read as 'other'). */
export function pluralForm(locale, count) {
  return new Intl.PluralRules(locale).select(count) === 'one' ? 'one' : 'other';
}

/** The creature `type` named in `locale` for `count` of them; a type the registry lacks reads as itself. */
export function mobNoun(t, locale, type, count) {
  if (!Object.prototype.hasOwnProperty.call(MOB_TYPES, type)) return String(type);
  return t(`mob.${type}.${pluralForm(locale, count)}`);
}

const isHunt = (quest) => !!quest && typeof quest.mobType === 'string' && quest.mobType.length > 0;

/** Where a quest that is no hunt keeps its words: its own id, or `bounty` for each of the endless ones, by its number. */
const wordsOf = (quest) => {
  const bounty = /^bounty_(\d+)$/.exec(quest?.id);
  return { key: `quest.${bounty ? 'bounty' : quest?.id}`, vars: { count: quest?.target, n: bounty ? Number(bounty[1]) + 1 : 0 } };
};
const authored = (t, quest, part, english) => {
  const { key, vars } = wordsOf(quest);
  return named(t, `${key}.${part}`, english ?? '', vars);
};

/** A quest's title in `locale`. */
export function questTitle(t, locale, quest) {
  if (!isHunt(quest)) return authored(t, quest, 'title', quest?.title);
  return named(t, `quest.${quest.id}.title`, quest.title ?? '', { mob: mobNoun(t, locale, quest.mobType, 1) });
}

/** A quest's objective in `locale`: a hunt's from its count and its creature. */
export function questDescription(t, locale, quest) {
  if (!isHunt(quest)) return authored(t, quest, 'desc', quest?.description);
  return t('quest.defeatType', { count: quest.target, mob: mobNoun(t, locale, quest.mobType, quest.target) });
}

/** Who gives a quest and what they say of it (game/questLore.js), '' for a quest nobody speaks for. */
export const questGiver = (t, quest) => (quest?.giver ? authored(t, quest, 'giver', quest.giver) : '');
export const questLore = (t, quest) => (quest?.lore ? authored(t, quest, 'lore', quest.lore) : '');

/** A quest's title as a notification var, by its keys, so a toast reads it in the language shown when it is shown
 *  (ui/notifications.js). */
export function questTitleVar(quest) {
  if (!isHunt(quest)) { const { key, vars } = wordsOf(quest); return { key: `${key}.title`, vars, or: quest?.title ?? '' }; }
  const key = `quest.${quest.id}.title`;
  if (!Object.prototype.hasOwnProperty.call(STRINGS.en, key)) return quest.title ?? '';
  return { key, vars: { mob: { key: `mob.${quest.mobType}.one` } } };
}
