// The short name a hub villager goes by in the player's language ("Mara", for Mara the Smith), by role; a villager with no
// role of their own goes by the name they carry.
import type { Say } from '../i18n/i18n.ts';

const ROLES = ['guide', 'smith', 'healer', 'merchant'] as const;

export function npcName(t: Say, role: string | null | undefined, name?: string | null): string {
  const known = ROLES.find((r) => r === role);
  return known ? t(`npc.${known}`) : String(name || t('compass.villager')).split(' the ')[0];
}
