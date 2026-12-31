// sets.ts: the suits that no forge makes, each off one kind of the lords of the dark (night/lords/rules.ts BODIES). A lord that falls leaves one piece of its kind's suit, so who
// comes tonight is also what may be won. Less plate than diamond, and two powers of its own: one with two pieces on, one with all four (arms/setPowers.ts). Pure.
import type { ItemName } from '../data/items.ts';
import type { Slot } from '../store/gameState.ts';

export const SETS = {
  cinder: ['Cinderhorn Shield', 'Cinderhorn Boots', 'Cinderhorn Helm', 'Cinderhorn Plate'],
  dusk: ['Duskpelt Shield', 'Duskpelt Boots', 'Duskpelt Hood', 'Duskpelt Coat'],
  pale: ['Palebone Shield', 'Palebone Boots', 'Palebone Helm', 'Palebone Cage'],
} as const satisfies Record<string, readonly ItemName[]>;
export type SetId = keyof typeof SETS;
export type Trophy = (typeof SETS)[SetId][number];
export const SET_IDS = Object.keys(SETS) as SetId[];
/** Where each of the four is worn, in the order a lord leaves them. */
const SLOTS = ['offhand', 'boots', 'head', 'chest'] as const satisfies readonly Slot[];
/** So many on wake the first power, and the second. */
export const WAKES = [2, 4] as const;

/** What burned, what hunted, and what was dead or never warm. */
export const SET_OF_BODY = {
  emberhusk: 'cinder', calderox: 'cinder', pyrehorn: 'cinder', duskhound: 'dusk', moss_brute: 'dusk', spider: 'dusk', skeleton: 'pale', geodolith: 'pale', glacimane: 'pale',
} as const satisfies Record<string, SetId>;

const OF = new Map<string, SetId>(SET_IDS.flatMap((id) => SETS[id].map((item) => [item, id] as const)));
export const setOf = (item: string | null | undefined): SetId | null => (item ? OF.get(item) ?? null : null);
export const isTrophy = (item: string | null | undefined): item is Trophy => setOf(item) !== null;

type Worn = Partial<Record<Slot, string | null>>;
let asked: Worn | null = null, counted: Partial<Record<SetId, number>> = {};
/** How many pieces of `id` are on. Asked every frame: counted once for each change of dress. */
export function piecesOn(equipment: Worn | null | undefined, id: SetId): number {
  if (!equipment) return 0;
  if (equipment !== asked) {
    asked = equipment; counted = {};
    for (const slot of SLOTS) { const s = setOf(equipment[slot]); if (s) counted[s] = (counted[s] ?? 0) + 1; }
  }
  return counted[id] ?? 0;
}
/** Which of its powers are awake: 0, 1 or 2 of them. */
export const awakeIn = (equipment: Worn | null | undefined, id: SetId): number => { const n = piecesOn(equipment, id); return WAKES.filter((w) => n >= w).length; };

/** What a fallen lord of this body leaves: the next piece of its suit that they have not `got`; once that is whole, one of the suit that lacks least; null when all are won. */
export function trophyOf(body: string, got: (item: Trophy) => boolean): Trophy | null {
  const lacks = (id: SetId): Trophy[] => SETS[id].filter((i) => !got(i)), own = lacks(SET_OF_BODY[body as keyof typeof SET_OF_BODY] ?? 'dusk');
  return own[0] ?? SET_IDS.map(lacks).filter((l) => l.length).sort((a, b) => a.length - b.length)[0]?.[0] ?? null;
}

/** Whose each was: the two halves of the lord's name (night/lords/words.ts) and the night it fell. */
export type Trophies = Partial<Record<Trophy, readonly [first: number, last: number, night: number]>>;
export function liveTrophies(v: unknown): Trophies {
  const out: Trophies = {};
  if (v && typeof v === 'object') for (const id of SET_IDS) for (const item of SETS[id]) {
    const t = (v as Record<string, unknown>)[item];
    if (Array.isArray(t) && t.length === 3 && t.every((n) => Number.isInteger(n) && n >= 0 && n < 1e6)) out[item] = [t[0], t[1], t[2]];
  }
  return out;
}

/** The pack runs faster by night: Duskpelt's first power, as a share of a walk. */
const PACK_PACE = 1.18;
export const nightPace = (s: { equipment?: Worn | null; isDay: boolean }) => (!s.isDay && awakeIn(s.equipment, 'dusk') ? PACK_PACE : 1);
