// eliteLook.ts: what a monster's rank does to the room it takes: a blood lord stands a third taller, a hybrid is bigger than those it is
// made of, and a taller silhouette lifts the nametag. What a rank wears is the bodies' own (render/rankPieces.ts).
import type { Mob } from '../ecs/entity.ts';
import { HYBRIDS } from '../game/hybrids.ts';
import { MOB_TYPES } from '../game/mobTypes.ts';
import { mobFeatures } from '../game/mobFeatures.ts';
import type { Triple } from '../types/place.ts';

const LORD_SCALE = 1.35;
const FEET_M = 0.5; // a mob's origin over the ground (systems/spawnMob.js): scaled about it, a lord's feet would sink
interface Stature { scale: number; position: Readonly<Triple> }
const STATURE: Stature = { scale: 1, position: [0, 0, 0] };
const grown = (scale: number): Stature => ({ scale, position: [0, FEET_M * (scale - 1), 0] });
const LORD_STATURE = grown(LORD_SCALE);
const OF_TWO: Readonly<Record<string, Stature>> = Object.fromEntries(Object.values(HYBRIDS).map((h) => [h.id, grown(h.size)]));
/** The scale and the lift MobModel draws a body at, its feet on the ground. */
export const statureOf = ({ type, elite }: { type: string; elite?: string | null | undefined }) => (elite === 'bloodlord' ? LORD_STATURE : OF_TWO[type] ?? STATURE);

const TAG_OVER_TOP = 0.26; // the anchor over the silhouette's top: the 0.12 m bar's bottom 0.2 m clear of it
const LOW_M = 1.1; // over a mob's origin, at a player's eyes: a small body's tag would stand in the grass

/** The lowest a nametag stands over the origin of a mob whose body is boxes, in metres. */
export const NAMETAG_Y = 2.4;
// How far over the head what a rank wears stands at most: a crest, or the captain's banner.
const CREST_M = 0.4, BANNER_M = 0.6;

/** Where `entity`'s nametag (render/Nametags.jsx) sits over its origin: its bar just clears the body that is drawn and what
 *  its rank wears, or until a sculpted one is in, the size of its kind. */
export function nametagY(entity: Pick<Mob, 'type' | 'elite' | 'bodySize' | 'headSize' | 'bodyTop'>): number {
  const { scale, position } = statureOf(entity);
  const over = (top: number, least: number) => Math.max(least, top * scale + position[1] + TAG_OVER_TOP);
  if (entity.bodyTop !== undefined) return over(entity.bodyTop, LOW_M);
  const t = MOB_TYPES[entity.type] || MOB_TYPES.pig;
  const [bodyW, bodyH, bodyD] = entity.bodySize || t.bodySize;
  const [headW, headH, headD] = entity.headSize || t.headSize;
  let top = bodyH + headH + (entity.elite === 'captain' ? BANNER_M : entity.elite ? CREST_M : 0);
  for (const f of mobFeatures(entity.type, { bodyW, bodyH, bodyD, headW, headH, headD })) top = Math.max(top, f.pos[1] + f.box[1] / 2);
  return over(top, NAMETAG_Y);
}
