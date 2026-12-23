// What a creature is called wherever a player reads it (its nametag, the plate over the one aimed at, a toast): in the
// language of the moment, never its type id. `nameKey` is the line that holds the name of one with a name of its own.
import { MOB_TYPES } from './mobTypes.ts';
import { HYBRIDS } from './hybrids.js';
import { t } from '../i18n/i18n.js';

type Named = { type: string; role?: string; npcName?: string; nameKey?: string };

const own = (table: object, key: string | undefined) => Object.prototype.hasOwnProperty.call(table, key ?? '');
const KIND: Record<string, string> = {}; // type -> its noun's key, made once: the nametags ask every frame
const PEOPLE: Record<string, string> = { guide: 'npc.guide.full', smith: 'npc.smith.full', healer: 'npc.healer.full', merchant: 'npc.merchant.full' };

/** The line `entity`'s name is, or null where only the entity itself carries it. */
function nameKeyOf(entity: Named): string | null {
  if (own(PEOPLE, entity.role)) return PEOPLE[entity.role!]!;
  if (entity.nameKey) return entity.nameKey;
  if (entity.npcName) return null;
  return own(MOB_TYPES, entity.type) || own(HYBRIDS, entity.type) ? KIND[entity.type] ??= `mob.${entity.type}.one` : null;
}

/** What `entity` is called: by its own name where it bears one, else by its kind. */
export function entityName(entity: Named): string {
  const key = nameKeyOf(entity);
  const said = key && t(key);
  return said && said !== key ? said : entity.npcName || (entity.type ? entity.type[0].toUpperCase() + entity.type.slice(1) : 'Unknown');
}
