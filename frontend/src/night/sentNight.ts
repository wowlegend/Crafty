// sentNight.ts: one night as a link (`?night=...`), pure: the land, the night, its lord, how strong the hero was, what stood round the fire, and how it went. Whoever
// opens the link holds that very night (openNight.ts). It is all in the link itself: no server keeps it. Anybody may have written one, so what is read is checked.
import { BODIES, NAMES, NATURES, together, type BodyId, type Lord, type Nature } from './lords/rules.ts';
import { STEPS } from '../game/dark.ts';
import { TEMPER_MAX } from '../game/weapons.ts';
import { cellKeyParts } from '../utils/cellKey.ts';
import { resolveWorldSeed } from '../world/worldSeed.ts';

/** `flame`: what was left of the fire at dawn, in quarters, 0 when it went out. `level` and `blade`: the hero's. `walls`: cells and what stands in them. `step`: how
 *  deep the dark was (game/dark.ts). */
export interface SentNight { seed: number; landKept: boolean; lord: Lord; flame: number; level: number; blade: string; friends: number; step: number; /** How much stronger the blade was made (game/plus.ts). */ plus: number; walls: [key: string, block: number][] }

const V = '1', MOST_NIGHT = 999, MOST_LEVEL = 60;
/** What stands within this of the Hearth is sent, metres; and so many columns of it, for a link that a message can hold. */
export const WALLS_M = 40, MOST_RUNS = 150;
const TYPES = Object.keys(BODIES) as BodyId[], MID = 64, LOW = 8;

const text = (bytes: number[]) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const bytesOf = (s: string) => Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));

/** Blocks one over the other are one run: x, z, the lowest y, how many, which. The nearest to the fire first. */
function runs(walls: SentNight['walls']): number[][] {
  const cells = new Map(walls), out: number[][] = [];
  for (const [key, block] of walls) {
    const [x, y, z] = cellKeyParts(key)!;
    if (cells.get(`${x}_${y - 1}_${z}`) === block) continue;
    let n = 1;
    while (n < 255 && cells.get(`${x}_${y + n}_${z}`) === block) n++;
    if ([x + MID, z + MID, y - LOW].some((v) => v < 0 || v > 255)) continue;
    out.push([x + MID, z + MID, y - LOW, n, block]);
  }
  const far = ([x, z]: number[]) => Math.hypot(x! - MID, z! - MID);
  return out.sort((a, b) => far(a) - far(b));
}

/** The night as the link says it. `whole` is false when what was built was too much for a link: what stands farthest from the fire is left out. */
export function packNight(n: SentNight): { code: string; whole: boolean } {
  const { lord } = n, walls = runs(n.walls), sent = walls.slice(0, MOST_RUNS).flat();
  const head = [V, n.seed.toString(36), n.landKept ? 1 : 0, lord.night, TYPES.indexOf(lord.type), ...lord.name, lord.natures.map((x) => NATURES.indexOf(x)).join('') || '-', lord.beat, n.flame, Math.min(MOST_LEVEL, n.level), n.friends, n.blade.replaceAll(' ', '_').replaceAll("'", '-')];
  return { code: [...head, ...(sent.length || n.step || n.plus ? [text(sent)] : []), ...(n.step || n.plus ? [n.step] : []), ...(n.plus ? [n.plus] : [])].join('.'), whole: walls.length <= MOST_RUNS };
}

/** What a link says, or null for one that says no night. `isBlade`: whether there is such a weapon. */
export function readNight(code: string | null, isBlade: (name: string) => boolean): SentNight | null {
  const [v, seedText, kept, ...rest] = (code ?? '').split('.');
  if (v !== V || rest.length < 10) return null;
  const [night, type, a, b, natureText, beat, flame, level, friends] = rest.map((s, i) => (i === 4 ? s : Number(s))) as [number, number, number, number, string, number, number, number, number];
  const within = (n: number, least: number, most: number) => Number.isInteger(n) && n >= least && n <= most;
  const seed = parseInt(seedText, 36), natures = [...natureText.replace('-', '')].map((d) => NATURES[Number(d)]) as (Nature | undefined)[];
  if (resolveWorldSeed(seed) !== seed || !within(night, 1, MOST_NIGHT) || !TYPES[type] || !within(a, 0, NAMES[0] - 1) || !within(b, 0, NAMES[1] - 1) || !within(beat, 0, 2) || !within(flame, 0, 4) || !within(level, 1, MOST_LEVEL) || !within(friends, 0, 8)) return null;
  if (!natures.length || natures.length > 3 || natures.some((n, i) => !n || natures.slice(0, i).some((o) => !together(n, o!)))) return null;
  const blade = rest[9].replaceAll('_', ' ').replaceAll('-', "'"), step = Number(rest[11] ?? 0), plus = Number(rest[12] ?? 0), walls: SentNight['walls'] = [];
  if (!within(step, 0, STEPS) || !within(plus, 0, TEMPER_MAX)) return null;
  try {
    const raw = rest[10] ? bytesOf(rest[10]) : [];
    if (raw.length % 5 || raw.length > MOST_RUNS * 5) return null;
    for (let i = 0; i < raw.length; i += 5) {
      const [x, z, y, n, block] = raw.slice(i, i + 5);
      if (block > 0 && block <= 16 && block !== 9) for (let k = 0; k < Math.min(n, 40); k++) walls.push([`${x - MID}_${y + LOW + k}_${z - MID}`, block]);
    }
  } catch { return null; }
  return { seed, landKept: kept === '1', lord: { night, type: TYPES[type], name: [a, b], natures: natures as Nature[], saw: null, beat, how: null }, flame, level, blade: isBlade(blade) ? blade : 'Iron Sword', friends, step, plus, walls };
}
