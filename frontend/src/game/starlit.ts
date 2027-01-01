// starlit.ts: one wild creature in thirty was born under falling stars, and its coat and its light have turned to other colours. It is no stronger; it
// is one of few, and whoever binds it has it for good: it stays starlit as it grows, at home and in the save. A line's three stages turn by the same
// angle, so that what it grows into is still its own. The legendary four stand alone and are never starlit. Pure.
import type { Mob } from '../ecs/entity.ts';
import { CREATURE_TYPES, isCreatureType, isLegend, type CreatureId } from './creatureIds.ts';
import type { FieldGuide } from './fieldGuide.ts';

export const ONE_IN = 30;
/** Who has bound three creatures and not one of these yet finds the first much sooner: what nobody has seen nobody looks for. */
const FIRST_ONE_IN = 9, FIRST_AFTER = 3;

/** How far the colours of each line turn, in degrees, three stages to a line: chosen by eye from pictures of all of them. */
const TURNS = [240, 190, 120, 180, 300, 295, 60, 185] as const;
/** The turn of a starlit `type`'s colours, radians; 0 for what is never starlit. */
export function starlitTurn(type: string): number {
  const at = CREATURE_TYPES.indexOf(type as CreatureId);
  return at < 0 || isLegend(type) ? 0 : (TURNS[Math.floor(at / 3)]! * Math.PI) / 180;
}

/** Whether a wild `type` that comes now is starlit, for a world whose guide is `guide`. `roll`: 0 to 1. */
export const bornStarlit = (type: string, guide: FieldGuide, roll: number): boolean => isCreatureType(type) && !isLegend(type)
  && roll < 1 / (!guide.starlit.length && guide.bound.length >= FIRST_AFTER ? FIRST_ONE_IN : ONE_IN);

/** How near one is when its shimmer is heard and the player told of it, metres. */
export const HEARD_M = 34;
/** The wild starlit ones that have come near and were not told of; `told` remembers them. */
export function starlitNear(mobs: Iterable<Mob>, x: number, z: number, told: Set<number>): Mob[] {
  const out: Mob[] = [];
  for (const e of mobs) {
    if (!e.starlit || e.health <= 0 || told.has(e.id) || Math.hypot(e.position.x - x, e.position.z - z) > HEARD_M) continue;
    told.add(e.id);
    out.push(e);
  }
  return out;
}

const LUMA = [0.2126, 0.7152, 0.0722] as const, K = 1 / Math.sqrt(3);
/** How much lighter or darker the turned colour may be made, to be as light as it was. */
export const EVEN = [0.4, 2.2] as const;
/** A colour, in light and not in screen values, turned by `a` radians round the greys and as light as before. The card does the same (render/hueTurn.ts). */
export function turned([r, g, b]: readonly [number, number, number], a: number): [number, number, number] {
  const c = Math.cos(a), s = Math.sin(a) * K, grey = ((r + g + b) / 3) * (1 - c);
  const o = [r * c + (b - g) * s + grey, g * c + (r - b) * s + grey, b * c + (g - r) * s + grey].map((v) => Math.max(0, v));
  const was = r * LUMA[0] + g * LUMA[1] + b * LUMA[2], is = o[0]! * LUMA[0] + o[1]! * LUMA[1] + o[2]! * LUMA[2];
  const k = Math.min(EVEN[1], Math.max(EVEN[0], was / Math.max(is, 1e-4)));
  return [o[0]! * k, o[1]! * k, o[2]! * k];
}
