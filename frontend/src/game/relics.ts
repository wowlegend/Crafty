/** relics.ts: the relics loot brings and the one relic slot holds, by display name, as loot and the inventory are. What each does in words is
 *  ui/relicText.ts. */
import type { Rune } from '../powers/runes.ts';
import { SNARE_ARC } from './soulbind.js';

/** One that changes a verb: `mod.add` is what it adds at tier I, once for each tier. */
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
/** What a lord of the dark's gift does (LORD_GIFTS). */
export type GiftPower = 'coal' | 'shard' | 'face' | 'seed' | 'gullet' | 'lamps' | 'claw' | 'night' | 'fingers' | 'second';
/** A relic that changes a fight itself (arms/relicPowers.ts): `n` is its number at tiers I, II and III. */
interface BattleRelic { readonly power: BattlePower; readonly n: readonly number[]; readonly rune?: undefined; readonly verb?: undefined; readonly mod?: undefined }
const BATTLE_RELICS = Object.freeze({
  'Storm Anklet': Object.freeze({ power: 'storm', n: Object.freeze([3, 4, 6]) }), // a dodge calls lightning down on the n nearest
  'Last Word': Object.freeze({ power: 'burst', n: Object.freeze([40, 55, 70]) }), // a kill bursts for n% of its health
  'Blood Cup': Object.freeze({ power: 'blood', n: Object.freeze([8, 11, 15]) }), // a kill heals n% of yours
  'Echo Bell': Object.freeze({ power: 'echo', n: Object.freeze([60, 80, 100]) }), // a heavy lands again at n%
  'Winter Heart': Object.freeze({ power: 'winter', n: Object.freeze([2, 3, 4]) }), // a perfect dodge freezes for n seconds
  'Glass Fang': Object.freeze({ power: 'glass', n: Object.freeze([60, 80, 100]) }), // n% more dealt, half as much again taken
  'Thorn Heart': Object.freeze({ power: 'thorns', n: Object.freeze([2, 3, 4]) }), // what strikes you takes it back n times over
  'Ghost Blades': Object.freeze({ power: 'blades', n: Object.freeze([2, 3, 4]) }), // n blades of light circle you
} as const satisfies Record<string, BattleRelic>);
interface LordGift { readonly power: GiftPower; readonly n: readonly number[]; readonly rune?: undefined; readonly verb?: undefined; readonly mod?: undefined }
/** What a lord of the dark leaves, one for each nature it can have (night/lords/rules.ts), and nothing else does: no kill, crate or shop. Each is a
 *  way to play with a price or a condition (arms/lordGifts.ts). */
export const LORD_GIFTS = Object.freeze({
  'Unburnt Coal': Object.freeze({ power: 'coal', n: Object.freeze([2, 3, 4]) }), // fire heals, n% a second beside one; all else hurts a fifth more
  'Mirror Shard': Object.freeze({ power: 'shard', n: Object.freeze([120, 170, 220]) }), // a parry or a perfect dodge throws a spell of n%
  'Stone Face': Object.freeze({ power: 'face', n: Object.freeze([30, 38, 46]) }), // n% less from in front, half as much again from behind
  'Hollow Seed': Object.freeze({ power: 'seed', n: Object.freeze([4, 3, 2]) }), // one kill in n gets up and fights for you
  'Dry Gullet': Object.freeze({ power: 'gullet', n: Object.freeze([8, 11, 14]) }), // n% more dealt for each kill, to five, till a blow lands on you
  'Borrowed Lamps': Object.freeze({ power: 'lamps', n: Object.freeze([26, 20, 14]) }), // three lamps each take a blow, and light again in n seconds; with none lit, half as much again
  'Burrow Claw': Object.freeze({ power: 'claw', n: Object.freeze([110, 150, 200]) }), // the ground you dodge from bursts for n%
  'Night Lamp': Object.freeze({ power: 'night', n: Object.freeze([35, 45, 60]) }), // n% more dealt by night, a quarter less by day
  'Light Fingers': Object.freeze({ power: 'fingers', n: Object.freeze([60, 80, 110]) }), // a heavy blow throws your last spell too, at n%
  'Second Skin': Object.freeze({ power: 'second', n: Object.freeze([35, 50, 70]) }), // once between dawns a fall leaves you standing with n%
} as const satisfies Record<string, LordGift>);
export type GiftName = keyof typeof LORD_GIFTS;
export const isGift = (name: unknown): name is GiftName => typeof name === 'string' && Object.hasOwn(LORD_GIFTS, name);
/** A relic that is a rune, and answers a kill beside the one worn there (powers/build.ts). */
interface RuneRelic { readonly rune: Extract<Rune, 'pull-kill' | 'weave-kill'>; /** How many it reaches at tiers I to III (powers/runes/). */ readonly n: readonly number[]; readonly power?: undefined; readonly verb?: undefined; readonly mod?: undefined }
export const RUNE_RELICS = Object.freeze({
  Lodestone: Object.freeze({ rune: 'pull-kill', n: Object.freeze([3, 4, 5]) }),
  'Prism Shard': Object.freeze({ rune: 'weave-kill', n: Object.freeze([3, 4, 5]) }),
} as const satisfies Record<string, RuneRelic>);
export type RelicName = keyof typeof RELICS | keyof typeof BATTLE_RELICS | keyof typeof RUNE_RELICS | GiftName;
type AnyRelic = Relic | BattleRelic | RuneRelic | LordGift;
export const ALL_RELICS: Readonly<Record<RelicName, AnyRelic>> = Object.freeze({ ...RELICS, ...BATTLE_RELICS, ...RUNE_RELICS, ...LORD_GIFTS });
/** Where relics are worn. The second place opens to whoever has lit all five lanterns of a Lantern Road in one go, the third to whoever flew on and lit ten. */
export const RELIC_PLACES = ['relic', 'relic2', 'relic3'] as const;
export type RelicPlace = (typeof RELIC_PLACES)[number];
export const PLACE_AT: Readonly<Record<RelicPlace, number>> = { relic: 0, relic2: 5, relic3: 10 };
/** The places open to them. */
export const relicPlaces = (s: { roadPaid?: { most?: number } | null }) => RELIC_PLACES.filter((p) => (s.roadPaid?.most ?? 0) >= PLACE_AT[p]);
/** The relics worn, each with its tier. */
export function wornRelics(s: Wearer): (readonly [RelicName, number])[] {
  const e = s?.equipment, out: (readonly [RelicName, number])[] = [];
  if (e) for (const p of RELIC_PLACES) { const name = e[p]; if (isRelic(name) && !out.some(([n]) => n === name)) out.push([name, relicTier(s.relicTiers, name)]); }
  return out;
}
/** The runes that the worn relics are, and how great. */
export const wornRunes = (s: Wearer): (readonly [Rune, number])[] => wornRelics(s).flatMap(([name, tier]) => { const { rune } = ALL_RELICS[name]; return rune ? [[rune, tier] as const] : []; });

export const isRelic = (name: unknown): name is RelicName => typeof name === 'string' && Object.hasOwn(ALL_RELICS, name);
/** The relic named `name`, or null. */
export const relicByName = (name: unknown): AnyRelic | null => (isRelic(name) ? ALL_RELICS[name] : null);

type Wearer = { equipment?: { [P in RelicPlace]?: string | null } | null; relicTiers?: unknown; riftPowers?: RiftPowers | null };
/** What the Ember Rift's boons add for as long as a run lasts (missions/rift/run.ts): to a battle power, to every blow dealt,
 *  and off every blow taken, in percent. */
export type RiftPowers = Partial<Record<BattlePower | 'might' | 'hide' | 'blizzard' | 'bladestorm' | 'bloodthorn' | 'pull' | 'pace' | 'free' | 'dry', number>>;
/** How strong the battle power `power` is on the player of store state `s`: its number at the relic's tier and the Rift's, or 0. */
export function wornPower(s: Wearer, power: BattlePower | GiftPower) {
  let sum = s?.riftPowers?.[power as BattlePower] ?? 0;
  for (const [name, tier] of wornRelics(s)) { const r = ALL_RELICS[name]; if (r.power === power) sum += r.n[tier - 1] ?? 0; }
  return sum;
}
/** What the worn relics add to `key`, the roar's seconds or the snare's arc. */
export function wornAdds(s: Wearer, key: Relic['mod']['key']) {
  let sum = 0;
  for (const [name, tier] of wornRelics(s)) { const r = ALL_RELICS[name]; if (r.mod?.key === key) sum += r.mod.add * tier; }
  return sum;
}
/** What a blow is multiplied by for the Glass Fang and the Rift's might, and what one taken is. */
export const glassDealt = (s: Wearer) => (1 + wornPower(s, 'glass') / 100) * (1 + (s?.riftPowers?.might ?? 0) / 100) * giftDealt(s);
/** The kills the Dry Gullet has swallowed since a blow last landed on its wearer (arms/lordGifts.ts counts them). */
export const gullet = { kills: 0 };
export const GULLET_MOST = 5;
const giftDealt = (s: Wearer & { isDay?: boolean }) => {
  const night = wornPower(s, 'night');
  return (night ? (s.isDay === false ? 1 + night / 100 : 0.75) : 1) * (1 + (wornPower(s, 'gullet') * gullet.kills) / 100);
};
export const glassTaken = (s: Wearer) => (wornPower(s, 'glass') ? 1.5 : 1) * (1 - (s?.riftPowers?.hide ?? 0) / 100);

// Mara's Forge tempers a relic (game/forge.ts). The tier is the relic's and not the slot's, so one taken out keeps it.
export const RELIC_MAX_TIER = 3;

/** The tier of relic `name` in a saved `relicTiers` map: 1 for a relic never tempered or an unreadable entry. */
export function relicTier(relicTiers: unknown, name: string | null | undefined): number {
  if (!name || !relicByName(name) || !relicTiers || typeof relicTiers !== 'object') return 1;
  const raw = Object.hasOwn(relicTiers, name) ? Math.floor(Number((relicTiers as Record<string, unknown>)[name])) : 1;
  return Number.isFinite(raw) ? Math.min(RELIC_MAX_TIER, Math.max(1, raw)) : 1;
}

/** A saved `relicTiers` map kept to the relics that exist, tier I left out. */
export function normalizeRelicTiers(relicTiers: unknown) {
  const out: Partial<Record<RelicName, number>> = {};
  for (const name of Object.keys(ALL_RELICS) as RelicName[]) {
    const tier = relicTier(relicTiers, name);
    if (tier > 1) out[name] = tier;
  }
  return out;
}
