// wrecks.ts: ships that went down in the sea and lie there still, on their side (missions/secrets/DeepsView.tsx draws one, missions/secrets/deeps.ts says what she
// holds). The masthead of each stands out of the water with a lamp on it that never went out: it is what somebody on the shore sees, and asks about. She
// is the pirates' wreck (wreckShape.ts), so where her planks are is known, and what the sea grows on them is worked out here. Where
// one lies comes from the world's hashes and the bed alone. Pure.
import { onStack } from './seaStacks.ts';
import { hash01 } from '../game/grassVariation.ts';
import type { BiomeName } from './biomeTable.ts';
import { COVER_KIND as K } from './coverKinds.ts';
import { SEA_LEVEL } from './oceanProfile.ts';
import { columnSurface } from './columnSurface.ts';
import { landBeforeMissions, waveOf } from './heightAt.ts';
import { underWave } from './standingWave.ts';
import { isSeaColumn } from './oceanProfile.ts';
import { seaAt } from '../sea/seaColumn.ts';
import type { Noise } from './worldNoise.ts';
import { BOW_X, BREACH, deckB, hullAt, KEEL_Z, lie, railB, STERN_X, SUNK } from './wreckShape.ts';

type P3 = [number, number, number];
export interface Wreck { key: string; x: number; z: number; /** The sand at her middle, as it is drawn: half a cell over its column's height (smoothChunk.ts). */ y: number; /** Her own frame's turn about y. */ yaw: number }
export const WRECK_SQUARE_M = 420;
/** How far down her middle may lie, metres, and how far the bed about her may rise or fall. */
const SHALLOW = 10, DEEP = 21.8, UNEVEN = 2.2;
/** How far from her middle she reaches, and what grows about her. */
export const WRECK_REACH_M = 24;

/** The wreck of square (i, j), or null: of its deep level places the one with a shore nearest, so that her mast is seen from it. None
 *  in the pirates' sea: ships sail there, and her mast would come up through their decks; nor under the ice of the wave, `ice`. */
export function wreckIn(i: number, j: number, noise2D: Noise, ice = waveOf(noise2D)): Wreck | null {
  const roll = (salt: number) => hash01(i, j, 6200 + salt), landAt = landBeforeMissions(noise2D);
  const bed = (x: number, z: number) => { const c = columnSurface(noise2D, Math.floor(x), Math.floor(z)); return { groundY: c.groundY, isWater: isSeaColumn(c.surfaceY), rock: onStack(c.continent), biome: c.biome.name }; };
  if (roll(0) > 0.8) return null;
  let best: Wreck | null = null, least = Infinity;
  for (let k = 0; k < 26; k++) {
    const x = Math.floor((i + 0.08 + 0.84 * roll(10 + k * 2)) * WRECK_SQUARE_M) + 0.5, z = Math.floor((j + 0.08 + 0.84 * roll(11 + k * 2)) * WRECK_SQUARE_M) + 0.5, here = bed(x, z), down = SEA_LEVEL - here.groundY;
    if (!here.isWater || here.biome === 'swamp' || down < SHALLOW || down > DEEP || seaAt(noise2D, Math.floor(x), Math.floor(z), landAt) || (ice && underWave(ice, x, z, 12))) continue;
    let level = true;
    for (let q = 0; q < 14 && level; q++) {
      const a = q * 2.4, r = q < 6 ? 8 : 15, at = bed(x + Math.sin(a) * r, z + Math.cos(a) * r);
      level = at.isWater && Math.abs(at.groundY - here.groundY) < UNEVEN;
    }
    if (!level) continue;
    let shore = 400;
    for (let q = 0; q < 12; q++) for (const r of [35, 60, 95, 140]) {
      if (r >= shore) break;
      const at = bed(x + Math.sin(q * 0.5236) * r, z + Math.cos(q * 0.5236) * r);
      if (!at.isWater && !at.rock) shore = r;
    }
    if (shore < least) { least = shore; best = { key: `${i} ${j}`, x, z, y: here.groundY + 0.5, yaw: roll(1) * 6.2832 }; }
  }
  return best;
}

/** On the beach her model lies far over. Here she stands up more, turned back so much about her keel, radians; she is so much larger; and her keel is so much deeper in the sand, metres. */
export const RIGHTED = 0.3, LARGE = 1.2, DOWN_M = 0.24;
const RC = Math.cos(RIGHTED), RS = Math.sin(RIGHTED);
const stand = ([x, y, z]: P3): P3 => { const u = y + SUNK, v = z - KEEL_Z; return [x * LARGE, (u * RC + v * RS - SUNK) * LARGE - DOWN_M, (v * RC - u * RS + KEEL_Z) * LARGE]; };
/** From the frame she stands in, her middle on the sand and up as up is, to the world. */
export const fromStood = (w: Wreck, [x, y, z]: P3) => { const c = Math.cos(w.yaw), s = Math.sin(w.yaw); return { x: w.x + x * c + z * s, y: w.y + y, z: w.z - x * s + z * c }; };
/** From her model's frame to the world. */
export const fromWreck = (w: Wreck, p: P3) => fromStood(w, stand(p));
/** Her chest, in the hold; the way out, just inside the hole in her side and then the open sea before it: in the frame she stands in. */
export const CHEST_AT: P3 = [0.4, 0, 0.6], HOLE_AT: P3 = [0, 1.15, -3.4], MOUTH_AT: P3 = [0, 1.5, -8.6];

/** Her mainmast, along her own upright: where it is stepped, and how far up it goes for its head to stand `out` metres over the sea. */
export const MAST_X = -1.6;
export const mastTop = (w: Wreck, out = 6) => { const y0 = stand(lie(MAST_X, 0, 0))[1], y1 = stand(lie(MAST_X, 0, 1))[1]; return (SEA_LEVEL + out - w.y - y0) / (y1 - y0); };

/** Whether what grows on the sea's bed would grow through her planks there. */
export function underWreck(w: Wreck, x: number, z: number) {
  const c = Math.cos(w.yaw), s = Math.sin(w.yaw), dx = x - w.x, dz = z - w.z, u = dx * c - dz * s, v = dx * s + dz * c;
  return Math.abs(u) < 11.4 * LARGE && v > -7 * LARGE && v < 8.2 * LARGE;
}

const WARM: ReadonlySet<BiomeName> = new Set<BiomeName>(['jungle', 'savanna', 'desert', 'mesa', 'meadow', 'plains']);
/** What a ship's planks bear, by how often, in warm water and in cold. */
const ON_WARM = [K.staghorn, K.anemone, K.seafan, K.anemone, K.spongetubes, K.seafan, K.staghorn, K.tablecoral, K.eelgrass, K.starfish, K.braincoral], ON_COLD = [K.anemone, K.eelgrass, K.anemone, K.eelgrass, K.spongetubes, K.starfish, K.anemone, K.seafan];
const SIZE: Readonly<Record<number, number>> = { [K.tablecoral]: 0.62, [K.braincoral]: 0.6, [K.staghorn]: 0.8, [K.anemone]: 1.25, [K.eelgrass]: 0.95, [K.starfish]: 1.1 };

/** `put(kind, x, y, z, scale, yaw, nx, nz, seed, hue)` for each thing that grows on her; `hue` 0 to 1 in the round of the corals' colours. */
export function growsOn(w: Wreck, biome: BiomeName, put: (kind: number, x: number, y: number, z: number, scale: number, yaw: number, nx: number, nz: number, seed: number, hue: number) => void) {
  const kinds = WARM.has(biome) ? ON_WARM : ON_COLD, c = Math.cos(w.yaw), s = Math.sin(w.yaw), from = Math.floor(w.x) * 7 + 3, to = Math.floor(w.z) * 5 - 1;
  for (let k = 0; k < 300; k++) {
    const roll = (salt: number) => hash01(from + k, to, 6300 + salt), x = BOW_X + 0.8 + (STERN_X - BOW_X - 1.4) * roll(0), part = roll(1);
    let p: P3, q: P3, r: P3;
    if (part < 0.62) {
      // Her upper side, thickest along the rail and the keel.
      const top = railB(x), b = 0.5 + (top - 0.6) * roll(2);
      p = hullAt(x, b, 1);
      if (Math.abs(x - BREACH.x) < BREACH.half + 1.5 && p[1] < BREACH.high + 0.7) continue;
      q = hullAt(x + 0.1, b, 1); r = hullAt(x, b + 0.1, 1);
    } else if (part < 0.88) {
      const a = (roll(2) * 2 - 1) * 2.9, b = deckB(x) + 0.02;
      p = lie(x, a, b); q = lie(x + 0.1, a, b); r = lie(x, a - 0.1, b);
    } else {
      // And up her mast, as far as the light is good.
      const b = 6 + (mastTop(w, -1.2) - 6) * roll(2), a = roll(3) * 6.28;
      p = lie(MAST_X + Math.cos(a) * 0.22, Math.sin(a) * 0.22, b); q = [p[0] + 0.1, p[1], p[2]]; r = [p[0], p[1], p[2] - 0.1];
    }
    const at = fromWreck(w, p);
    p = stand(p); q = stand(q); r = stand(r);
    const [ux, uy, uz] = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], [vx, vy, vz] = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = (ny < 0 ? -1 : 1) * (Math.hypot(nx, ny, nz) || 1);
    nx /= l; ny /= l; nz /= l;
    // On a mast they grow all round.
    const kind = part < 0.88 ? kinds[Math.floor(roll(4) * kinds.length)]! : k % 3 ? K.anemone : K.seafan, garden = hash01(Math.floor((x + 40) / 5), part < 0.62 ? 1 : 2, 6350 + (from & 255));
    put(kind, at.x, at.y - 0.05, at.z, (SIZE[kind] ?? 0.9) * (0.6 + 0.95 * roll(5) ** 1.5) * (part < 0.88 ? 1 : 0.6), roll(6) * 6.283, nx * c + nz * s, -nx * s + nz * c, roll(7), (garden + roll(8) * 0.34) % 1);
  }
}
