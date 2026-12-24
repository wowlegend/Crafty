// bonds.ts: what two families of runes make together. Two runes of one and two of another wake the bond of the two: a new thing that
// happens (bondDeeds.ts), one for each pair. A rune made as great as it gets counts as two of its family, for its Heart and its bonds alike. Pure.
import { bonds as asked } from './on.ts';
import { PLACES, TIERS, familyOf, runeOf, type Family, type Place, type Rune } from './runes.ts';

export const BONDS = ['steel-weave', 'steel-pull', 'steel-wild', 'steel-many', 'weave-pull', 'weave-wild', 'weave-many', 'pull-wild', 'pull-many', 'wild-many'] as const;
export type Bond = (typeof BONDS)[number];
/** How many of each of its two families wake one. */
export const TO_BOND = 2;
export const isBond = (v: unknown): v is Bond => (BONDS as readonly unknown[]).includes(v);
export const familiesOf = (b: Bond) => b.split('-') as [Family, Family];

type Worn = Partial<Record<Place, Family>>;
/** How many of each family are worn. */
export function countOf(worn: Worn, tier: Partial<Record<Rune, number>>): Record<Family, number> {
  const n: Record<Family, number> = { steel: 0, weave: 0, pull: 0, wild: 0, many: 0 };
  for (const p of PLACES) { const f = worn[p]; if (f) n[f] += asked.on && (tier[runeOf(f, p)] ?? 1) >= TIERS ? 2 : 1; }
  return n;
}
export const bondsIn = (n: Record<Family, number>): Bond[] => (asked.on ? BONDS.filter((b) => familiesOf(b).every((f) => n[f] >= TO_BOND)) : []);
/** What `b` still wants, for the page: how many of each of its two. */
export const wants = (b: Bond, n: Record<Family, number>) => familiesOf(b).map((f) => [f, Math.max(0, TO_BOND - n[f])] as const).filter(([, k]) => k > 0);
/** A book's runes as families in their places. */
export const placed = (worn: Partial<Record<Place, Rune>>): Worn => Object.fromEntries(Object.entries(worn).map(([p, r]) => [p, familyOf(r!)]));
