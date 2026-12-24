// growth.ts: what grows in a cave that shines: fungi at the foot of its walls and shelves of them higher up. Pure, and the same on every
// screen: the terrain worker lights the rock by them (chunkLight.ts), the page draws them (render/caves/).
//
// Ore is the warm thing to look for down there. So these are cool, keep off the veins, and where a cave has diamond they are violet and not blue.
import { CHUNK_SIZE } from '../chunkLayout.ts';
import { floorAt, insideOf, outOf } from './shape.ts';
import type { Cave } from './where.ts';
import type { Glow } from './light.ts';
import type { Point, Triple } from '../../types/place.ts';

/** A tuft of fungi: where it is rooted, the way out of the rock there, how big its biggest is (metres high), and its own dice. */
export interface Fungus extends Point { n: Point; tall: number; /** It grows out of the wall, and not up from the floor. */ shelf: boolean; seed: number }

/** What they shine in, by the cave's tier. */
export const FUNGUS_GLOW: readonly Triple[] = [[0.05, 0.55, 0.5], [0.05, 0.36, 0.74], [0.4, 0.14, 0.84], [0.4, 0.14, 0.84]];
export const glowOf = (tier: number): Triple => FUNGUS_GLOW[Math.min(FUNGUS_GLOW.length - 1, tier)];

/** Dice for one cave: the same throws, in the same order, wherever they are thrown. */
export function diceOf(cave: Pick<Cave, 'id' | 'salt'>, of: number) {
  let s = Math.imul(Math.floor(cave.salt * 65536) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(of + 1, 0xc2b2ae35);
  for (let i = 0; i < cave.id.length; i++) s = Math.imul(s ^ cave.id.charCodeAt(i), 0x01000193);
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let h = Math.imul(s ^ (s >>> 15), 1 | s);
    h = (h + Math.imul(h ^ (h >>> 7), 61 | h)) ^ h;
    return ((h ^ (h >>> 14)) >>> 0) / 4294967296;
  };
}

/** The rock met from `from` along a unit vector, or null within `most` metres. */
export function rockAlong(cave: Cave, from: Point, way: Point, most = 14): Point | null {
  for (let t = 0; t < most;) {
    const x = from.x + way.x * t, y = from.y + way.y * t, z = from.z + way.z * t, d = insideOf(cave, x, y, z);
    if (d < 0.03) return t > 0.05 ? { x, y, z } : null;
    t += Math.max(0.03, Math.min(d * 0.8, 1));
  }
  return null;
}

/** Whether a place is clear of every vein by `more` metres. */
export const offVeins = (cave: Cave, p: Point, more: number) => cave.veins.every((v) => Math.hypot(v.x - p.x, v.y - p.y, v.z - p.z) > v.r + more);

function grow(cave: Cave): Fungus[] {
  const roll = diceOf(cave, 1), out: Fungus[] = [], { nodes, roof, gallery, hall } = cave;
  const tuft = (i: number, tall: number, shelf: boolean, apart: number) => {
    for (let tries = 0; tries < 10; tries++) {
      const n = nodes[i], a = roll() * Math.PI * 2, low = floorAt(cave, n.x, n.y + 1.6, n.z), up = shelf ? 1.2 + roll() * Math.min(2.6, n.h * 0.4) : 0.55;
      const at = rockAlong(cave, { x: n.x, y: low + up, z: n.z }, { x: Math.cos(a), y: 0, z: Math.sin(a) });
      if (!at) continue;
      const way = outOf(cave, at.x, at.y, at.z), off = Math.hypot(way.x, way.z) || 1;
      if (shelf && Math.abs(way.y) > 0.75) continue;
      const p = shelf ? at : { x: at.x + (way.x / off) * (0.3 + tall * 0.16), y: 0, z: at.z + (way.z / off) * (0.3 + tall * 0.16) };
      if (!shelf) p.y = floorAt(cave, p.x, at.y, p.z);
      if (!offVeins(cave, p, 1.6) || out.some((o) => Math.hypot(o.x - p.x, o.y - p.y, o.z - p.z) < apart)) continue;
      out.push({ ...p, n: shelf ? way : { x: way.x / off, y: 0, z: way.z / off }, tall, shelf, seed: Math.floor(roll() * 1e6) });
      return;
    }
  };
  // A few small ones show the way in, more and greater ones stand in the rooms, and the greatest of all in the hall.
  for (let i = roof + 3; i < hall - 2; i += 2) if (Math.abs(i - gallery) > 1) tuft(i, 0.2 + roll() * 0.24, roll() < 0.35, 3);
  tuft(gallery, 1.25 + roll() * 0.4, false, 4);
  for (let k = 0; k < 3; k++) tuft(gallery, 0.3 + roll() * 0.4, k === 1, 2.4);
  for (let k = 0; k < 3; k++) tuft(hall - (k & 1), 1.5 + roll() * 0.9, false, 5);
  for (let k = 0; k < 7; k++) tuft(hall - (k % 3), 0.25 + roll() * 0.55, k % 3 === 1, 2.6);
  return out;
}

const grown = new WeakMap<Cave, readonly Fungus[]>();
export function fungiOf(cave: Cave): readonly Fungus[] {
  let list = grown.get(cave);
  if (!list) grown.set(cave, list = grow(cave));
  return list;
}

/** How far a tuft's light carries, metres. */
export const FUNGUS_GLOW_M = 8;
/** Where a tuft's light hangs, and how strong it is. */
export const lampOf = (f: Fungus) => ({ x: f.x + f.n.x * (0.35 + f.tall * 0.25), y: f.y + (f.shelf ? 0.1 : 0.2 + f.tall * 0.8), z: f.z + f.n.z * (0.35 + f.tall * 0.25), k: 0.22 + Math.min(1.6, f.tall) * 0.42 });
/** The rock a tuft holds on to: with that dug away it is gone. */
export const rootOf = (f: Pick<Fungus, 'x' | 'y' | 'z' | 'n' | 'shelf'>): Triple => (f.shelf ? [Math.floor(f.x - f.n.x * 0.5), Math.floor(f.y - f.n.y * 0.5), Math.floor(f.z - f.n.z * 0.5)] : [Math.floor(f.x), Math.floor(f.y - 0.45), Math.floor(f.z)]);

/** Where the lamps hang of the fungi of `caves` that hold on to a cell of the world. */
export const lampsRooted = (caves: readonly Cave[], x: number, y: number, z: number) => caves.flatMap((c) => fungiOf(c).filter((f) => { const [rx, ry, rz] = rootOf(f); return rx === x && ry === y && rz === z; }).map(lampOf));

/** What shines on a chunk of the fungi of `caves`, in the chunk's own metres; `stands` tells of the rock they hold on to. */
export function fungusGlows(caves: readonly Cave[], cx: number, cz: number, stands: (x: number, y: number, z: number) => boolean): Glow[] {
  const out: Glow[] = [], x0 = cx * CHUNK_SIZE, z0 = cz * CHUNK_SIZE;
  for (const cave of caves) for (const f of fungiOf(cave)) {
    const { x, y, z, k } = lampOf(f), px = x - x0, pz = z - z0, colour = glowOf(cave.tier);
    if (px < -FUNGUS_GLOW_M || pz < -FUNGUS_GLOW_M || px > CHUNK_SIZE + FUNGUS_GLOW_M || pz > CHUNK_SIZE + FUNGUS_GLOW_M) continue;
    const [rx, ry, rz] = rootOf(f);
    if (stands(rx - x0, ry, rz - z0)) out.push({ x: px, y, z: pz, colour: [colour[0] * k, colour[1] * k, colour[2] * k], r: FUNGUS_GLOW_M });
  }
  return out;
}
