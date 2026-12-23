// What a creature is called wherever a player reads it (its nametag, the target plate, the compass, a quest): its kind's
// noun in the language of the moment, never its type id. One with a name of its own (a villager, a guardian) carries it as
// `npcName`, which comes first where there is one.
import { MOB_TYPES } from './mobTypes.js';
import { HYBRIDS } from './hybrids.js';
import { t } from '../i18n/i18n.js';
import { named } from '../i18n/names.js';

const KEY = {}; // type -> its noun's key, made once: the nametags ask every frame
const OWN = {}; // a name of its own -> its key, the same

/** The name one creature bears, in the language of the moment: `name` is the English it was given. */
const ownName = (name) => named(t, OWN[name] ??= `name.${name}`, name);

export function creatureName(type) {
  if (Object.prototype.hasOwnProperty.call(MOB_TYPES, type)) return t(KEY[type] ??= `mob.${type}.one`);
  if (HYBRIDS[type]) return ownName(HYBRIDS[type].name);
  return (type ? type[0].toUpperCase() + type.slice(1) : 'Unknown');
}

/** What `entity` is called: by its own name where it bears one, else by its kind. */
export const entityName = (entity) => (entity.npcName ? ownName(entity.npcName) : creatureName(entity.type));
