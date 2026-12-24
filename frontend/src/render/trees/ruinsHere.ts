// The landmarks in sight that something grows on: told by who draws the stones (render/LandmarkModels.tsx) to who draws the
// leaves (render/TreeField.tsx), and which land dresses them how. Small, for the stones come before the trees do.
import type { Point } from '../../types/place.ts';
import type { BiomeName } from '../../world/biomeTable.ts';

/** Roughly how tall and how wide each of them's green stands about its landmark's middle, metres. */
export const RUIN_SPAN = { temple: [50, 45], eldertree: [62, 38], bridge: [47, 47], gate: [11, 9], head: [11, 14], king: [11, 12], spirit: [9, 12], loft: [52, 24] } as const satisfies Partial<Record<string, readonly [tall: number, wide: number]>>;
export type RuinKind = keyof typeof RUIN_SPAN;
export const isRuin = (kind: string): kind is RuinKind => Object.hasOwn(RUIN_SPAN, kind);

/** What a land dresses them in: an oak wood's green, the rain forest's, crimson in the cold, hung with strands over a swamp, and thin where it is dry. */
export const DRESSES = ['green', 'jungle', 'crimson', 'swamp', 'dry'] as const;
export type Dress = (typeof DRESSES)[number];
const WORN: Readonly<Partial<Record<BiomeName, Dress>>> = { jungle: 'jungle', snow: 'crimson', taiga: 'crimson', swamp: 'swamp', savanna: 'dry', desert: 'dry', mesa: 'dry' };
/** What the leaves of a simple model are painted from beyond where they are real: about what a real crown comes to. */
const FROM_AFAR: Readonly<Record<Dress, string>> = { green: '#5E8A3C', jungle: '#4F8A3A', crimson: '#B9482F', swamp: '#7E9248', dry: '#8F9540' };
export const leavesFromAfar = (kind: string, biome: BiomeName) => { const dress = WORN[biome] ?? 'green'; return kind !== 'eldertree' || dress === 'crimson' || dress === 'dry' ? FROM_AFAR[dress] : dress === 'swamp' ? '#A193CE' : '#E9A3BC'; };
/** The shape (trees/ruins.ts growRuin) of what grows on such a landmark in such a land. */
export const ruinShape = (kind: RuinKind, biome: BiomeName) => `${kind}-${DRESSES.indexOf(WORN[biome] ?? 'green')}`;

export interface RuinHere extends Point { shape: string; kind: RuinKind; /** What colour its leaves are. */ leaf: string; yaw: number; /** Its share of its own size: it comes and goes as its stones do. */ size: number }
export const ruinsHere = {
  list: [] as readonly RuinHere[], version: 0,
  /** The shapes that are drawn: until one is, its stones keep the simple leaves they were made with. */
  drawn: new Set<string>(),
  tell(list: readonly RuinHere[]) {
    if (list.length === this.list.length && list.every((a, i) => { const b = this.list[i]; return a.shape === b.shape && a.x === b.x && a.y === b.y && a.z === b.z && a.size === b.size; })) return;
    this.list = list; this.version += 1;
  },
};
