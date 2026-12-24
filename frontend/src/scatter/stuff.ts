// stuff.ts: what each kind of block is made of when it comes apart: the shape and the weight of its pieces, and its dust.
import { blockMaterial } from '../audio/voicePick.ts';
import { BLOCK_NAME } from '../world/blockIds.ts';

export interface Stuff {
  pieces: number;
  /** The least and the most a piece measures, metres. */
  size: readonly [number, number];
  /** How it is stretched: a crumb, a splinter, a leaf. */
  shape: readonly [number, number, number];
  bounce: number; fall: number; drag: number; life: number;
  colours: readonly string[];
  dust: string; puffs: number;
  /** What glitters in it. */
  gleam?: string;
  /** It gives off light of its own or lets it through: it is drawn brighter. */
  clear?: boolean;
}
type Form = Omit<Stuff, 'colours' | 'dust' | 'gleam'> & { dust?: string };

const CRUMB: Form = { pieces: 15, size: [0.08, 0.28], shape: [1, 0.8, 1.05], bounce: 0.14, fall: 15, drag: 0.3, life: 1.5, puffs: 6 };
const FORMS: Readonly<Record<string, Form>> = {
  dirt: { ...CRUMB, dust: '#9c8461' },
  sand: { ...CRUMB, pieces: 9, size: [0.05, 0.13], bounce: 0.05, life: 1, puffs: 10, dust: '#e0c898' },
  snow: { ...CRUMB, pieces: 9, size: [0.07, 0.18], bounce: 0.03, life: 1.1, puffs: 10, dust: '#f2f6fc' },
  stone: { ...CRUMB, size: [0.09, 0.32], shape: [1, 0.72, 0.9], bounce: 0.3, life: 1.9, puffs: 5, dust: '#b5b0a8' },
  wood: { ...CRUMB, size: [0.16, 0.42], shape: [0.22, 0.17, 1.25], bounce: 0.36, life: 1.9, puffs: 3, dust: '#b79a72' },
  leaves: { ...CRUMB, pieces: 18, size: [0.1, 0.23], shape: [0.8, 0.07, 1.2], bounce: 0, fall: 3.4, drag: 2.6, life: 2.2, puffs: 0 },
  glass: { ...CRUMB, pieces: 15, size: [0.08, 0.26], shape: [0.9, 0.1, 0.7], bounce: 0.34, life: 1.5, puffs: 2, dust: '#dfeef2', clear: true },
};
const ROCK = ['#8a6f5c', '#6b5345', '#a58d76'];
/** Ore lies in stone: some of the pieces are its own, and they glitter. */
const ORES = new Set(['iron', 'gold', 'diamond']);

const known = new Map<string, Stuff>();
export function stuffOf(block: number, colour: string): Stuff {
  const key = `${block} ${colour}`;
  let s = known.get(key);
  if (!s) {
    const name = BLOCK_NAME[block], form = FORMS[blockMaterial(block)] ?? CRUMB, ore = ORES.has(name);
    s = { ...form, dust: form.dust ?? colour, colours: ore ? [colour, colour, ...ROCK] : name === 'grass' ? [colour, '#6b5239', '#7a5f42'] : [colour], gleam: ore ? colour : form.clear ? '#dff4ff' : undefined };
    known.set(key, s);
  }
  return s;
}
