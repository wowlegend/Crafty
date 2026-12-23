// look.ts: how much is made of a drop, by how rare it is. What every fight leaves only glints; from rare on it stands in a light of its own colour, and
// the light is taller the further it is worth running.
import { RARITY_FILL } from '../theme/tokens.ts';
import { getItemRarity } from '../data/items.ts';
import type { Tint } from './light.ts';

export interface DropLook {
  /** Its colour as the bag has it. */
  readonly colour: string;
  /** The same as light. */
  readonly light: Tint;
  /** How tall its beam stands, metres; 0 for none. */
  readonly beam: number;
  /** How brightly it shines on what is near. */
  readonly lamp: number;
  /** How high it floats over the ground. */
  readonly float: number;
}
const BEAM = { common: 0, uncommon: 0, rare: 3.2, epic: 5.5, legendary: 9, mythic: 14 } as const;
type Rank = keyof typeof BEAM;
// The bag's colours are pale, to be read on dark tiles; as light they would all be white.
const LIGHT: Record<Rank, Tint> = {
  common: [1, 0.94, 0.8], uncommon: [0.5, 1, 0.32], rare: [0.12, 0.5, 1.25], epic: [0.62, 0.2, 1.3], legendary: [1.3, 0.6, 0.1], mythic: [0.25, 1.05, 1.3],
};
const looks = Object.fromEntries((Object.keys(BEAM) as Rank[]).map((r) => [r, Object.freeze<DropLook>({
  colour: RARITY_FILL[r].ring, light: LIGHT[r], beam: BEAM[r], lamp: BEAM[r] ? 1.2 + BEAM[r] * 0.18 : 0, float: BEAM[r] ? 0.78 : 0.52,
})])) as Record<Rank, DropLook>;

export const lookOf = (rarity: string | null | undefined): DropLook => looks[rarity && Object.hasOwn(BEAM, rarity) ? rarity as Rank : 'common'];
export const lookOfItem = (item: string | null | undefined) => lookOf(getItemRarity(item));
