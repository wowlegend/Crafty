// eliteLook.ts: what a monster's rank does to the room it takes: a blood lord stands a third taller, and a taller
// silhouette lifts the nametag. What a rank wears is the bodies' own (render/rankPieces.ts).
import type { Mob } from '../ecs/entity.ts';
import { MOB_TYPES } from '../game/mobTypes.ts';
import { mobFeatures } from '../game/mobFeatures.ts';
import type { Triple } from '../types/place.ts';

const LORD_SCALE = 1.35;
const FEET_M = 0.5; // a mob's origin over the ground (systems/spawnMob.js): scaled about it, a lord's feet would sink
interface Stature { scale: number; position: Readonly<Triple> }
const STATURE: Stature = { scale: 1, position: [0, 0, 0] };
const LORD_STATURE: Stature = { scale: LORD_SCALE, position: [0, FEET_M * (LORD_SCALE - 1), 0] };
/** The scale and the lift MobModel draws a body of `rank` at, its feet on the ground. */
export const rankStature = (rank: string | null | undefined) => (rank === 'bloodlord' ? LORD_STATURE : STATURE);

/** A nametag's anchor over a mob's origin (render/Nametags.jsx), in metres. A taller silhouette raises it. */
export const NAMETAG_Y = 2.4;
const TAG_OVER_TOP = 0.26; // the anchor over the silhouette's top: the 0.12 m bar's bottom 0.2 m clear of it
// How far over the head what a rank wears stands at most: a crest, or the captain's banner.
const CREST_M = 0.4, BANNER_M = 0.6;

/** Where `entity`'s nametag sits over its origin: NAMETAG_Y, or higher so its bar clears the body and what its rank wears. */
export function nametagY(entity: Pick<Mob, 'type' | 'elite' | 'bodySize' | 'headSize'>): number {
  const t = MOB_TYPES[entity.type] || MOB_TYPES.pig;
  const [bodyW, bodyH, bodyD] = entity.bodySize || t.bodySize;
  const [headW, headH, headD] = entity.headSize || t.headSize;
  let top = bodyH + headH + (entity.elite === 'captain' ? BANNER_M : entity.elite ? CREST_M : 0);
  for (const f of mobFeatures(entity.type, { bodyW, bodyH, bodyD, headW, headH, headD })) top = Math.max(top, f.pos[1] + f.box[1] / 2);
  const { scale, position } = rankStature(entity.elite);
  return Math.max(NAMETAG_Y, top * scale + position[1] + TAG_OVER_TOP);
}
