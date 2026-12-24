/**
 * relics.ts — the relics loot brings and the one relic slot holds (DECISIONS 2026-10-28 W1-H item 6). Each relic changes
 * one Aspect verb: `mod.add` is what it adds at tier I, and it counts once per tier (wornAdds). Keyed by display name, as
 * loot and the inventory are (data/lootTables.js, `inventory.blocks`). Pure data.
 */
import type { Rune } from '../powers/runes.ts';
import { SNARE_ARC } from './soulbind.js';

// What each does in words, at the tier it is tempered to, is ui/relicText.js, through the locale.
interface Relic {
  /** The Aspect verb it changes, and how. */
  readonly verb: 'roar' | 'snare';
  readonly power?: undefined;
  readonly rune?: undefined;
  readonly n?: undefined;
  readonly mod: { readonly key: 'roarSec' | 'snareArc'; readonly add: number };
}
export const RELICS = Object.freeze({
  'Ember Fang': Object.freeze({ verb: 'roar', mod: Object.freeze({ key: 'roarSec', add: 4 }) }),
  'Snare Knot': Object.freeze({ verb: 'snare', mod: Object.freeze({ key: 'snareArc', add: SNARE_ARC }) }),
} as const satisfies Record<string, Relic>);

export type BattlePower = 'storm' | 'burst' | 'blood' | 'echo' | 'winter' | 'glass' | 'thorns' | 'blades';
/** A relic that changes a fight itself (arms/relicPowers.ts): `n` is its number at tiers I, II and III. */
interface BattleRelic { readonly power: BattlePower; readonly n: readonly number[]; readonly rune?: undefined; readonly verb?: undefined; readonly mod?: undefined }
export const BATTLE_RELICS = Object.freeze({
  'Storm Anklet': Object.freeze({ power: 'storm', n: Object.freeze([3, 4, 6]) }), // a dodge calls lightning down on the n nearest
  'Last Word': Object.freeze({ power: 'burst', n: Object.freeze([40, 55, 70]) }), // a kill bursts for n% of its health
  'Blood Cup': Object.freeze({ power: 'blood', n: Object.freeze([8, 11, 15]) }), // a kill heals n% of yours
  'Echo Bell': Object.freeze({ power: 'echo', n: Object.freeze([60, 80, 100]) }), // a heavy lands again at n%
  'Winter Heart': Object.freeze({ power: 'winter', n: Object.freeze([2, 3, 4]) }), // a perfect dodge freezes for n seconds
  'Glass Fang': Object.freeze({ power: 'glass', n: Object.freeze([60, 80, 100]) }), // n% more dealt, half as much again taken
  'Thorn Heart': Object.freeze({ power: 'thorns', n: Object.freeze([2, 3, 4]) }), // what strikes you takes it back n times over
  'Ghost Blades': Object.freeze({ power: 'blades', n: Object.freeze([2, 3, 4]) }), // n blades of light circle you
} as const satisfies Record<string, BattleRelic>);
/** A relic that is a rune, and answers a kill beside the one worn there (powers/build.ts). */
interface RuneRelic { readonly rune: Extract<Rune, 'pull-kill' | 'weave-kill'>; /** How many it reaches at tiers I to III (powers/runes/). */ readonly n: readonly number[]; readonly power?: undefined; readonly verb?: undefined; readonly mod?: undefined }
export const RUNE_RELICS = Object.freeze({
  Lodestone: Object.freeze({ rune: 'pull-kill', n: Object.freeze([3, 4, 5]) }),
  'Prism Shard': Object.freeze({ rune: 'weave-kill', n: Object.freeze([3, 4, 5]) }),
} as const satisfies Record<string, RuneRelic>);
export type RelicName = keyof typeof RELICS | keyof typeof BATTLE_RELICS | keyof typeof RUNE_RELICS;
type AnyRelic = Relic | BattleRelic | RuneRelic;
export const ALL_RELICS: Readonly<Record<RelicName, AnyRelic>> = Object.freeze({ ...RELICS, ...BATTLE_RELICS, ...RUNE_RELICS });
/** The rune the worn relic is, and how great, or null. */
export function wornRune(s: Wearer): readonly [Rune, number] | null {
  const relic = relicByName(s?.equipment?.relic);
  return relic?.rune ? [relic.rune, relicTier(s.relicTiers, s.equipment?.relic)] : null;
}

export const isRelic = (name: unknown): name is RelicName => typeof name === 'string' && Object.hasOwn(ALL_RELICS, name);
/** The relic named `name`, or null. */
export const relicByName = (name: unknown): AnyRelic | null => (isRelic(name) ? ALL_RELICS[name] : null);

type Wearer = { equipment?: { relic?: string | null } | null; relicTiers?: unknown; riftPowers?: RiftPowers | null };
/** What the Ember Rift's boons add for as long as a run lasts (missions/rift/run.ts): to a battle power, to every blow dealt,
 *  and off every blow taken, in percent. */
export type RiftPowers = Partial<Record<BattlePower | 'might' | 'hide' | 'blizzard' | 'bladestorm' | 'bloodthorn', number>>;
/** How strong the battle power `power` is on the player of store state `s`: its number at the relic's tier and the Rift's, or 0. */
export function wornPower(s: Wearer, power: BattlePower) {
  const relic = relicByName(s?.equipment?.relic);
  const worn = relic?.power === power ? relic.n[relicTier(s.relicTiers, s.equipment?.relic) - 1] ?? 0 : 0;
  return worn + (s?.riftPowers?.[power] ?? 0);
}
/** What the worn relic adds to `key`, the roar's seconds or the snare's arc. */
export function wornAdds(s: Wearer, key: Relic['mod']['key']) {
  const relic = relicByName(s?.equipment?.relic);
  return relic?.mod?.key === key ? relic.mod.add * relicTier(s.relicTiers, s.equipment?.relic) : 0;
}
/** What a blow is multiplied by for the Glass Fang and the Rift's might, and what one taken is. */
export const glassDealt = (s: Wearer) => (1 + wornPower(s, 'glass') / 100) * (1 + (s?.riftPowers?.might ?? 0) / 100);
export const glassTaken = (s: Wearer) => (wornPower(s, 'glass') ? 1.5 : 1) * (1 - (s?.riftPowers?.hide ?? 0) / 100);

// Mara's Forge tempers a relic (game/forge.js): at tier N its modifier counts N times. The tier belongs to the relic, not
// the slot, so a relic swapped out keeps it.
export const RELIC_MAX_TIER = 3;

/** The tier of relic `name` in a saved `relicTiers` map: 1 for a relic never tempered or an unreadable entry. */
export function relicTier(relicTiers: unknown, name: string | null | undefined): number {
  if (!name || !relicByName(name) || !relicTiers || typeof relicTiers !== 'object') return 1;
  const raw = Object.hasOwn(relicTiers, name) ? Math.floor(Number((relicTiers as Record<string, unknown>)[name])) : 1;
  return Number.isFinite(raw) ? Math.min(RELIC_MAX_TIER, Math.max(1, raw)) : 1;
}

/** A saved `relicTiers` map kept to the relics that exist, each tier read by relicTier, tier I left out. Pure. */
export function normalizeRelicTiers(relicTiers: unknown) {
  const out: Partial<Record<RelicName, number>> = {};
  for (const name of Object.keys(ALL_RELICS) as RelicName[]) {
    const tier = relicTier(relicTiers, name);
    if (tier > 1) out[name] = tier;
  }
  return out;
}
