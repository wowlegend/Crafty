// runes.ts: what a player is made of: seven places, one for each thing they do, round one Heart. A rune changes what its
// place does, never only how much (moments.ts is where each does it). Every family has one for every place, so a rune is
// its family and its place, and its id is the two joined (ui/powers/roster.ts draws them by it). Pure.
export const PLACES = ['blow', 'heavy', 'spell', 'great', 'dodge', 'guard', 'kill'] as const;
export type Place = (typeof PLACES)[number];
export const FAMILIES = ['steel', 'weave', 'pull', 'wild', 'many'] as const;
export type Family = (typeof FAMILIES)[number];
export type Rune = `${Family}-${Place}`;

export const runeOf = (f: Family, p: Place): Rune => `${f}-${p}`;
export const isRune = (v: unknown): v is Rune => {
  if (typeof v !== 'string') return false;
  const [f, p, more] = v.split('-');
  return more === undefined && (FAMILIES as readonly string[]).includes(f) && (PLACES as readonly string[]).includes(p);
};
export const familyOf = (r: Rune) => r.split('-')[0] as Family;
export const placeOf = (r: Rune) => r.split('-')[1] as Place;

/** What fills when the player fights, and what they become. The last two are taken from the bosses. */
export const HEARTS = ['beast', 'blade', 'prism', 'void', 'pack', 'dragon', 'giant'] as const;
export type Heart = (typeof HEARTS)[number];
export const HEART_OF: Readonly<Record<Family, Heart>> = Object.freeze({ steel: 'blade', weave: 'prism', pull: 'void', wild: 'beast', many: 'pack' });
/** How many of a family wake its Heart. */
export const WAKES = 3;
/** A rune's strength: a second copy makes it greater, up to this. */
export const TIERS = 3;
