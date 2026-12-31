// armour.ts: what of the armour worn is seen, and how one player tells another of it. A piece belongs to a suit (scripts/art/sculpt/cast/armour_*.py),
// and a look is four letters, one for each place on the body, `-` where nothing is worn: "iil-".
import type { ItemName } from '../data/items.ts';
import type { Slot } from '../store/gameState.ts';

export const ARMOUR_SLOTS = ['head', 'chest', 'boots', 'offhand'] as const satisfies readonly Slot[];
export type ArmourSlot = (typeof ARMOUR_SLOTS)[number];
export const SUITS = { l: 'leather', i: 'iron', c: 'crystal', g: 'crown', d: 'dragon-crown', h: 'cinder', p: 'dusk', b: 'pale', s: 'straw', f: 'frog', v: 'wreath', w: 'star', t: 'captain', a: 'antlers' } as const;
export type SuitLetter = keyof typeof SUITS;

const OF: Readonly<Partial<Record<ItemName, SuitLetter>>> = {
  'Leather Helmet': 'l', 'Leather Chestplate': 'l', 'Leather Boots': 'l', 'Wooden Shield': 'l',
  'Iron Helmet': 'i', 'Iron Chestplate': 'i', 'Iron Boots': 'i', 'Iron Shield': 'i',
  'Diamond Helmet': 'c', 'Diamond Chestplate': 'c', 'Diamond Boots': 'c', 'Diamond Shield': 'c',
  'Cinderhorn Helm': 'h', 'Cinderhorn Plate': 'h', 'Cinderhorn Boots': 'h', 'Cinderhorn Shield': 'h',
  'Duskpelt Hood': 'p', 'Duskpelt Coat': 'p', 'Duskpelt Boots': 'p', 'Duskpelt Shield': 'p',
  'Palebone Helm': 'b', 'Palebone Cage': 'b', 'Palebone Boots': 'b', 'Palebone Shield': 'b',
  'Golden Crown': 'g', 'Crown of the Dragon King': 'd',
};

export const BARE = '----';
export const armourLook = (worn: Partial<Record<Slot, string | null>> | null | undefined): string =>
  ARMOUR_SLOTS.map((s) => OF[(worn?.[s] ?? '') as ItemName] ?? '-').join('');

/** The hats, in the order a look names them from 1 (game/looks.ts 'hat'): add at the end. A hat is only for the eye, and is seen in place of the helmet, which guards as
 *  it did. `from`: the mission that gives it; the rest are anybody's. `bare` is no hat but the helmet put out of sight. */
export const HATS = [{ id: 'straw', suit: 's' }, { id: 'frog', suit: 'f' }, { id: 'wreath', suit: 'v' }, { id: 'antlers', suit: 'a', from: 'pup' }, { id: 'star', suit: 'w', from: 'tower' }, { id: 'captain', suit: 't', from: 'maps' }, { id: 'bare', suit: '-' }] as const satisfies readonly { id: string; suit: SuitLetter | '-'; from?: string }[];
/** The `look` with the `hat`th hat over it. */
export const inHat = (look: string, hat: number): string => (HATS[hat - 1] ? HATS[hat - 1]!.suit + look.slice(1) : look);

/** The `look` with the hair of `style` (looks.ts STYLES, counted from 1) as its fifth letter; under a helmet or a hat it is not seen, and the hero's own is kept, which each was fitted to. */
export const inStyle = (look: string, style: number): string => (style && look[0] === '-' ? look + style : look);

/** What a friend's page says they wear: bare where it is no look. A crown or a hat is for the head alone. */
export const armourTold = (of: unknown): string => (typeof of === 'string' && /^[-lichpbgdsfvwta][-lichpb]{3}$/.test(of) ? of : BARE);

/** What it sounds like as its wearer moves, by the plate on the chest or else the boots: null for bare feet and a crown. */
const SOUNDS = { l: 'leather', i: 'iron', c: 'crystal', h: 'iron', p: 'leather', b: 'leather' } as const;
export type GearSound = (typeof SOUNDS)[keyof typeof SOUNDS];
export const gearSound = (look: string): GearSound | null => SOUNDS[look[1] as 'l'] ?? SOUNDS[look[2] as 'l'] ?? null;
/** And what a piece of it does as it is put on. */
export const wearSound = (item: string): GearSound | null => SOUNDS[OF[item as ItemName] as 'l'] ?? null;

/** The suits a look is made of, and which places each is worn at. */
export function suitsOf(look: string): Map<SuitLetter, ArmourSlot[]> {
  const out = new Map<SuitLetter, ArmourSlot[]>();
  ARMOUR_SLOTS.forEach((slot, i) => { const s = look[i]; if (Object.hasOwn(SUITS, s)) out.set(s as SuitLetter, [...(out.get(s as SuitLetter) ?? []), slot]); });
  return out;
}
