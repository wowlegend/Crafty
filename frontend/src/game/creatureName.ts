// What a creature is called wherever a player reads it (its nametag, the plate over the one aimed at, a counter's title), in
// the player's language: a villager by its short name, a guardian by its own (`nameKey`, the line that holds it), any other
// by its kind, "Blood Husk" where the blood moon brought it and "Blood Lord" for one that leads them.
import { npcName } from '../i18n/npcName.js';
import type { Line, Say } from '../i18n/i18n.ts';

type Named = { type: string; elite?: string | null | undefined; role?: string | undefined; npcName?: string | undefined; nameKey?: Line | undefined; trait?: string | null | undefined; affix?: string | undefined };

export function entityName(t: Say, { type, elite, role, npcName: own, nameKey, trait, affix }: Named): string {
  if (type === 'villager') return npcName(t, role, own);
  const key = nameKey ?? `mob.${type}.one` as Line; // t() hands back a key whose words have not come
  const said = t(key);
  const name = said !== key ? said : own || String(type).replaceAll('_', ' ');
  if (!nameKey && (affix || trait)) return t((affix ? `affix.${affix}` : `trait.${trait}`) as Line, { name });
  if (nameKey || (elite !== 'blood' && elite !== 'bloodlord')) return name;
  return elite === 'bloodlord' ? t('blood.lord') : t('blood.name', { name });
}
