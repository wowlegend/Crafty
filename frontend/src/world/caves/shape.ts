// shape.ts: a cave as a hollow in the rock: a line of points along its floor, each with how wide and how high the way is there.
// Pure, and the same on every screen: the terrain worker carves by it and draws the walls by it, the page stands lights, ore
// and a guard by it.
//
// `insideOf` answers metres from the nearest wall, floor or roof, more than 0 in the air of the cave. The land's own field is
// a distance too (world/smoothMesher.ts), so a wall is drawn where this is 0 and not in steps of a cell.
import type { Point } from '../../types/place.ts';

export interface Node extends Point {
  /** Half the way's width, and the roof's height over the floor. A roof of OPEN is the sky. */
  w: number; h: number;
}
/** What a cave's rock is asked with. */
export interface Hollow { readonly nodes: readonly Node[]; readonly salt: number }

/** The roof of a way cut open to the sky. */
export const OPEN = 60;
/** How far under the walls' own height the vault begins, as a share of the roof's. */
const SPRING = 0.38;

/** Lumps from a few waves, about -1 to 1. */
function lumps(x: number, y: number, z: number, salt: number) {
  return Math.sin(x * 0.41 + salt) * Math.sin(y * 0.53 - salt * 1.7) * Math.sin(z * 0.37 + salt * 0.6)
    + 0.55 * Math.sin(x * 0.93 - z * 0.31 + salt * 2.1) * Math.sin(z * 0.87 + y * 0.44)
    + 0.3 * Math.sin(x * 1.9 + y * 0.7 + salt) * Math.sin(z * 2.1 - y * 1.3);
}

/** Metres to the wall from (x, y, z) in the part between two points, no floor in it, and that part's floor there. */
const part = { wall: 0, floor: 0 };
function between(a: Node, b: Node, x: number, y: number, z: number) {
  const ax = b.x - a.x, az = b.z - a.z, t = Math.min(1, Math.max(0, ((x - a.x) * ax + (z - a.z) * az) / (ax * ax + az * az || 1)));
  const d = Math.hypot(x - a.x - ax * t, z - a.z - az * t);
  const w = a.w + (b.w - a.w) * t, h = a.h + (b.h - a.h) * t;
  part.floor = a.y + (b.y - a.y) * t;
  const up = y - part.floor - h * SPRING, vault = h * (1 - SPRING);
  part.wall = up <= 0 ? w - d : (1 - Math.hypot(d / w, up / vault)) * Math.min(w, vault);
}

/** How far in the air of the cave (x, y, z) is, metres; less than 0 in the rock round it, and -9 far from it. */
export function insideOf({ nodes, salt }: Hollow, x: number, y: number, z: number): number {
  let wall = -9, floor = 0, weight = 0;
  for (let i = 1; i < nodes.length; i++) {
    const a = nodes[i - 1], b = nodes[i], reach = Math.max(a.w, b.w) + 5;
    if (Math.min(a.x, b.x) - reach > x || Math.max(a.x, b.x) + reach < x || Math.min(a.z, b.z) - reach > z || Math.max(a.z, b.z) + reach < z) continue;
    between(a, b, x, y, z);
    // The parts run into each other without a seam, and the floor is that of the ones a point is deepest in.
    const k = Math.exp(Math.min(6, part.wall) * 1.6);
    floor += part.floor * k;
    weight += k;
    if (part.wall > wall) wall = part.wall;
  }
  if (weight === 0) return -9;
  floor = floor / weight + 0.16 * Math.sin(x * 0.7 + salt) * Math.sin(z * 0.63 - salt) + 0.07 * Math.sin(x * 1.9 - z * 1.4);
  const over = y - floor;
  // Rough rock: hollows more than bosses, so the way is never pinched, and none of it at the foot of a wall.
  wall += (0.35 + 0.75 * lumps(x, y, z, salt)) * Math.min(1, Math.max(0, over * 0.6));
  // Floor and wall meet in a curve of rubble.
  const near = Math.max(0, 1.1 - Math.abs(wall - over)) / 1.1;
  return Math.min(wall, over) - near * near * 0.275;
}

/** The floor under a place in the cave: straight down from it to rock. */
export function floorAt(cave: Hollow, x: number, y: number, z: number): number {
  let at = y;
  for (let i = 0; i < 40; i++) {
    const d = insideOf(cave, x, at, z);
    if (d <= 0.02) break;
    at -= Math.max(0.04, Math.min(d, 1.5));
  }
  return at;
}

/** The way out of the wall at a place on it: a unit vector into the air. */
export function outOf(cave: Hollow, x: number, y: number, z: number, e = 0.35): Point {
  const dx = insideOf(cave, x + e, y, z) - insideOf(cave, x - e, y, z), dy = insideOf(cave, x, y + e, z) - insideOf(cave, x, y - e, z), dz = insideOf(cave, x, y, z + e) - insideOf(cave, x, y, z - e);
  const l = Math.hypot(dx, dy, dz) || 1;
  return { x: dx / l, y: dy / l, z: dz / l };
}
