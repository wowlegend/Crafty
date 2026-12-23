// What a creature is called wherever a player reads it (its nametag, the target plate, the compass, a quest): its kind's
// noun in the language of the moment, never its type id. One with a name of its own (a villager, a guardian) carries it as
// `npcName`, which comes first where there is one.
import { MOB_TYPES } from './mobTypes.js';
import { HYBRIDS } from './hybrids.js';
import { t } from '../i18n/i18n.js';

const KEY = {}; // type -> its noun's key, made once: the nametags ask every frame

export function creatureName(type) {
  if (Object.prototype.hasOwnProperty.call(MOB_TYPES, type)) return t(KEY[type] ??= `mob.${type}.one`);
  return HYBRIDS[type]?.name ?? (type ? type[0].toUpperCase() + type.slice(1) : 'Unknown');
}
