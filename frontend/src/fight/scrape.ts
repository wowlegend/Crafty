// scrape.ts: a blade that meets the world on its way: a tree, a boulder, a wall. It goes on through, as every great game's does, and what it met
// shows it, sounds it and throws what it is made of.
import type RAPIER from '@dimforge/rapier3d-compat';
import { movesAbout } from '../game/movingGround.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { blockForId } from '../world/blockIds.ts';
import { thingAt } from '../world/breakThings.ts';
import { grownColliders, treeAtCell, type Standing } from '../world/chop.ts';
import { COVER_KIND } from '../world/coverKinds.ts';
import { madeOf } from '../world/structureColliders.ts';
import { edgeAt, type Stand } from './contact.ts';
import type { Move, Vec3 } from './types.ts';

/** What the blade met: where, which way is out of it, and what it is made of. */
export interface Stuff { at: Vec3; out: Vec3; of: 'wood' | 'stone' | 'earth'; tree?: Standing }
/** What lies between the hand, the first three numbers, and the blade's point, the last three. */
export type Feel = (blade: readonly number[]) => Stuff | null;

const STEP_MS = 14, _e = [0, 0, 0, 0, 0, 0], _whole: [number, number] = [0, 0];
/** The first of the world that the blade of `m` meets between two moments of it. */
export function scrape(m: Move, from: number, to: number, s: Stand, feel: Feel): Stuff | null {
  if (!m.live.length) return null; // a dodge, a parry: no edge
  _whole[1] = m.edge[1];
  const b = Math.min(to, m.live[m.live.length - 1][1]);
  for (let ms = Math.max(from, m.live[0][0]); ms < b; ms += STEP_MS) {
    edgeAt(m.path, _whole, ms, s, _e);
    const met = feel(_e);
    if (met) return met;
  }
  return null;
}

const WOODEN = /wood|log|plank|chest|fence|door|table|bed/;
/** Feels for the world with Rapier's rays. The ground underfoot is not it: a blow that means the ground says so itself. */
export function feeler(world: RAPIER.World, rapier: typeof RAPIER): Feel {
  const ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }), { origin: o, dir: d } = ray;
  return (e) => {
    d.x = e[3] - e[0]; d.y = e[4] - e[1]; d.z = e[5] - e[2];
    const far = Math.hypot(d.x, d.y, d.z) || 1;
    o.x = e[0]; o.y = e[1]; o.z = e[2]; d.x /= far; d.y /= far; d.z /= far;
    const hit = world.castRayAndGetNormal(ray, far, false, rapier.QueryFilterFlags.ONLY_FIXED);
    if (!hit || hit.normal.y > 0.5 || movesAbout(hit.collider)) return null;
    const made = madeOf(hit.collider);
    if (made === 'flesh') return null;
    const { timeOfImpact: t, normal: n } = hit, at = { x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t };
    // The way out is towards who struck it, whichever way its triangles were wound.
    const back = n.x * d.x + n.y * d.y + n.z * d.z > 0 ? -1 : 1, out = { x: n.x * back, y: n.y * back, z: n.z * back };
    if (made) return { at, out, of: made };
    const cell = (deep: number) => [Math.floor(at.x - out.x * deep), Math.floor(at.y - out.y * deep), Math.floor(at.z - out.z * deep)] as const;
    if (grownColliders.has(hit.collider.handle)) {
      // Close to, the hand itself may be in the trunk: then the wood is on this side of where the blade comes out.
      const tree = treeAtCell(...cell(0.2)) ?? treeAtCell(...cell(-0.2)), kind = tree ? null : thingAt(at)?.kind;
      return { at, out, of: kind === COVER_KIND.boulderA || kind === COVER_KIND.boulderB || kind === COVER_KIND.crag ? 'stone' : 'wood', ...(tree && { tree }) };
    }
    const block = blockForId(useGameStore.getState().worldBlocks.get(cell(0.2).join('_')) ?? 0);
    return { at, out, of: block ? (WOODEN.test(block) ? 'wood' : 'stone') : n.y > 0.12 ? 'earth' : 'stone' };
  };
}
