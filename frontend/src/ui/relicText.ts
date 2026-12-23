// relicText.ts — a relic's change in words at a given tier. The amount comes from foldVerbMods, the fold every verb site
// reads (game/verbMods.js), folded over the relic alone: the words are the relic's own share and follow its tier and
// modifier. They leave out a talent that moves the same key (Wide Snare adds to snareArc, game/talentTree.js).
import { relicByName } from '../game/relics.ts';
import { foldVerbMods, VERB_BASE } from '../game/verbMods.ts';
import type { Rune } from '../powers/runes.ts';
import type { Vars } from '../i18n/i18n.ts';

/** Roman numerals for the tiers a relic can reach (game/relics.js RELIC_MAX_TIER). */
export const TIER_NUMERAL = Object.freeze(['', 'I', 'II', 'III']);

type Verb = NonNullable<NonNullable<ReturnType<typeof relicByName>>['verb']>;
// Each verb's string key, and the amounts English writes as a word ("one more", "twice"), which take their own key.
const WORDS: Readonly<Record<Verb, Readonly<{ all: string; [n: number]: string }>>> = Object.freeze({
  roar: { all: 'relic.roar' },
  snare: { all: 'relic.snare', 2: 'relic.snare.two' },
});

/** Said before the menu's chunk, which has the runes' own words, may be in. */
const RUNE_WORDS: Readonly<Partial<Record<Rune, string>>> = Object.freeze({ 'pull-kill': 'relic.debris', 'weave-kill': 'relic.passing' });

/** What relic `name` does at `tier`, through `t`; '' for a name no relic has. */
export function relicEffectText(t: (key: string, vars?: Vars) => string, name: string, tier: number) {
  const relic = relicByName(name);
  const at = (of: readonly number[]) => ({ n: of[Math.min(of.length, Math.max(1, tier)) - 1] });
  if (relic?.power) return t(`relic.power.${relic.power}`, at(relic.n));
  if (relic?.rune) return t(RUNE_WORDS[relic.rune] ?? '', at(relic.n));
  if (!relic?.verb) return '';
  const words = WORDS[relic.verb];
  const { key } = relic.mod;
  const folded = foldVerbMods({}, name, tier)[key];
  // The snare's aim reads as a multiple of its base arc; every other verb as the amount the relic adds.
  const n = Math.round(key === 'snareArc' ? folded / VERB_BASE.snareArc : folded - VERB_BASE[key]);
  return t(words[n] || words.all, { n });
}
