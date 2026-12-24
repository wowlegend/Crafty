// scrape.ts: a blade that meets the world on its way: a tree, a boulder, a wall. It goes on through, as every great game's does, and what it met
// shows it, sounds it and throws what it is made of.
import type RAPIER from '@dimforge/rapier3d-compat';
import { useGameStore } from '../store/useGameStore.jsx';
import { blockForId } from '../world/blockIds.ts';
import { grownColliders, treeAtCell, type Standing } from '../world/chop.ts';
import { isStructure } from '../world/structureColliders.ts';
import { movesAbout } from '../game/movingGround.ts';
import { edgeAt, type Stand } from './contact.ts';
import type { Move, Vec3 } from './types.ts';

/** What the blade met: where, which way is out of it, and what it is made of. */
export interface Stuff { at: Vec3; out: Vec3; of: 'wood' | 'stone' | 'earth'; tree?: Standing }
export type Feel = (from: Vec3, to: Vec3) => Stuff | null;

const _e = [0, 0, 0, 0, 0, 0], STEP_MS = 14;
/** The first of the world that the blade of `m` meets between two moments of it. */
export function scrape(m: Move, from: number, to: number, s: Stand, feel: Feel): Stuff | null {
  if (!m.live.length) return null; // a dodge, a parry: no edge
  const a = Math.max(from, m.live[0][0]), b = Math.min(to, m.live[m.live.length - 1][1]);
  for (let ms = a; ms < b; ms += STEP_MS) {
    edgeAt(m.path, [0, m.edge[1]], ms, s, _e);
    const met = feel({ x: _e[0], y: _e[1], z: _e[2] }, { x: _e[3], y: _e[4], z: _e[5] });
    if (met) return met;
  }
  return null;
}

const WOODEN = /wood|log|plank|chest|fence|door|table|bed/;
/** Feels for the world with Rapier's rays. The ground underfoot is not it: a blow that means the ground says so itself. */
export function feeler(world: RAPIER.World, rapier: typeof RAPIER): Feel {
  const ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
  return (p, q) => {
    const x = q.x - p.x, y = q.y - p.y, z = q.z - p.z, far = Math.hypot(x, y, z) || 1;
    ray.origin.x = p.x; ray.origin.y = p.y; ray.origin.z = p.z; ray.dir.x = x / far; ray.dir.y = y / far; ray.dir.z = z / far;
    const hit = world.castRayAndGetNormal(ray, far, false, rapier.QueryFilterFlags.ONLY_FIXED);
    if (!hit || hit.normal.y > 0.5 || movesAbout(hit.collider)) return null;
    const t = hit.timeOfImpact, at = { x: p.x + ray.dir.x * t, y: p.y + ray.dir.y * t, z: p.z + ray.dir.z * t }, n = hit.normal;
    // The way out is towards who struck it, whichever way its triangles were wound.
    const back = n.x * x + n.y * y + n.z * z > 0 ? -1 : 1, out = { x: n.x * back, y: n.y * back, z: n.z * back };
    const cell = (deep: number) => [Math.floor(at.x - out.x * deep), Math.floor(at.y - out.y * deep), Math.floor(at.z - out.z * deep)] as const;
    if (grownColliders.has(hit.collider.handle)) {
      // Close to, the hand itself may be in the trunk: then the wood is on this side of where the blade comes out.
      const tree = treeAtCell(...cell(0.2)) ?? treeAtCell(...cell(-0.2));
      return { at, out, of: tree ? 'wood' : 'stone', ...(tree && { tree }) };
    }
    // A building's walls are boxes, of timber; a statue and a ruin are their own shape, of stone.
    if (isStructure(hit.collider)) return { at, out, of: hit.collider.shapeType() === rapier.ShapeType.Cuboid ? 'wood' : 'stone' };
    const block = blockForId(useGameStore.getState().worldBlocks.get(cell(0.2).join('_')) ?? 0);
    return { at, out, of: block ? (WOODEN.test(block) ? 'wood' : 'stone') : n.y > 0.12 ? 'earth' : 'stone' };
  };
}
