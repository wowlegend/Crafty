// questText.js — what a quest says, in a locale. A hunt (a quest with a `mobType`) names its creature by the locale's
// `mob.<type>.<form>` noun, with the count in the plural form the locale's rules pick. In English that noun is
// MOB_TYPES[type].displayName, the word on the creature's nametag; every other locale's nouns are written by hand in
// src/i18n/strings.js and the nametag shows the English word in every locale, so they can differ from it. Its title is
// `quest.<id>.title`.
// Any other quest is said by what it counts (`quest.do.<type>`), its title `quest.<id>.title`; one the dictionary lacks keeps
// the words it was authored with. A hunt's text is built from its id and mob key alone, never
// from the words a save carried, so a hunt saved under an older name reads the current one.
// Pure: `t(key, vars)` translates in `locale`, the caller's pairing (useT() and the store's locale, or i18n's tIn).
import { MOB_TYPES } from './mobTypes.ts';
import { STRINGS } from '../i18n/strings.js';
import type { Line, Say, Vars } from '../i18n/i18n.ts';
import type { NoticeVar } from '../store/gameState.ts';
import type { QuestType } from './questMatch.ts';

/** What a quest is said from. */
interface Told { readonly id: string; readonly type?: QuestType; readonly mobType?: string; readonly target: number; readonly title?: string; readonly description?: string }
type Hunt = Told & { readonly mobType: string };

/** The plural form `count` takes in `locale`: 'one' or 'other' (a locale's other categories read as 'other'). */
export function pluralForm(locale: string, count: number): 'one' | 'other' {
  return new Intl.PluralRules(locale).select(count) === 'one' ? 'one' : 'other';
}

/** The creature `type` named in `locale` for `count` of them; a type the registry lacks reads as itself. */
export function mobNoun(t: Say, locale: string, type: string, count: number): string {
  if (!Object.prototype.hasOwnProperty.call(MOB_TYPES, type)) return String(type);
  return t(`mob.${type}.${pluralForm(locale, count)}` as Line);
}

const isHunt = (quest: Told | null | undefined): quest is Hunt => !!quest && typeof quest.mobType === 'string' && quest.mobType.length > 0;

/** The dictionary's words for `key`, or the ones the quest was authored with where it has none (t() hands back the key). */
const orAuthored = (t: Say, key: string, vars: Vars | undefined, authored: string | undefined) => { const s = t(key as Line, vars); return s === key ? (authored ?? '') : s; };

/** A quest's title in `locale`. */
export function questTitle(t: Say, locale: string, quest: Told | null | undefined): string {
  if (!isHunt(quest)) return orAuthored(t, `quest.${quest?.id}.title`, undefined, quest?.title);
  // t() hands back the key it cannot find; a hunt with no title of its own keeps the one it was authored with.
  const title = t(`quest.${quest.id}.title` as Line, { mob: mobNoun(t, locale, quest.mobType, 1) });
  return title === `quest.${quest.id}.title` ? (quest.title ?? '') : title;
}

/** A quest's objective in `locale`: a hunt's from its count and its creature, any other's from its count and what it counts. */
export function questDescription(t: Say, locale: string, quest: Told | null | undefined): string {
  if (!isHunt(quest)) return orAuthored(t, `quest.do.${quest?.type}`, { count: quest?.target ?? 0 }, quest?.description);
  return t('quest.defeatType', { count: quest.target, mob: mobNoun(t, locale, quest.mobType, quest.target) });
}

/** A quest's title as a notification var: by its keys, so a toast reads it in the language shown when it is shown
 *  (ui/notifications.js); one with no key as authored. */
export function questTitleVar(quest: Told | null | undefined): NoticeVar {
  const nth = /^bounty_(\d+)$/.exec(quest?.id ?? '')?.[1];
  if (nth) return { key: 'quest.bounty.title', vars: { n: Number(nth) + 1 }, or: quest?.title }; // the menu's line, as its page says it (ui/QuestLog.jsx)
  const key = `quest.${quest?.id}.title` as Line;
  if (!Object.prototype.hasOwnProperty.call(STRINGS.en, key)) return quest?.title ?? '';
  if (!isHunt(quest)) return { key };
  return { key, vars: { mob: { key: `mob.${quest.mobType}.one` as Line } } };
}
