// plus.ts: how much stronger one weapon has been made than another of its name, +1 to +20 (store weaponTemper, by the weapon's name). The dark does it: what is
// won on a step of it (game/dark.ts) comes out of its crate that strong, and the weapon a step is held with takes it in. Mara does it for coins, as deep
// as the player has held, so that no blade they love is left behind.
import { heldTo, MARK_EVERY, type Dark } from './dark.ts';
import { TEMPER_MAX, weaponByName, type Rarity } from './weapons.ts';
import { getItemSlot } from './equipment.ts';
import type { ItemName } from '../data/items.ts';

export type Tempers = Readonly<Record<string, number>>;
export const plusOf = (tempers: Tempers | null | undefined, name: string | null | undefined): number => (name && tempers?.[name]) || 0;
/** `name` at least `to` stronger. The same record when it is already. */
export const madeAtLeast = (tempers: Tempers, name: string, to: number): Tempers => {
  const plus = Math.min(TEMPER_MAX, Math.floor(to) || 0);
  return plus > plusOf(tempers, name) ? { ...tempers, [name]: plus } : tempers;
};

/** How often the dark has marked it: once for every five, as it marks the Hearth's fire (game/dark.ts marksOf). It shows on the blade (render/BladeLife.tsx). */
export const marksOn = (tempers: Tempers | null | undefined, name: string | null | undefined) => Math.floor(plusOf(tempers, name) / MARK_EVERY);

/** As far as Mara goes for anybody, and for who has gone deeper as deep as they have held, which the strongest they own tells too. `away`: in a friend's world, whose dark it is
 *  (net/guestSave.ts): no step of it is theirs. */
const FOR_ANYBODY = 5;
export const maraGoesTo = (dark: Dark, tempers: Tempers = {}, away = false) => Math.min(TEMPER_MAX, Math.max(FOR_ANYBODY, away ? 0 : heldTo(dark), ...Object.values(tempers)));
/** What she asks for the first of them, by how rare the weapon is; the next costs as much more each time. */
const ASKS: Readonly<Record<Rarity, number>> = { common: 20, uncommon: 30, rare: 40, legendary: 50, mythic: 60 };
export const plusPrice = (name: string, plus: number) => ASKS[weaponByName(name)?.rarity ?? 'common'] * (plus + 1);

/** The next one for `name`: what it costs and comes to, or null where she goes no further. */
export function nextPlus(tempers: Tempers, dark: Dark, name: ItemName | null | undefined, away = false): { name: ItemName; to: number; price: number } | null {
  if (!name || getItemSlot(name) !== 'weapon') return null;
  const plus = plusOf(tempers, name);
  return plus < maraGoesTo(dark, tempers, away) ? { name, to: plus + 1, price: plusPrice(name, plus) } : null;
}

/** What somebody's page says of theirs. */
export const plusTold = (n: unknown) => (typeof n === 'number' && n > 0 ? Math.min(TEMPER_MAX, Math.floor(n)) : 0);

/** What a save says of them: weapons there are, each a whole number. */
export function liveTempers(saved: unknown): Record<string, number> {
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {};
  return Object.fromEntries(Object.entries(saved).map(([name, n]) => [name, Math.min(TEMPER_MAX, Math.max(0, Math.floor(Number(n)) || 0))] as const).filter(([name, n]) => n > 0 && getItemSlot(name) === 'weapon'));
}
