// creatureName.ts: what a creature is called wherever a player reads it, in their language: a villager by its short name, a guardian by its own (`nameKey`),
// a creature by what its player calls it, any other by its kind, and by its rank where the blood moon brought it.
import { npcName } from '../i18n/npcName.js';
import type { Line, Say } from '../i18n/i18n.ts';

type Named = { id?: unknown; type: string; elite?: string | null | undefined; role?: string | undefined; npcName?: string | undefined; nameKey?: Line | undefined; trait?: string | null | undefined; affix?: string | undefined; givenName?: string | undefined; starlit?: boolean | undefined };

/** The name of a kind, and of a starlit one of it (game/starlit.ts). */
export const kindName = (t: Say, type: string, starlit = false): string => { const name = t(`mob.${type}.one` as Line); return starlit ? t('creature.starlit', { name }) : name; };

export function entityName(t: Say, { id, type, elite, role, npcName: own, nameKey, trait, affix, givenName, starlit }: Named): string {
  if (givenName) return givenName;
  if (type === 'villager') { const who = npcName(t, role, own, id); return who.charAt(0).toUpperCase() + who.slice(1); }
  const key = nameKey ?? `mob.${type}.one` as Line; // t() hands back a key whose words have not come
  const said = t(key);
  const name = said !== key ? said : own || String(type).replaceAll('_', ' ');
  if (!nameKey && (affix || trait)) return t((affix ? `affix.${affix}` : `trait.${trait}`) as Line, { name });
  if (starlit) return t('creature.starlit', { name });
  if (nameKey || (elite !== 'blood' && elite !== 'bloodlord')) return name;
  return elite === 'bloodlord' ? t('blood.lord') : t('blood.name', { name });
}
