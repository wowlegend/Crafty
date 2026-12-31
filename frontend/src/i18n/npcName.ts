// The short name a hub villager goes by in the player's language ("Mara", for Mara the Smith), by role; a villager with no
// role of their own goes by the name they carry, and one met on the road by what they are (`id`).
import { settlerOf } from '../utils/settlerOf.ts';
import type { Line, Say } from './i18n.ts';

const ROLES = ['guide', 'smith', 'healer', 'merchant'] as const;

export function npcName(t: Say, role: string | null | undefined, name?: string | null, id?: unknown): string {
  const known = ROLES.find((r) => r === role);
  return known ? t(`npc.${known}`) : String(name || t(`folk.${settlerOf(id)}` as Line)).split(' the ')[0];
}
