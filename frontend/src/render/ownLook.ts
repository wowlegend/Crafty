// ownLook.ts: what sets one of a kind apart from the next: its size, the shade of its coat, the colour its clothes once had. A wave of
// one sculpted husk was the same husk ten times. It comes of its type and id alone, so friends see the same one.
import { Color } from 'three';

export interface OwnLook {
  size: number;
  /** What all of it is multiplied by; null: as it was painted. */
  wash: Color | null;
  /** What its cloth is dyed, for the crowd's shader (packDye); 0: as it was painted. */
  dye: number;
}
/** A colour of cloth, and how light it is beside the cloth it was painted as. */
type Dye = readonly [hex: string, light: number] | null;
interface Kind { size: readonly [number, number]; washes?: readonly (string | null)[]; dyes?: readonly Dye[] }

const KINDS: Readonly<Record<string, Kind>> = {
  zombie: { size: [0.94, 1.07], dyes: [null, ['#5F7A4C', 1.7], ['#A07B3E', 2.0], ['#6B7787', 1.8], ['#7E4F73', 1.6], ['#B5A88C', 2.7]] },
  skeleton: { size: [0.94, 1.06], dyes: [null, ['#8C4A34', 1.5], ['#5D6B45', 1.5], ['#6E5A7E', 1.5], ['#8A8070', 2.0]] },
  spider: { size: [0.88, 1.14], washes: [null, '#A3A0AC', '#FFF0DC', '#C9B6A4'] },
  skitterling: { size: [0.86, 1.12], washes: [null, '#C2D2FF', '#FFD0E2'] },
  duskhound: { size: [0.92, 1.08], washes: [null, '#B4B4C4', '#FFEEDC'] },
  cow: { size: [0.92, 1.08], washes: [null, '#8C8484', '#D8B8A0', null] },
  pig: { size: [0.88, 1.10], washes: [null, '#A39C98', '#FFE4C8'] },
  moss_brute: { size: [0.93, 1.09], washes: [null, '#D9D2C8', '#C8D0DA'] },
  emberhusk: { size: [0.94, 1.07] },
  hen: { size: [0.93, 1.07], washes: [null, '#8D7A74', '#FFE6C4', '#C9A893'] },
};
const PLAIN: OwnLook = Object.freeze({ size: 1, wash: null, dye: 0 });

/** Three bytes a colour, up to `DYE_SPAN` in each: whole numbers of 24 bits, which a float on the card holds exactly. */
export const DYE_SPAN = 4;
function packDye([hex, light]: NonNullable<Dye>): number {
  const c = new Color(hex), k = light / (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b);
  const byte = (v: number) => Math.max(0, Math.min(255, Math.round((v * k * 255) / DYE_SPAN)));
  return byte(c.r) * 65536 + byte(c.g) * 256 + byte(c.b);
}

const packed = new Map<Dye, number>(), washed = new Map<string, Color>();
/** Four draws from an id, each 0 to 1, that ids side by side do not share. */
function draws(id: number): (salt: number) => number {
  return (salt) => {
    let h = Math.imul(id ^ (salt * 0x9e3779b1), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
}

/** The look of the one called `id` among those of `type`. */
export function ownLook(type: string, id: unknown): OwnLook {
  const kind = Object.hasOwn(KINDS, type) ? KINDS[type]! : null;
  if (!kind || typeof id !== 'number') return PLAIN;
  const draw = draws(id), pick = <T>(list: readonly T[] | undefined, salt: number): T | null => list?.[Math.floor(draw(salt) * list.length)] ?? null;
  const dye = pick(kind.dyes, 2), wash = pick(kind.washes, 3);
  if (dye && !packed.has(dye)) packed.set(dye, packDye(dye));
  if (wash && !washed.has(wash)) washed.set(wash, new Color(wash));
  return { size: kind.size[0] + (kind.size[1] - kind.size[0]) * draw(1), wash: wash ? washed.get(wash)! : null, dye: dye ? packed.get(dye)! : 0 };
}
